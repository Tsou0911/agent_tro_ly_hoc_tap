// M8-14: load test, 1,000 students taking one exam at the same time (PLATFORM_DESIGN §2.5 / §4).
// Run against STAGING only, never production:
//   k6 run -e BASE_URL=https://staging.example.com -e SUPABASE_URL=https://<ref>.supabase.co \
//          -e SUPABASE_ANON_KEY=... -e TEST_ID=<published test, lockdown 'off' or 'web'> \
//          -e USERS=scripts/load/students.csv scripts/load/exam.k6.js
// students.csv: "email,password" rows of students who are members of the test's group. With lockdown 'web',
// each student must also have the current exam_telemetry consent (M8-01). Not committed: it holds passwords.
import http from "k6/http";
import encoding from "k6/encoding";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

const BASE = __ENV.BASE_URL;
const SUPABASE = __ENV.SUPABASE_URL;
const ANON = __ENV.SUPABASE_ANON_KEY;
const TEST_ID = __ENV.TEST_ID;
const users = new SharedArray("students", () =>
  open(__ENV.USERS || "students.csv").trim().split("\n").slice(1).map((line) => line.split(",")),
);

export const options = {
  scenarios: {
    exam: { executor: "ramping-vus", startVUs: 0, stages: [{ duration: "2m", target: 1000 }, { duration: "10m", target: 1000 }, { duration: "1m", target: 0 }] },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{name:autosave}": ["p(95)<800"],
    "http_req_duration{name:telemetry}": ["p(95)<800"],
    "http_req_duration{name:start}": ["p(95)<1500"],
    "http_req_duration{name:submit}": ["p(95)<2000"],
  },
};

// The app reads the session from @supabase/ssr cookies: "base64-" + base64url(session JSON), split every 3,180 chars.
function sessionCookie(session) {
  const name = `sb-${new URL(SUPABASE).hostname.split(".")[0]}-auth-token`;
  const value = "base64-" + encoding.b64encode(JSON.stringify(session), "rawurl");
  if (value.length <= 3180) return `${name}=${value}`;
  const parts = [];
  for (let i = 0; i * 3180 < value.length; i++) parts.push(`${name}.${i}=${value.slice(i * 3180, (i + 1) * 3180)}`);
  return parts.join("; ");
}

function signIn(email, password) {
  const res = http.post(`${SUPABASE}/auth/v1/token?grant_type=password`, JSON.stringify({ email, password }), {
    headers: { apikey: ANON, "Content-Type": "application/json" }, tags: { name: "login" },
  });
  check(res, { "login 200": (r) => r.status === 200 });
  return res.status === 200 ? sessionCookie(res.json()) : null;
}

export default function () {
  const [email, password] = users[(__VU - 1) % users.length];
  const cookie = signIn(email, password);
  if (!cookie) return;
  const headers = { Cookie: cookie, "Content-Type": "application/json", Origin: BASE };
  const started = http.post(`${BASE}/api/exam`, JSON.stringify({ test_id: TEST_ID }), { headers, tags: { name: "start" } });
  if (!check(started, { "start 200": (r) => r.status === 200 })) return;
  const { session, questions } = started.json();
  const answers = {};
  let seq = 0;
  // ~10 minutes: answer one question per round, autosave every 10 s, telemetry batch every 5 s.
  for (let round = 0; round < 60; round++) {
    const q = questions[round % questions.length];
    answers[q.id] = q.options && q.options.length ? q.options[0] : `answer ${round}`;
    if (round % 2 === 0) {
      check(http.put(`${BASE}/api/exam`, JSON.stringify({ session_id: session.id, answers }), { headers, tags: { name: "autosave" } }),
        { "autosave 200": (r) => r.status === 200 });
    }
    const events = [{ seq: ++seq, type: "heartbeat", client_at: new Date().toISOString() }];
    check(http.post(`${BASE}/api/exam/telemetry`, JSON.stringify({ session_id: session.id, events }), { headers, tags: { name: "telemetry" } }),
      { "telemetry 200/403": (r) => r.status === 200 || r.status === 403 }); // 403 = no consent / lockdown 'off' tests may skip
    sleep(5 + Math.random());
  }
  check(http.put(`${BASE}/api/tests`, JSON.stringify({ test_id: TEST_ID, answers }), { headers, tags: { name: "submit" } }),
    { "submit 200": (r) => r.status === 200 });
}
