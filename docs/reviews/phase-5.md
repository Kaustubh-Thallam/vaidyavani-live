# Phase 5 Crew Review — Hardening, Scale, Performance & Privacy

**Phase:** Phase 5 (MongoDB optional ACID transactions with optimistic fallback, optional Redis Socket.IO adapter, standalone worker process with graceful shutdown, structured Pino logging with PII redaction and `X-Request-Id`, `/api/v1/health` + `/api/v1/admin/metrics` + Prometheus exposition, blind-indexed AES-256-GCM PII encryption at rest, `CLINIC_EDGE_MODE=true` LAN resilience, webhook timestamp/replay guard, priority-gaming & safety-override monitor, per-hospital feature toggles, and verified 20-hospital / 300-visit OPD morning burst scale report)  
**Target Workspace:** `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR`  
**Prior Reviews:** [phase-1.md](./phase-1.md) · [phase-2.md](./phase-2.md) · [phase-3.md](./phase-3.md) · [phase-4.md](./phase-4.md) · **Scale Report:** [scale-report.md](../scale-report.md)

> [!NOTE]
> Phase 5 verification is **complete** after final code edits:
> - `pnpm build`: **0 errors** across `@vaidyavani/shared`, `@vaidyavani/api`, and `@vaidyavani/web` ([AdminSettingsPage.tsx](../../apps/web/src/pages/AdminSettingsPage.tsx) `16.53 kB` / `4.71 kB` gzip, [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx) `21.55 kB` / `5.27 kB` gzip, [LobbyScene.tsx](../../apps/web/src/motion/LobbyScene.tsx) `133.38 kB` gzip).
> - `pnpm lint -- --quiet`: **0 errors** across workspace TypeScript/TSX sources.
> - `pnpm sim:queue`: **PASS — `81%`** (`94 / 116` simulated patients called within `P80`; `meanAbsErrorMin: 6`, `maxWaitMin: 48.8`).
> - `pnpm --filter @vaidyavani/api load:burst`: **PASS (4/4 targets)** — `20` concurrent hospitals, `300` visits (`600` API calls + `300` Tracker reads + WebSocket `queue:update` probes) in `9.25 s`, `0%` errors (`0 / 900`): API **`p95 = 240.87 ms`** (`< 300 ms`), Tracker **`p95 = 226.88 ms`** (`< 500 ms`), Socket **`p95 = 0.57 ms`** (`< 1000 ms`).
> - `pnpm test` (Vitest): **2/2 shared files (`10/10` tests)** + **12/12 API files (`170/170` tests)** passed, including `3/3` in [phase5-hardening.test.ts](../../apps/api/tests/phase5-hardening.test.ts).
> - `pnpm exec playwright test --reporter=list`: **14/14 E2E & Light/Dark WCAG 2.2 AA Axe tests passed (`2.7m`)**, including Test 14 covering feature toggles, hardening status card, observability & priority-gaming panel, `/api/v1/health` probe, and encrypted patient search.
> - `pnpm seed`: Cleanly reset and seeded `10` demo accounts (`Demo@1234`), `42` drugs, and `26` synthetic EN/HI/TE visits.
>
> Ready for user sign-off (`"go"`) before starting **Phase 6 (Product and Business Layer)**.

---

## 1. Hospital Owner

- **What I checked:** Multi-clinic concurrency tolerance, LAN continuity when clinic WAN internet drops (`CLINIC_EDGE_MODE`), per-hospital module switches, and live system telemetry.
- **What is broken or weak (remaining post-Phase 5):**
  - Multi-node Redis adapter horizontal pub/sub and replica-set transactions are wired for `REDIS_URL` / MongoDB replica-set clusters, while local verification ran against standalone MongoDB (`optimistic_fallback`) and in-memory Socket.IO (`in-memory`); Phase 6 adds customer packaging, self-serve onboarding, and commercial deployment tooling.
- **What I fixed (Phase 5):**
  - Eliminated $O(N^2)$ sequential queue writes in [eta-tracker.ts](../../apps/api/src/services/eta-tracker.ts) (`loadQueueComputeContext`, `hydrateQueueParticipants`, `planQueueEtas`, `flushEtaPlan`) and [patient.controller.ts](../../apps/api/src/controllers/patient.controller.ts), cutting 20-hospital morning OPD burst API `p95` from `572.64 ms` down to **`240.87 ms`** with `0%` errors ([scale-report.md](../scale-report.md)).
  - Added per-hospital module feature flags (`turnTracker`, `kitWorkflow`, `ivrReminders`, `lobby3d`) under `Hospital modules & feature flags` in [AdminSettingsPage.tsx](../../apps/web/src/pages/AdminSettingsPage.tsx) and `CLINIC_EDGE_MODE=true` LAN buffering in [notification-orchestrator.ts](../../apps/api/src/services/notification-orchestrator.ts) so clinic desks remain operational offline while external SMS/WhatsApp dispatches stay safely queued until WAN reconnects.

