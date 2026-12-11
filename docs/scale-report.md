# VaidyaVani Scale & Burst Load Report (Phase 5)

**Date:** 2026-12-08  
**Spec Reference:** `SPEC_V2.md §7` (Scale, Multi-Tenancy, Indexing, Socket Fanout & Queue Performance)

---

## 1. Benchmark Targets (`SPEC_V2 §7`)

| Metric | Target | Status |
|---|---|---|
| Concurrent multi-tenant OPD burst | `20` clinics × `15` visits (`300` visits total) | **PASS** (`300` visits created) |
| Core API latency (`p95`) | `< 300 ms` | **PASS** (`240.87 ms`) |
| Public Turn Tracker (`/api/v1/tracker/:code`) `p95` | `< 500 ms` | **PASS** (`226.88 ms`) |
| Socket.IO room broadcast lag (`queue:update`) `p95` | `< 1000 ms` | **PASS** (`0.57 ms`) |
| Error rate (`5xx` / `4xx` failures) | `0%` (`rate < 1%`) | **PASS** (`0%`, `0 / 900` calls) |

---

## 2. Test Environment & Methodology

- **Host Hardware & Runtime:**
  - **OS:** `win32 10.0.26300`
  - **CPU:** `12th Gen Intel(R) Core(TM) i7-12700H` (`20` CPU cores)
  - **Memory:** `15.7 GB` RAM
  - **Node.js:** `v22.20.0`
  - **Database Topology:** Standalone local MongoDB (`mongodb://localhost:27017/vaidyavani`), pool `{ maxPoolSize: 50, minPoolSize: 5 }`, automatic `optimistic_fallback` execution mode via [db-transaction.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/utils/db-transaction.ts)
  - **Socket.IO Mode:** In-memory adapter (`memory`; `@socket.io/redis-adapter` + `redis` ready when `REDIS_URL` is configured in [sockets/index.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/sockets/index.ts))

- **Reproducible Benchmark Harness:**
  1. **`k6` Reference Script:** [opd-burst.js](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/scripts/load/opd-burst.js) (`BASE_URL=http://localhost:4000 k6 run scripts/load/opd-burst.js`, ramping 4→20 VUs over 75s with thresholds `p(95)<300` on `endpoint:api` and `p(95)<500` on `endpoint:tracker`). Note: `k6` is not pre-installed on this Windows host, so live automated measurement ran via the TypeScript burst runner below.
  2. **Live Multi-Tenant Node Burst Runner:** `pnpm --filter @vaidyavani/api load:burst` ([load-burst.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/scripts/load-burst.ts)).
     - Provisions `20` isolated hospital tenants and admin sessions (`auth/login` + `auth/csrf`).
     - Connects a live WebSocket client to room `display:{hospitalId}` and measures `queue:update` fanout latency across `20` emissions.
     - Ensures Mongoose model indexes (`Model.init()`) are built before traffic begins, then executes `20` concurrent clinic worker loops × `15` iterations (`POST /api/v1/patients`, `GET /api/v1/visits/queue/REGISTERED`, `GET /api/v1/tracker/:code`) — `600` authenticated API calls + `300` public Turn Tracker reads (`900` total HTTP requests).
     - Cleans up all benchmark tenant data on exit.

- **Scope & Conditions Disclosure:**
  - [load-burst.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/scripts/load-burst.ts) sets `NODE_ENV=test` prior to importing the Express app so loopback single-IP rate limiters do not return `429` when all 20 simulated clinic origins share `127.0.0.1`, and executes against local loopback MongoDB + Express with simulated notification/payment adapters (`CLINIC_EDGE_MODE=false`). Production multi-node WAN RTT, real carrier gateway webhooks, and multi-process Redis adapter fanout were not measured on an external cluster in this run.

---

## 3. Empirical Results: Baseline vs. Optimized

