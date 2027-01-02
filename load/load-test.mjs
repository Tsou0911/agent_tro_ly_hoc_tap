#!/usr/bin/env node
// Load test for Trợ Lý Học Tập. Pure Node (v20+ global fetch), no install.
// Ramps concurrent virtual users (VUs) through stages and reports the status
// distribution, latency percentiles and the 429 / error rate per stage, so you
// can read off where the server starts throttling (429) or failing (5xx/network).
//
// SAFETY: defaults to http://localhost:3000. It REFUSES the production host
// unless FORCE=1 — load-testing the live free-tier deployment is a self-DoS
// that burns the shared LLM quota. Run it against a local or staging target.
//
// Usage (PowerShell):
//   $env:BASE_URL="http://localhost:3000"; node load/load-test.mjs
//   $env:BASE_URL="http://localhost:3000"; $env:STAGES="50:20,200:20,500:20,1000:30"; node load/load-test.mjs
//   $env:ENDPOINT="/api/groups"; $env:COOKIES="<cookie1>;;<cookie2>"; node load/load-test.mjs   (authed read)
//
// Env:
//   BASE_URL   target origin (required for anything but localhost)         default http://localhost:3000
//   ENDPOINT   path to hit                                                 default /api/health
//   METHOD     GET|POST                                                    default GET
//   BODY       JSON string for POST                                        default none
//   STAGES     "vus:seconds,vus:seconds,..." ramp profile                  default 25:15,100:15,250:20,500:20,1000:30
//   COOKIES    one or more Cookie header values, separated by ";;"         default none (unauth)
//              (capture from a logged-in browser: DevTools > Application > Cookies; round-robined across VUs)
//   THINK_MS   pause between requests within one VU                        default 250
//   TIMEOUT_MS per-request timeout                                         default 15000
//   FORCE      set to 1 to allow a non-localhost host (your own staging)   default unset

const PROD_HOSTS = ["agent-tro-ly-hoc-tap.vercel.app"];
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const ENDPOINT = process.env.ENDPOINT ?? "/api/health";
const METHOD = (process.env.METHOD ?? "GET").toUpperCase();
const BODY = process.env.BODY ?? null;
const STAGES = (process.env.STAGES ?? "25:15,100:15,250:20,500:20,1000:30")
  .split(",").map((s) => { const [vus, sec] = s.split(":").map(Number); return { vus, sec }; });
const COOKIES = (process.env.COOKIES ?? "").split(";;").map((c) => c.trim()).filter(Boolean);
const THINK_MS = Number(process.env.THINK_MS ?? 250);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 15000);

const host = new URL(BASE_URL).hostname;
if (PROD_HOSTS.includes(host) && process.env.FORCE !== "1") {
  console.error(`REFUSED: ${host} is the production free-tier deployment.\n` +
    `Load-testing it is a self-DoS and burns the shared LLM quota. Point BASE_URL at a local or staging target.\n` +
    `If you truly own a throwaway staging copy on this host, re-run with FORCE=1.`);
  process.exit(2);
}
if (host !== "localhost" && host !== "127.0.0.1" && process.env.FORCE !== "1") {
  console.error(`REFUSED: ${host} is not localhost. Set FORCE=1 to confirm you own this target and it is not production.`);
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (sorted, p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0;

async function oneRequest(cookie) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const started = performance.now();
  try {
    const res = await fetch(BASE_URL + ENDPOINT, {
      method: METHOD,
      headers: { ...(BODY ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
      body: BODY ?? undefined,
      signal: ctrl.signal,
    });
    await res.text(); // drain so the connection can be reused
    return { status: res.status, ms: performance.now() - started };
  } catch (e) {
    return { status: e.name === "AbortError" ? "timeout" : "neterr", ms: performance.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

// One stage: keep `vus` workers looping for `sec` seconds; collect every result.
async function runStage({ vus, sec }, stageIdx) {
  const results = [];
  const deadline = Date.now() + sec * 1000;
  const worker = async (i) => {
    const cookie = COOKIES.length ? COOKIES[i % COOKIES.length] : null;
    while (Date.now() < deadline) {
      results.push(await oneRequest(cookie));
      if (THINK_MS) await sleep(THINK_MS);
    }
  };
  const t0 = performance.now();
  await Promise.all(Array.from({ length: vus }, (_, i) => worker(i)));
  const wallSec = (performance.now() - t0) / 1000;

  const codes = {};
  const lat = [];
  let bad = 0, rl = 0;
  for (const r of results) {
    codes[r.status] = (codes[r.status] ?? 0) + 1;
    if (typeof r.status === "number") lat.push(r.ms);
    if (r.status === 429) rl++;
    if (r.status === "timeout" || r.status === "neterr" || (typeof r.status === "number" && r.status >= 500)) bad++;
  }
  lat.sort((a, b) => a - b);
  const n = results.length;
  const row = {
    stage: stageIdx + 1, vus, sec,
    requests: n, rps: +(n / wallSec).toFixed(1),
    p50: Math.round(pct(lat, 50)), p95: Math.round(pct(lat, 95)), max: Math.round(lat.at(-1) ?? 0),
    rate429: +((rl / n) * 100 || 0).toFixed(1), errPct: +((bad / n) * 100 || 0).toFixed(1),
    codes: Object.entries(codes).map(([k, v]) => `${k}:${v}`).join(" "),
  };
  return row;
}

async function main() {
  console.log(`Load test -> ${METHOD} ${BASE_URL}${ENDPOINT}`);
  console.log(`Stages: ${STAGES.map((s) => `${s.vus}VU/${s.sec}s`).join(" -> ")} | auth: ${COOKIES.length ? COOKIES.length + " cookie(s)" : "none"} | think ${THINK_MS}ms\n`);
  const rows = [];
  let threshold = null;
  for (let i = 0; i < STAGES.length; i++) {
    const row = await runStage(STAGES[i], i);
    rows.push(row);
    console.log(
      `stage ${row.stage}  ${String(row.vus).padStart(4)}VU  req=${String(row.requests).padStart(6)}  ` +
      `rps=${String(row.rps).padStart(6)}  p50=${String(row.p50).padStart(5)}ms  p95=${String(row.p95).padStart(6)}ms  ` +
      `max=${String(row.max).padStart(6)}ms  429=${String(row.rate429).padStart(5)}%  err=${String(row.errPct).padStart(5)}%  [${row.codes}]`,
    );
    if (!threshold && (row.rate429 > 1 || row.errPct > 1)) threshold = row;
  }
  console.log("");
  if (threshold) {
    console.log(`>> First sign of strain at ~${threshold.vus} concurrent VUs ` +
      `(429=${threshold.rate429}%, err=${threshold.errPct}%). That is the soft ceiling for this endpoint on this target.`);
  } else {
    console.log(`>> No throttling or errors up to ${STAGES.at(-1).vus} VUs on this target. Raise STAGES to push further.`);
  }
  console.log(`Note: measured against ${host}, not production. Local numbers reflect your machine, not Vercel/Supabase free-tier limits.`);
}

main();