## 2. Doctor

- **What I checked:** Preservation of queue/vitals/consult approval workflows, optimistic concurrency under replica-set vs standalone MongoDB, and safety-override monitoring integrity.
- **What is broken or weak (remaining post-Phase 5):**
  - Priority-gaming thresholds (`> 30%` P1/P2 across `>= 10` visits in 24h; `>= 3` overrides in 8h) are fixed defaults rather than configurable per clinic specialty (e.g., high-acuity trauma vs general OPD).
- **What I fixed (Phase 5):**
  - Added [db-transaction.ts](../../apps/api/src/utils/db-transaction.ts) (`runWithOptionalTransaction`, `isMongoReplicaSetTopology`, `isReplicaSetUnsupportedError`) across [state-machine.ts](../../apps/api/src/services/state-machine.ts), [audit.ts](../../apps/api/src/services/audit.ts), and [clinical.controller.ts](../../apps/api/src/controllers/clinical.controller.ts) (`approveConsultation`, `dispense`), guaranteeing atomic writes on replica sets while preserving optimistic `version` locking on standalone deployments without regressions in [state-machine.test.ts](../../apps/api/tests/state-machine.test.ts).
  - Kept high-throughput priority ordering backed by compound MongoDB index `{ hospitalId: 1, assignedDoctor: 1, state: 1, priorityLevel: 1, createdAt: 1 }` in [Visit.ts](../../apps/api/src/models/Visit.ts).

## 3. Patient and Family

- **What I checked:** Privacy of returning-patient lookup, STOP opt-out SMS handling, IVR missed-call queue/medicine lookups, Turn Tracker latency under burst load, and DPDP erasure consistency.
- **What is broken or weak (remaining post-Phase 5):**
  - Historical plaintext records created externally before pre-save encryption hooks only become ciphertext once saved again unless a one-time backfill script runs against legacy documents.
- **What I fixed (Phase 5):**
  - Added transparent blind-indexed AES-256-GCM encryption (`v1:<iv>:<tag>:<ct>`) in [pii-crypto.ts](../../apps/api/src/services/pii-crypto.ts) and [Patient.ts](../../apps/api/src/models/Patient.ts) (`phoneHash`, `phoneLast4Hash`, `caregiverPhoneHash`, `nameTokens`), keeping returning-patient lookup, duplicate warnings, IVR missed-call phone matching, `"1"`/`"STOP"` SMS webhooks ([webhook.controller.ts](../../apps/api/src/controllers/webhook.controller.ts)), and DPDP erasure (`DELETE /api/v1/patients/:id`) completely functional while storing zero readable `name`, `phone`, `caregiver.name/phone`, or `abhaId` in MongoDB documents.
  - Maintained sub-`250 ms` Turn Tracker responsiveness under 20x clinic burst (`p95 = 226.88 ms`, `max = 294.75 ms`).

## 4. Clinical Safety

- **What I checked:** Audit hash-chain integrity under encryption/erasure, detection of abnormal emergency priority bumping or frequent safety-override bypassing, and allergy/pediatric guard continuity.
- **What is broken or weak (remaining post-Phase 5):**
  - Automated security alerts notify clinic `admin` accounts inside [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx) and in-app `Notification` records; email/PagerDuty escalation webhooks are deferred.
- **What I fixed (Phase 5):**
  - Built [security-monitor.ts](../../apps/api/src/services/security-monitor.ts) (`evaluatePriorityGamingAlerts`, `checkAndNotifyPriorityGaming`) wired into priority updates and vitals/consultation/dispense safety overrides to detect clinicians marking `> 30%` of `>= 10` visits `P1/P2` within `24h` (`PRIORITY_GAMING_SPIKE`) or logging `>= 3` overrides in `8h` (`EXCESSIVE_SAFETY_OVERRIDES`), surfaced via `GET /api/v1/admin/metrics` and [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx).
  - Verified full preservation of clinical allergy block + override audit and SHA-256 `verifyAuditChain` integrity ([phase5-hardening.test.ts](../../apps/api/tests/phase5-hardening.test.ts)).

## 5. Investor

- **What I checked:** Infrastructure readiness for multi-clinic pilots, observable SLA telemetry (`p95`, outbox lag, worker health), decoupled background workers, and reproducible load metrics.
- **What is broken or weak (remaining post-Phase 5):**
  - Billing plans, tenant provisioning self-service, SLA export PDFs, and clinic onboarding checklists arrive in Phase 6 (`Product and Business Layer`).