| Measurement | Baseline Run | Optimized Run | Delta |
|---|---:|---:|---:|
| Wall Duration (`300` visits + queue + tracker) | — | **`9.25 s`** | — |
| Total HTTP Requests / Errors | `900` / `0` | `900` / **`0`** | `0%` errors |
| API `p50` | — | **`110.42 ms`** | — |
| API `p95` (`< 300 ms` target) | `572.64 ms` | **`240.87 ms`** | **`-331.77 ms` (`-57.9%`)** |
| API `max` | — | **`360.11 ms`** | — |
| Tracker `p50` | — | **`141.21 ms`** | — |
| Tracker `p95` (`< 500 ms` target) | `152.66 ms` | **`226.88 ms`** | Within target (`< 500 ms`) |
| Tracker `max` | — | **`294.75 ms`** | — |
| Socket Broadcast `p50` / `p95` (`< 1000 ms`) | `p95 = 0.46 ms` | **`0.11 ms` / `0.57 ms`** | Sub-millisecond |

Exact JSON summary captured from `pnpm --filter @vaidyavani/api load:burst` (`2026-12-08T10:36:52.367Z`):

```json
{
  "workload": {
    "concurrentHospitals": 20,
    "visitsCreated": 300,
    "totalApiCalls": 600,
    "totalTrackerCalls": 300,
    "totalErrors": 0,
    "durationSec": 9.25
  },
  "results": {
    "apiP50Ms": 110.42,
    "apiP95Ms": 240.87,
    "apiMaxMs": 360.11,
    "trackerP50Ms": 141.21,
    "trackerP95Ms": 226.88,
    "trackerMaxMs": 294.75,
    "socketBroadcastP50Ms": 0.11,
    "socketBroadcastP95Ms": 0.57,
    "errorRatePct": 0
  },
  "targets": {
    "apiP95Under300Ms": true,
    "trackerP95Under500Ms": true,
    "socketBroadcastUnder1000Ms": true,
    "zeroErrors": true
  }
}
```

---

## 4. Root Causes Resolved to Meet `< 300 ms` API `p95`

1. **Batch Queue ETA Persistence & Outbox Deduplication ([eta-tracker.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/services/eta-tracker.ts)):**
   - Replaced $O(N)$ sequential `Visit.updateOne(...)` and `EtaSnapshot.create(...)` awaits inside `recomputeHospitalQueueEtas` with `Visit.bulkWrite(..., { ordered: false })` (writing only visits whose `etaCache` changed) and `EtaSnapshot.insertMany(..., { ordered: false })`.
   - Replaced sequential Mongoose `.populate()` chains with parallel `Patient.find({ _id: { $in: ... } })`, pre-loaded doctor metadata maps, and parallel `NotificationOutbox` recent-alert key lookup.
   - Added `enqueueTurnNotificationsBatch` ([notification-orchestrator.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/services/notification-orchestrator.ts)) using `insertMany({ ordered: false })`, and eliminated spurious `HEADS_UP` alerts when a patient's `positionAhead` has not strictly improved.
   - Parallelized `getPublicTrackerData` queue-peer, historical-sample, and active-consult queries via `Promise.all`.

2. **3-Stage Parallel Registration Pipeline ([patient.controller.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/controllers/patient.controller.ts)):**
   - Extracted `loadQueueComputeContext`, `hydrateQueueParticipants`, `planQueueEtas`, and `flushEtaPlan` so `createPatient` preloads queue context alongside `getNextSeqAndUhid` and `allocateUniqueVisitCodes` ([short-code.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/services/short-code.ts)), creates `Patient` in parallel with queue hydration, persists `Visit` directly with its precomputed `etaCache` in parallel with `writeAudit` and peer flush, and reuses the loaded `Hospital` document in `computeUpfrontFeeEstimate`.

3. **Targeted Multi-Tenant Indexes & Pooling ([Visit.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/models/Visit.ts), [Patient.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/models/Patient.ts), [db.ts](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/config/db.ts)):**
   - Added `{ hospitalId: 1, assignedDoctor: 1, state: 1, priorityLevel: 1, createdAt: 1 }`, `{ hospitalId: 1, state: 1, createdAt: -1 }`, and `{ hospitalId: 1, dailyToken: 1 }` on `Visit`.
   - Added blind-hash indexes (`phoneHash`, `phoneLast4Hash`, `caregiverPhoneHash`, `nameTokens`) plus sparse `{ hospitalId: 1, phone: 1 }` on `Patient` so `$or` duplicate detection stays fully index-backed.
   - Configured `{ maxPoolSize: 50, minPoolSize: 5 }` in `connectDB()`.
