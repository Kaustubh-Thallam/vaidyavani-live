# Phase 7 Review — Red-Team Audit & Final V2 Handover

**Status:** Passed (`0` Critical / High findings remaining; all post-edit verification suites green)  
**Scope:** Full 8-lens adversarial audit, runtime feature flag enforcement, clinical GET RBAC tightening, Reception sidebar action fix, bundle/performance/Lighthouse accessibility audits, Docker Compose & single-origin production boot verification, and `README.md` V2 sync.

---

## 1. Red-Team Findings & Resolutions

| ID | Severity | Lens(es) | Finding Before Fix | Resolution & Verification |
| --- | --- | --- | --- | --- |
| **RT-01** | **High** | Security, Owner, Judge, QA | `Hospital.settings.features` (`turnTracker`, `kitWorkflow`, `ivrReminders`, `lobby3d`) was configurable in `/admin/settings` and `/admin/onboarding`, but zero runtime paths checked those flags (`admin.controller.ts` also fell back to `false` for 3 sibling flags on partial updates while `Hospital.ts` defaulted to `true`). | Added `resolveHospitalFeatures()` ([`hospital-features.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/utils/hospital-features.ts)), surfaced `hospitalFeatures` on `/auth/login`, `/auth/refresh`, `/auth/me` ([`auth.controller.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/controllers/auth.controller.ts)), fixed partial-update defaults ([`admin.controller.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/controllers/admin.controller.ts)), enforced `403 FEATURE_DISABLED` in [`eta-tracker.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/services/eta-tracker.ts), [`clinical.controller.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/controllers/clinical.controller.ts), [`dose-reminder-scheduler.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/services/dose-reminder-scheduler.ts), and [`webhook.controller.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/controllers/webhook.controller.ts), and gated UI workflows in [`ReceptionPage.tsx`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/web/src/pages/ReceptionPage.tsx) and [`PharmacyPage.tsx`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/web/src/pages/PharmacyPage.tsx). |
| **RT-02** | **High** | Security & Compliance | `GET /clinical/vitals/:visitId`, `GET /clinical/consultations/:visitId`, `GET /clinical/lab-results/:visitId`, and `GET /clinical/bills/:visitId` in [`clinical.routes.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/routes/clinical.routes.ts) required login + `hospitalId` isolation, but lacked role `authorize(...)` checks (allowing e.g. a billing clerk to read raw clinical notes). | Added explicit least-privilege `authorize(...)` guards on all 4 clinical GET routes; verified `403 FORBIDDEN` for `billing` on vitals/consultations/labs and `200 OK` for permitted clinical roles in [`phase7-redteam.test.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/tests/phase7-redteam.test.ts). |
| **RT-03** | **High** | Scale & Reliability | Under 20-hospital concurrent burst traffic, `NotificationOutbox` lacked compound indexes for `(visitId, hospitalId, status, createdAt)` used by `/tracker/:code` and `(hospitalId, eventType, createdAt)` used by ETA alerts, causing extra collection scans. | Added both compound indexes to [`NotificationOutbox.ts`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/models/NotificationOutbox.ts). Re-running `load:burst` (900 calls / 60 clients) dropped duration from `14.83s` (`445.07 ms` P95) down to **`8.87s` (`236.51 ms` API P95, `186.07 ms` Tracker P95, `0%` errors)**. |
| **RT-04** | **Medium** | Patient, Doctor, Reception | Clicking any row in `"Registered today"` on [`ReceptionPage.tsx`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/web/src/pages/ReceptionPage.tsx) executed `onClick={() => {}}`, preventing receptionists from selecting an existing visit to reprint a thermal token slip or re-open `/t/:code` / Care Card. | Wired row selection to load that visit into the active Token Card, generate its Care Card link cleanly, and respect `turnTracker` flag gating. |
| **RT-05** | **Medium** | Patient & Family / A11y | Lighthouse Accessibility scored `98` on `/t/:code` (`label-content-name-mismatch`, missing `<main>`), `/m/:code` (`heading-order`), and `/known-limits` (`heading-order`). | Added `<main>` and matching `aria-label="A+ (Toggle large text)"` in [`TrackerPage.tsx`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/web/src/pages/TrackerPage.tsx), and replaced `<h3>` `<CardTitle>` directly under `<h1>` with `<h2>` in [`MedicineHubPage.tsx`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/web/src/pages/MedicineHubPage.tsx) and [`KnownLimitsPage.tsx`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/web/src/pages/KnownLimitsPage.tsx). All 5 audited routes improved to **`100 / 100`**. |
| **RT-06** | **Low** | Developer & Ops | `docker-compose.yml` triggered a Compose v2 deprecation warning (`version: "3.9"`), and `sw.js` still used `'vaidyavani-shell-dev'`. | Removed obsolete `version` line from [`docker-compose.yml`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/docker-compose.yml) (`docker compose config --quiet` exits `0` with 0 warnings) and bumped PWA cache key to `'vaidyavani-shell-v2'` in [`sw.js`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/web/public/sw.js). |

---

## 2. Eight-Crew Red-Team Evaluation

1. **Hospital Owner:** Can onboard a clinic (`< 30m` wizard), import CSV formularies safely (`demo_unverified`), toggle hospital feature flags (`turnTracker`, `kitWorkflow`, `ivrReminders`, `lobby3d`) with real runtime enforcement, filter branch operations (`MAIN`, `EAST`), and model impact without false ROI claims (`"Needs more data"` below statistical thresholds).
2. **Doctor:** Deterministic `422 SAFETY_BLOCK` triggers on penicillin/allergy cross-matches, adult daily caps, pediatric `minAgeYears`/`maxSingleMgPerKg`, and deprecated formulary; queue claims lock `WITH_DOCTOR`, prior visits allow 1-click `Repeat Rx`, and horizontal leakage to billing clerks via `GET /clinical/consultations/:visitId` is closed (`403`).
3. **Patient & Family:** Zero-PII Turn Tracker (`/t/:code`) exposes rolling P50/P80 windows, step-out & rejoin, and transparent queue ordering without patient names/phones. Medicine Hub (`/m/:code`) locks PHI behind a 4-digit PIN (5-attempt 10-minute lockout) with EN/HI/TE bundled WOFF2 fonts, large text toggle, audio read-aloud, and `100 / 100` Lighthouse Accessibility.
4. **Clinical Safety Officer:** AI voice extraction produces draft fields with `ConfidenceMeter` and `LowConfidenceGate`; safety checks are 100% deterministic TypeScript rules; unverified drugs block patient kit printing unless Admin-overridden; `Kit C` prescriptions block dispense until Counter Teach-Back or audited skip (`kitWorkflow` enabled). Zero regulatory clearance is claimed (`/known-limits`, [`safety-case.md`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/docs/safety-case.md)).
5. **Investor:** Honest unit economics in [`business-case.md`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/docs/business-case.md) separate observed operational telemetry from modelled telecom unit rates (`~₹0.15` WhatsApp / `~₹0.18` SMS / `~₹0.60` IVR) and prospective adherence hypotheses; single-origin zero-key Docker footprint lowers pilot friction.
6. **Judge:** Zero dead links or fake mock buttons (`QueuePatientItem` now actionable, feature flags enforced live across backend & UI, `Chaos Day` & inbound SMS/IVR simulators drive genuine outbox & queue mutations, [`judge-qa.md`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/docs/judge-qa.md) covers 42 Q&As honestly).
7. **Security & Compliance:** Double-submit CSRF on authenticated mutations, `httpOnly` `sameSite=strict` cookies, AES-256-GCM PII encryption + HMAC-SHA256 blind indexes, `publicTokenLimiter` + `aiLimiter`, append-only SHA-256 `AuditLog`, static-only PWA `sw.js` (never caches `/api/`), and verified single-origin production Helmet CSP headers (`0` CSP violations across 7 routes).
8. **Developer & QA:** Strict `tsc` across all 3 packages, `0` ESLint errors, deterministic seeds (`pnpm seed`), discrete-event simulation (`pnpm sim:queue`), Vitest + Supertest (`10` shared + `176` API tests across 14 suites), Playwright + Axe WCAG 2.2 AA (`15` E2E specs), Lighthouse CLI (`100/100`), and repeatable `load:burst` benchmark all verified after the final code edit.

---

## 3. Infrastructure, Production CSP, Bundle Budgets & Accessibility

### Single-Origin Production Boot & Docker Check
- **Docker Compose:** `docker compose config --quiet` passed with `0` warnings after removing the obsolete `version` field. *Limitation:* the Windows host Docker Desktop Linux Engine pipe (`npipe:////./pipe/dockerDesktopLinuxEngine`) was not started during this verification session, so `docker compose up --build` could not build a Linux container locally here and should be run on a host with Docker Engine active.
- **Direct Single-Origin Production Boot:** Compiled `node apps/api/dist/server.js` (`NODE_ENV=production PORT=4010 CLIENT_ORIGIN=http://localhost:4010 ALLOW_DEMO_SECRETS=true AUTO_SEED_DEMO=true WORKER_INLINE=false`) booted in `< 2s`, served built Vite SPA HTML (`200 OK`) with strict Helmet CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'self'`, `connect-src 'self' ws: wss:`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, **`0` CSP violations**, **`0` page errors**, and **`0` serious/critical Axe WCAG 2.2 AA violations** in both Light and Dark themes across `/t/:code`, `/m/:code`, `/known-limits`, `/display`, `/reception`, `/pharmacy`, and `/admin/onboarding`.

### Frontend Bundle Performance Budgets
Measured from final `vite build` output (`apps/web/dist/assets/`):
- **Turn Tracker (`TrackerPage`):** **`18.06 kB` min / `6.00 kB` gzip** (`< 60 KB` gzip budget — `10x` under budget).
- **Medicine Hub (`MedicineHubPage`):** **`18.80 kB` min / `6.34 kB` gzip**.
- **3D Lobby Scene (`LobbyScene` + `three`, lazy-loaded):** **`530.74 kB` min / `133.38 kB` gzip** (`<= 300 KB` gzip target / `<= 400 KB` max).
- **Pill Jar Physics (`PillJarPhysics` + `matter-js`, lazy-loaded on `/motion` & 404):** **`89.07 kB` min / `28.95 kB` gzip**.

### Lighthouse Accessibility Audits (Production Single-Origin Server)
| Route | Score | Failed Audits | Light & Dark Axe Critical/Serious |
| --- | --- | --- | --- |
| **Tracker** (`/t/GZTT6J8J`) | **`100 / 100`** | `0` | `0` |
| **Medicine Hub** (`/m/T8VV75X4`) | **`100 / 100`** | `0` | `0` |
| **Waiting Display** (`/display?token=VV-DEMO-DISPLAY`) | **`100 / 100`** | `0` | `0` |
| **Known Limits** (`/known-limits`) | **`100 / 100`** | `0` | `0` |
| **Reception** (`/reception`) | **`100 / 100`** | `0` | `0` |

---

## 4. Final Verification Gate Results (Post-Final-Edit)

| Command | Scope & Outcome |
| --- | --- |
| `pnpm build` | **Passed** (`0` errors across `@vaidyavani/shared`, `@vaidyavani/api`, `@vaidyavani/web` `vite build` in `6.61s`). |
| `pnpm lint -- --quiet` | **Passed** (`0` errors). |
| `pnpm sim:queue` | **Passed** (`81%` of `116` simulated seen patients called within shown P80 across `120` arrivals; mean abs error `6` min; `maxWaitMin` `48.8`). |
| `pnpm test` | **Passed** (`2/2` files, **`10/10`** tests in `@vaidyavani/shared` + `14/14` files, **`176/176`** tests in `@vaidyavani/api` incl. `phase7-redteam.test.ts`). |
| `pnpm --filter @vaidyavani/api load:burst` | **Passed** (`300` visits / `900` HTTP calls across `20` concurrent clinics in **`8.87s`**: `apiP95 = 236.51 ms < 300 ms`, `trackerP95 = 186.07 ms < 500 ms`, `socketBroadcastP95 = 0.48 ms < 1000 ms`, **`0%` errors**). |
| `pnpm exec playwright test --reporter=list` | **Passed** (**`15/15`** E2E + Light/Dark `@axe-core/playwright` specs in **`2.7m`**, `0` failures, `0` skipped). |
| `pnpm seed` | **Passed** cleanly after E2E (`1` hospital, `10` demo accounts, `42` drugs, `26` synthetic EN/HI/TE visits). |

---

## 5. Final Handover Summary

### What Is Real
- Complete 6-desk OPD state machine (`REGISTERED` -> `COMPLETED` / `NO_SHOW` / `ABANDONED`) with optimistic locking, conflict recovery, and 60s undo.
- Deterministic clinical safety rule engine (direct/class allergies, adult daily caps, pediatric `minAgeYears` & `maxSingleMgPerKg`, interactions, formulary verification, vital plausibility) blocking unsafe prescriptions with `422 SAFETY_BLOCK`.
- Priority + aging queue fairness scheduler, rolling P50/P80 ETA tracker (`/t/:code`), `NotificationOutbox` idempotency, Dawa Saathi `Kit A/B/C` pack-plan & mandatory `Kit C` Counter Teach-Back, FEFO atomic batch decrement, PIN-locked Medicine Hub (`/m/:code`), multi-branch filtering (`branchCode`), CSV formulary onboarding, per-clinic feature flag enforcement, AES-256-GCM PII encryption + HMAC-SHA256 blind indexes, FHIR R4 Bundle export, and tamper-evident SHA-256 `AuditLog`.

### What Is Simulated
- Default messaging (`MESSAGING_PROVIDER=simulated`), ABHA (`ABHA_PROVIDER=simulated`), and UPI settlement (`PAYMENT_PROVIDER=simulated`) run against local simulated adapters and webhook test endpoints unless real vendor credentials are supplied.
- Demo clinic records (`10` accounts, `42` drugs tagged `demo_unverified`, `26` visits across EN/HI/TE) are synthetic seed data.
- `load:burst`, `sim:queue`, Insights messaging unit rates (`~₹0.15` WhatsApp / `~₹0.18` SMS / `~₹0.60` IVR), and Pilot Report savings comparisons are modelled simulations / synthetic benchmarks, not live clinical trial results or telecom bills.

### Known Limits
- Zero regulatory accreditation (no CDSCO SaMD clearance, no ABDM M1–M3 production certification, no DPDP compliance certificate).
- Standalone MongoDB uses optimistic locking + compensation rather than distributed multi-document replica-set ACID transactions (`optimistic_fallback` exposed live on `/api/v1/health` and `/known-limits`).
- Real deployments must disable `ALLOW_DEMO_SECRETS` & `AUTO_SEED_DEMO`, provision 32-byte KMS-managed `PII_ENCRYPTION_KEY` / `PII_HMAC_KEY`, and verify `docker compose up --build` on a host with a running Docker Engine daemon.

### Next Three Improvements
1. **Live Production Gateway Adapters & Webhook Certification:** Add first-class provider packages and sandbox test harnesses for Meta WhatsApp Cloud API / DLT SMS, Exotel/Twilio telephony IVR DTMF callbacks, Razorpay settlement signatures, and ABDM M1–M3 NRCES FHIR validation.
2. **Replica-Set Multi-Document ACID + Redis Scaled Workers:** Deploy MongoDB replica set (`replica_transaction` mode) paired with Redis (`REDIS_URL`) for horizontally scaled `worker.ts` job locking and Socket.IO multi-node fanout.
3. **Prospective Clinical Pilot Instrumentation:** Run a supervised 30-day clinic trial comparing baseline paper workflows against live measured OPD turnaround, ETA calibration error, and patient medication teach-back / dose acknowledgement completion with verified P&T hospital formularies.