- **What I fixed (Phase 5):**
  - Decoupled background jobs into standalone [worker.ts](../../apps/api/src/worker.ts) (`SIGINT`/`SIGTERM` graceful shutdown, outbox batching, watchdogs, follow-up & dose-reminder timers, heartbeat recording via `recordWorkerHeartbeat`).
  - Added sliding-window runtime telemetry & Prometheus exposition (`/api/v1/admin/metrics?format=prometheus`) in [metrics.ts](../../apps/api/src/services/metrics.ts) and [admin.routes.ts](../../apps/api/src/routes/admin.routes.ts), plus `GET /api/v1/health` telemetry ([health.routes.ts](../../apps/api/src/routes/health.routes.ts)) and reproducible load testing ([opd-burst.js](../../scripts/load/opd-burst.js) + `pnpm --filter @vaidyavani/api load:burst`).

## 6. Judge

- **What I checked:** Measurable proof rather than marketing claims—live multi-tenant concurrency numbers, honest disclosure of test conditions, and zero regressions across Phases 1–4.
- **What is broken or weak (remaining post-Phase 5):**
  - External `k6` CLI binary and multi-host Redis cluster were not run natively on the local Windows laptop; exact loopback benchmark assumptions (`NODE_ENV=test` rate-limit exemption for 20 tenants on `127.0.0.1`) and adapter simulation mode are explicitly disclosed in [scale-report.md](../scale-report.md).
- **What I fixed (Phase 5):**
  - Published empirical before/after scale measurements showing API `p95` improved from `572.64 ms` to **`240.87 ms`** across `300` live burst visits (`900` HTTP calls, `0` errors), alongside `170` API integration tests and `14` end-to-end browser/Axe WCAG 2.2 AA tests.

## 7. Security and Compliance

- **What I checked:** Key management flexibility, log PII leakage prevention, webhook replay defenses, Socket.IO LAN CORS/room sanitization, and DB encryption-at-rest verification.
- **What is broken or weak (remaining post-Phase 5):**
  - `EnvKeyProvider` defaults gracefully with `ALLOW_DEMO_SECRETS=true` for local/demo setups; production clinics must explicitly set `ALLOW_DEMO_SECRETS=false`, `PII_ENCRYPTION_KEY`, and `PII_HMAC_KEY`, and attach cloud KMS key rotation adapters to `KeyProvider`.
- **What I fixed (Phase 5):**
  - Implemented KMS-ready `KeyProvider` / `EnvKeyProvider` in [pii-crypto.ts](../../apps/api/src/services/pii-crypto.ts) enforcing versioned `AES-256-GCM` (`v1:iv:tag:ct`) and `HMAC-SHA256` blind indexes, verified by direct MongoDB document inspection in [phase5-hardening.test.ts](../../apps/api/tests/phase5-hardening.test.ts).
  - Replaced ad-hoc request logging with structured JSON [logger.ts](../../apps/api/src/config/logger.ts) (Pino redacting cookies, auth headers, passwords, `phone`, `abhaId`, `recipientPhone`, `patientName`, `caregiverPhone`) + `X-Request-Id` correlation ([request-context.ts](../../apps/api/src/middleware/request-context.ts)) and uncaught rejection/exception counters.
  - Added signed webhook timestamp replay guard (`±300s` `WEBHOOK_REPLAY_WINDOW_SEC` + duplicate replay `REPLAY_DETECTED`) in [webhook.controller.ts](../../apps/api/src/controllers/webhook.controller.ts) and LAN CORS validation (`isClinicLanOrigin`) + optional `@socket.io/redis-adapter` in [sockets/index.ts](../../apps/api/src/sockets/index.ts).

## 8. Developer and QA

- **What I checked:** Static type safety, modular helper factoring, test isolation, index initialization, Light/Dark WCAG 2.2 AA UI compliance on newly added observability & settings sections, and clean demo state.
- **What is broken or weak (remaining post-Phase 5):**
  - Phase 6 will add public landing/pricing, onboarding wizard, pilot-KPI export polish, and any remaining commercial workflows.
- **What I fixed (Phase 5):**
  - Added comprehensive API hardening tests in [phase5-hardening.test.ts](../../apps/api/tests/phase5-hardening.test.ts) (`3/3` passing) covering encryption at rest, blind-indexed search/webhooks, DPDP erasure, replay rejection, `CLINIC_EDGE_MODE=true` buffering, priority-gaming alerts, and Prometheus metrics.
  - Added Playwright E2E Test 14 in [vaidyavani.spec.ts](../../e2e/vaidyavani.spec.ts) verifying [AdminSettingsPage.tsx](../../apps/web/src/pages/AdminSettingsPage.tsx) (`Hospital modules & feature flags`, `Hardening, Scale & Encryption Status`), [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx) (`System Observability & Priority-Gaming Monitor`), `/api/v1/health` probe, and Light/Dark `@axe-core/playwright` contrast checks (`14/14` passing).
