# Load test

`load-test.mjs` ramps concurrent virtual users (VUs) through stages and prints, per stage,
the request rate, latency p50/p95/max, and the **429 rate** and **error rate** — so you can read
off where the server starts throttling or failing. Pure Node (v20+), no install.

## Safety first

- **Never run against production** (`agent-tro-ly-hoc-tap.vercel.app`). The script refuses it.
  Hammering the free-tier deployment is a self-DoS and burns the shared daily LLM quota.
- It also refuses any non-`localhost` host unless you set `FORCE=1` (use that only for a staging copy you own).
- Run it against **local** (this repo + local Supabase) or a dedicated **staging** project.

## Quick start (local, unauthenticated)

Local Supabase is already in Docker. Start the app, then hammer the public health endpoint:

```powershell
npm run dev
# in another terminal:
$env:BASE_URL="http://localhost:3000"; node load/load-test.mjs
```

Output (one line per stage):

```
stage 3   250VU  req= 12480  rps=  620  p50=  210ms  p95=  640ms  max= 1800ms  429= 0.0%  err= 0.0%  [200:12480]
>> First sign of strain at ~500 concurrent VUs (429=3.2%, err=0.4%). ...
```

`>> First sign of strain at ~N VUs` is your soft ceiling for that endpoint on that machine.

## Tuning the ramp

```powershell
$env:STAGES="50:20,200:20,500:20,1000:30,2000:30"; node load/load-test.mjs   # vus:seconds,...
```

## Authenticated load (the realistic test)

`/api/health` only measures the edge/serverless layer. The real bottleneck is the **authenticated
DB path** (Supabase). To exercise it you need real sessions:

1. Seed test students and log in as a few of them (e.g. via `scripts/seed.ts`, or register on local).
2. For each, copy the `Cookie` header from a logged-in tab (DevTools → Network → any `/api/*` request → Request Headers → `cookie`).
3. Pass them round-robined across VUs and point at an authed read:

```powershell
$env:ENDPOINT="/api/groups"
$env:COOKIES="<cookie_user1>;;<cookie_user2>;;<cookie_user3>"
$env:BASE_URL="http://localhost:3000"; node load/load-test.mjs
```

**Why you need several cookies:** the app rate-limits per user (e.g. `/api/chat` 6/min). One cookie =
one user = you only measure that user's rate limit, not capacity. For a true multi-user picture you need
a pool of seeded sessions — which is why this belongs on **local/staging**, not prod (Supabase auth also
rate-limits sign-ins on the free tier).

**Do not load-test AI endpoints** (`/api/chat`, `/api/mewmew`, `/api/self-learn/*`, `/api/practice`) against
anything that uses the real Gemini key — you will drain the daily quota. Test those only on local with a
local/fake LLM endpoint.

## Reading capacity, honestly

- Local numbers reflect **your machine**, not Vercel/Supabase free-tier limits — use them for relative
  comparisons and to find code-level bottlenecks, not as the production ceiling.
- The production ceiling is set by **Supabase Free** (DB 500 MB, pooled connections) and the **LLM daily
  quota** (~2000 calls/day platform-wide), not raw CPU — see the capacity notes in the chat assessment.
- For a production-representative number, run against a **staging Supabase Pro + Vercel Preview**, never prod.

## k6 alternative (optional)

If you prefer k6 (`winget install k6` / `choco install k6`), the same profile in k6:

```js
// load/k6.js  —  k6 run load/k6.js  (set BASE_URL, ENDPOINT as env)
import http from "k6/http"; import { sleep } from "k6";
export const options = { stages: [
  { duration: "20s", target: 100 }, { duration: "20s", target: 500 }, { duration: "30s", target: 1000 },
], thresholds: { http_req_failed: ["rate<0.01"], http_req_duration: ["p(95)<1000"] } };
export default function () { http.get(`${__ENV.BASE_URL}${__ENV.ENDPOINT || "/api/health"}`); sleep(0.25); }
```
