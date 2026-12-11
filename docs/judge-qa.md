# VaidyaVani Judge & Technical Due-Diligence Q&A (42 Questions)

Honest engineering, clinical, privacy, UX, and business answers mapped directly to the exact file, test, or document in the repository that verifies each claim.

---

## A. Scale, Architecture & Real-Time Performance

### 1. Can VaidyaVani hold up at 20–50 concurrent clinics during the 9 AM OPD rush?
Yes. In our live 20-hospital × 15-visit morning burst benchmark (`300` concurrent visits, `600` API calls, `300` Tracker lookups, `0%` errors in `9.25 s`), optimized batch ETA persistence and 3-stage parallel patient registration reduced API `p95` from `572.64 ms` to **`240.87 ms`** (`< 300 ms` target), Tracker `p95` to **`226.88 ms`** (`< 500 ms` target), and Socket.IO broadcast `p95` to **`0.57 ms`** (`< 1000 ms` target). Benchmark conditions (single-host loopback `NODE_ENV=test` rate-limit exemption for shared `127.0.0.1` IP, standalone MongoDB) are disclosed honestly.  
**Proof:** [scale-report.md](./scale-report.md), [load-burst.ts](../apps/api/src/scripts/load-burst.ts), [opd-burst.js](../scripts/load/opd-burst.js), [eta-tracker.ts](../apps/api/src/services/eta-tracker.ts).

### 2. Does `docker compose up --build` require replica sets or `.env` keys?
No. `docker-compose.yml` starts standalone `mongo:7` + Node `app` with zero required `.env` secrets (`ALLOW_DEMO_SECRETS=true` and `simulated` gateway defaults).  
**Proof:** [docker-compose.yml](../docker-compose.yml), [env.ts](../apps/api/src/config/env.ts).

### 3. Wait—what happens if you deploy VaidyaVani onto a multi-node MongoDB replica set in production?
[db-transaction.ts](../apps/api/src/utils/db-transaction.ts) inspects `mongoose.connection.getClient().topology` (`isMongoReplicaSetTopology()`); on replica sets or `mongos`, `runWithOptionalTransaction` executes multi-document ACID `ClientSession` transactions (`approveConsultation`, `dispense`, `transitionVisit`, `writeAudit`), and automatically falls back to optimistic locking (`version`) + atomic `findOneAndUpdate` on standalone MongoDB (`isReplicaSetUnsupportedError`).  
**Proof:** [db-transaction.ts](../apps/api/src/utils/db-transaction.ts), [state-machine.ts](../apps/api/src/services/state-machine.ts), [clinical.controller.ts](../apps/api/src/controllers/clinical.controller.ts), [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts).

### 4. How do you scale Socket.IO across multiple API processes or containers?
Set `REDIS_URL` in environment config. [sockets/index.ts](../apps/api/src/sockets/index.ts) connects `@socket.io/redis-adapter` using two `redis` pub/sub clients dynamically, while gracefully falling back to `in-memory` Socket.IO when `REDIS_URL` is omitted (and never blocking startup if Redis is unavailable). Room traffic is strictly isolated to sanitized channels (`display:{hospitalId}` and `tracker:{visitId}`).  
**Proof:** [sockets/index.ts](../apps/api/src/sockets/index.ts), [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts), `/api/v1/health` (`socketAdapter`, `redis`).

### 5. Can background queue watchdogs and outbox retries run outside the HTTP API process?
Yes. [worker.ts](../apps/api/src/worker.ts) runs cleanly either inline (`WORKER_INLINE=true` default in dev/single-container Docker) or as a dedicated standalone process (`startWorker()`, `WORKER_INLINE=false`) with `SIGINT`/`SIGTERM` graceful timer shutdown, `NotificationOutbox` retry batching, `NO_SHOW` + 25-min idle-consult watchdogs, dose-reminder polling, and heartbeat telemetry.  
**Proof:** [worker.ts](../apps/api/src/worker.ts), [metrics.ts](../apps/api/src/services/metrics.ts), [health.routes.ts](../apps/api/src/routes/health.routes.ts).

### 6. Why not just poll instead of WebSockets, or why keep polling fallback?
Lobby TV (`/display`) and Turn Tracker (`/t/<code>`) use WebSockets for `< 1 s` updates when clinic Wi-Fi/cellular holds, and automatically fall back to polling (`15s` on Tracker) because Tier-2/3 hospital walls and mobile browsers frequently drop idle WebSocket connections.  
**Proof:** [TrackerPage.tsx](../apps/web/src/pages/TrackerPage.tsx), [WaitingDisplayPage.tsx](../apps/web/src/pages/WaitingDisplayPage.tsx).

### 7. What happens when clinic internet completely cuts out mid-OPD (`Clinic-Edge LAN`)?
1) Client-side PWA IndexedDB queues offline Reception/Triage submissions and syncs on reconnect. 2) Font assets (Noto Sans Devanagari & Telugu WOFF2) are bundled locally in `apps/web/public/fonts/`. 3) Enabling `CLINIC_EDGE_MODE=true` accepts clinic LAN browser origins (`192.168.x.x`, `10.x.x.x`, `.local`), keeps HTTP auth cookies working over LAN (`shouldUseSecureCookies()`), keeps all 6 desks, Lobby TV, and 80mm/A4 printing live locally, and buffers external WAN notifications cleanly in `NotificationOutbox` (`status: 'pending'`, zero wasted `attempts`) until WAN reconnects.  
**Proof:** [notification-orchestrator.ts](../apps/api/src/services/notification-orchestrator.ts), [env.ts](../apps/api/src/config/env.ts), [sockets/index.ts](../apps/api/src/sockets/index.ts), [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts), Playwright Test 4.

### 8. Why MongoDB instead of Postgres for clinical records?
Clinical consultations, variable lab LOINC schemas, and per-visit timestamps evolve rapidly across clinics; Mongoose schema validation paired with shared Zod contracts (`@vaidyavani/shared`), compound tenant indexes, atomic `findOneAndUpdate` stock guards, and optional replica-set ACID sessions gave single-command zero-dependency Docker startup without sacrificing transactional consistency.  
**Proof:** [Visit.ts](../apps/api/src/models/Visit.ts), [Drug.ts](../apps/api/src/models/Drug.ts), [db-transaction.ts](../apps/api/src/utils/db-transaction.ts).

---

## B. Security, Encryption & Multi-Tenant Privacy

### 9. If patient `name` and `phone` are AES-256-GCM encrypted in MongoDB, how does returning-patient search still work?
Every `Patient` document encrypts `name`, `phone`, `caregiver.name`, `caregiver.phone`, and `abhaId` into `v1:<iv>:<tag>:<ct>` while computing deterministic `HMAC-SHA256` blind indexes: `phoneHash`, `phoneLast4Hash`, `caregiverPhoneHash`, and normalized prefix `nameTokens` (`pre('save')` / `pre('insertMany')`). Lookup endpoints (`GET /api/v1/patients/lookup`), duplicate checks, `STOP` SMS, and IVR missed calls query those indexed HMAC digests—never unencrypted regex scans over ciphertext.  
**Proof:** [pii-crypto.ts](../apps/api/src/services/pii-crypto.ts), [Patient.ts](../apps/api/src/models/Patient.ts), [patient.controller.ts](../apps/api/src/controllers/patient.controller.ts), [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts).

### 10. Can a rogue developer dump MongoDB and read patient names or phone numbers?
Not when production keys are configured (`PII_ENCRYPTION_KEY`, `PII_HMAC_KEY`, `ALLOW_DEMO_SECRETS=false`): raw MongoDB documents contain `v1:...` ciphertexts and 64-hex HMAC digests, never readable strings—directly asserted via `Patient.collection.findOne` in tests.  
**Proof:** [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts), [pii-crypto.ts](../apps/api/src/services/pii-crypto.ts).

### 11. What prevents someone from breaking the SHA-256 AuditLog hash chain when DPDP Right-to-Erasure anonymizes a patient?
New `AuditLog` entries intentionally store **zero PII** (only `patientId`, `uhid`, OP tokens, and initials like `R.S.`), never full names or phones. `DELETE /api/v1/patients/:id` replaces encrypted PII fields with anonymized tokens and `$unset`s blind indexes without touching `AuditLog`, so `verifyAuditChain()` remains `intact: true`.  
**Proof:** [audit.ts](../apps/api/src/services/audit.ts), [interop.test.ts](../apps/api/tests/interop.test.ts), [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts).

### 12. How do you protect against cross-hospital ObjectId leaks?
Every route extracts `hospitalId` exclusively from the signed `httpOnly` JWT cookie (`req.user.hospitalId`), never from the request body/params, and enforces `hospitalId` equality across all clinical, lab, dispense, bill, export, webhook, and multi-branch queries—returning `404` on foreign IDs.  
**Proof:** [enhancements.test.ts](../apps/api/tests/enhancements.test.ts), [phase2-turn-tracker.test.ts](../apps/api/tests/phase2-turn-tracker.test.ts), [docs/v2-audit.md](./v2-audit.md).

### 13. What leaks if someone guesses a public `/t/:code` or `/m/:code` short link?
1) Short codes use 8-char Crockford Base32 (`40 bits` entropy = ~1.1 trillion space) plus per-IP rate limiting. 2) `/t/:code` renders **zero clinical details** (only OP token, initials, cabin, ETA window) and expires at end-of-day (`410 TRACKER_EXPIRED`). 3) `/m/:code` withholds medicines and Pill Finder behind a mandatory 4-digit phone-last-4 or explicit `birthYear` unlock PIN with brute-force lockouts.  
**Proof:** [short-code.ts](../apps/api/src/services/short-code.ts), [eta-tracker.ts](../apps/api/src/services/eta-tracker.ts), [phase2-turn-tracker.test.ts](../apps/api/tests/phase2-turn-tracker.test.ts), [phase3-dawa-saathi.test.ts](../apps/api/tests/phase3-dawa-saathi.test.ts).

### 14. Why support `birthYear` fallback instead of just SMS OTP?
Because Tier-2/3 rural patients—especially elderly women—frequently share a family phone or have no personal mobile at all. OTP alone locks them out at the pharmacy counter; reception captures explicit `birthYear` (never silently guessed!) and prints a 4-digit unlock PIN on the physical receipt.  
**Proof:** [SPEC_V2.md](../SPEC_V2.md) §0, [patient.controller.ts](../apps/api/src/controllers/patient.controller.ts), [phase3-dawa-saathi.test.ts](../apps/api/tests/phase3-dawa-saathi.test.ts).

### 15. How do webhooks stop spoofed or replayed delivery/payment callbacks?
Every inbound webhook checks raw-body `HMAC-SHA256` via `crypto.timingSafeEqual`, rejects timestamps outside `±WEBHOOK_REPLAY_WINDOW_SEC` (`300s`), and rejects duplicate `(timestamp + signature/payload)` replays with HTTP `409 REPLAY_DETECTED`.  
**Proof:** [webhook.controller.ts](../apps/api/src/controllers/webhook.controller.ts), [webhooks-formulary.test.ts](../apps/api/tests/webhooks-formulary.test.ts), [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts).

### 16. Does external LLM extraction see patient names or phone numbers?
No. When `EXTRACTION_PROVIDER=llm` is active, [pii-redactor.ts](../apps/api/src/ai/pii-redactor.ts) masks phone numbers (`[PHONE]`), ABHA IDs (`[ABHA]`), and patient names (`[PATIENT]`) before calling Gemini/OpenAI, and re-runs deterministic Zod parsing + rule fallback if upstream fails.  
**Proof:** [pii-redactor.ts](../apps/api/src/ai/pii-redactor.ts), [llm-extraction.ts](../apps/api/src/ai/llm-extraction.ts), [extraction.test.ts](../apps/api/tests/extraction.test.ts).

### 17. Are patient phones or cookie tokens leaked into application logs?
No. [logger.ts](../apps/api/src/config/logger.ts) configures Pino's `redact` paths to censor `req.headers.cookie`, `authorization`, passwords, `phone`, `abhaId`, `recipientPhone`, `patientName`, and `caregiverPhone` while correlating requests via `X-Request-Id`.  
**Proof:** [logger.ts](../apps/api/src/config/logger.ts), [request-context.ts](../apps/api/src/middleware/request-context.ts).

---

## C. Clinical Safety, Formulary & Voice Reliability

### 18. Who is liable if AI prescribes a dangerous pediatric dose or misses an allergy?
AI never prescribes. Voice/LLM only drafts editable suggestions with field confidence meters (`ConfidenceMeter`); deterministic TypeScript safety rules ([rules/index.ts](../apps/api/src/rules/index.ts)) enforce `BLOCK` (`422 SAFETY_BLOCK`) on direct/class allergies, pediatric `minAgeYears`, pediatric `mg/kg` bounds, adult single-dose caps, deprecated formulary items, and out-of-stock lots. Only a named licensed clinician can modify or log a justification override (`>= 5` chars) to `AuditLog`.  
**Proof:** [rules/index.ts](../apps/api/src/rules/index.ts), [rules.test.ts](../apps/api/tests/rules.test.ts), [safety-case.md](./safety-case.md).

### 19. How do you stop alert fatigue or doctors abusing safety overrides / emergency priority bumps?
1) Alerts are tiered cleanly (`BLOCK` never suppressible; `WARN` acknowledgeable with audit context). 2) [security-monitor.ts](../apps/api/src/services/security-monitor.ts) automatically detects clinicians logging `>= 3` overrides in an `8h` shift (`EXCESSIVE_SAFETY_OVERRIDES`) or marking `> 30%` of `>= 10` visits as `P1/P2` within `24h` (`PRIORITY_GAMING_SPIKE`) and alerts the hospital admin on `InsightsPage` and `AdminSettingsPage`.  
**Proof:** [security-monitor.ts](../apps/api/src/services/security-monitor.ts), [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts), Playwright Test 14.

### 20. How does voice capture survive a chaotic, noisy Indian OPD lobby?
Multiple redundant layers: 1) Default **Wispr Flow (`W`)** desktop dictation captures high-accuracy code-mixed speech offline/natively into the focused desk input without relying on flaky browser APIs; 2) EN/HI/TE offline deterministic parser handles native scripts and Devanagari/Telugu numerals (`०–९`, `౦–౯`); 3) Server-side vitals plausibility guards catch acoustic number slips (`implausible_spo2`, `implausible_weight`, `implausible_temperature`); 4) One-tap keyboard/sample entry always remains unblocked.  
**Proof:** [rule-extraction.ts](../apps/api/src/ai/rule-extraction.ts), [VoiceConsole.tsx](../apps/web/src/components/VoiceConsole.tsx), [extraction.test.ts](../apps/api/tests/extraction.test.ts), [rules.test.ts](../apps/api/tests/rules.test.ts).

### 21. Why did you replace integer `doseMg` assumptions for syrups, drops, and inhalers?
Because prescribing "1 tablet" of Paracetamol Syrup or Salbutamol Inhaler is meaningless or hazardous for children/COPD patients. Phase 3 added `dosageForm`, `unit`, `stockUnit`, `packSize`, fractional `quantityPerDose` (`0.5` tablet, `5 ml`, `2 puffs`), whole-pack billing math (`Math.ceil`), and flagged injectables/insulin for `"Needs pharmacist counselling in person"`.  
**Proof:** [dose-schedule.ts](../packages/shared/src/dose-schedule.ts), [dawa-saathi.test.ts](../packages/shared/tests/dawa-saathi.test.ts), [phase3-dawa-saathi.test.ts](../apps/api/tests/phase3-dawa-saathi.test.ts).

### 22. What stops an unverified demo drug list from silently hurting patients in a new clinic?
Seeded and CSV-imported drugs enter as `demo_unverified` with visible `"Unverified rules"` badges and a pharmacist verification workflow (`PATCH /admin/drugs/:id/review` + `VERIFY` audit). Deprecated items hard-block prescribing.  
**Proof:** [admin.controller.ts](../apps/api/src/controllers/admin.controller.ts), [webhooks-formulary.test.ts](../apps/api/tests/webhooks-formulary.test.ts), [OnboardingPage.tsx](../apps/web/src/pages/OnboardingPage.tsx).

### 23. How do you catch duplicate therapy across recent repeat OPD visits?
`runPrescriptionSafetyChecks` checks active medications dispensed to the same `patientId` within the past 7 days and raises a visible `duplicate_therapy_7d` warning at both Doctor and Pharmacy desks.  
**Proof:** [rules/index.ts](../apps/api/src/rules/index.ts), [phase3-dawa-saathi.test.ts](../apps/api/tests/phase3-dawa-saathi.test.ts).

### 24. Why does stock deduction never oversell under simultaneous pharmacy counters?
Stock deduction executes atomic conditional batch `$inc` updates (`batches.qty >= deduct`) using FEFO expiry ordering, guarding against concurrent stock races (`409` / stock error cleanly).  
**Proof:** [clinical.controller.ts](../apps/api/src/controllers/clinical.controller.ts), [enhancements.test.ts](../apps/api/tests/enhancements.test.ts).

---

## D. Problem 1 (Turn Tracker) & Problem 2 (Dawa Saathi) UX

### 25. How do you ensure low-priority `P4`/`P5` patients don't starve forever when `P2`/`P3` patients keep arriving?
[queue-policy.ts](../packages/shared/src/queue-policy.ts) combines tier bands (`P2: 400`, `P3: 300`, `P4: 200`, `P5: 100`) with deterministic wait aging (`+2 pts/min`, capped at `+90`) and a bump-protection lock (`+150` pts after `bumpCount >= 3` non-P1 deferrals), while keeping `P1` strictly head-of-line.  
**Proof:** [queue-policy.ts](../packages/shared/src/queue-policy.ts), [engines.test.ts](../packages/shared/tests/engines.test.ts).

### 26. Why show a range (`11:40 to 12:10`) instead of `"17 minutes"`?
Point estimates collapse trust the moment one consult takes 4 minutes longer. [eta-engine.ts](../packages/shared/src/eta-engine.ts) computes `p50`–`p80` intervals rounded to 5 minutes using per-doctor empirical duration samples (`>= 10` samples, falling back cleanly to `8m` new / `5m` follow-up cold start) and caps stale elapsed consults at `2.5x` median so a forgotten click never freezes the waiting room.  
**Proof:** [eta-engine.ts](../packages/shared/src/eta-engine.ts), [engines.test.ts](../packages/shared/tests/engines.test.ts).

### 27. How do you prove the ETA engine is honest rather than decorative?
Every settled visit compares promised `p80Minutes` in `EtaSnapshot` against `actualCalledAt`. `pnpm sim:queue` achieves **81% Wait-Promise accuracy (`94/116`)** with **6m mean absolute error**, and live `InsightsPage` refuses to print an accuracy percentage until `n >= 30` settled samples exist (`"Needs more data"`).  
**Proof:** [sim-queue.ts](../apps/api/src/scripts/sim-queue.ts), [insights.ts](../apps/api/src/services/insights.ts), [phase2-turn-tracker.test.ts](../apps/api/tests/phase2-turn-tracker.test.ts).

### 28. Why don't queue timers turn into `"190h 45m"` like hackathon demos when left sitting overnight?
`getCurrentStateWaitMinutes()` strictly measures time inside the patient's current state (`visit.timestamps[visit.state]`), `isCarryoverVisit` separates visits older than `24h` behind live today visits (`includeCarryover` handling), and Admin Overview provides 1-click **Refresh Demo Timestamps** (`POST /admin/refresh-demo-timestamps`).  
**Proof:** [packages/shared/src/utils/index.ts](../packages/shared/src/utils/index.ts), [phase1-foundations.test.ts](../apps/api/tests/phase1-foundations.test.ts).

### 29. How does a grandmother who loses the printed envelope and has no smartphone still know which pill to take?
Defence in depth: 1) Medicines live inside colour+icon+language thermal-labelled slot bags (`Morning/Sun`, `Afternoon/Noon`, `Night/Moon`, `Only if needed`) with per-batch tablet shape/colour SVG tiles; 2) Missed-call IVR (`/api/v1/webhooks/ivr-missed-call`) recognizes patient or caregiver phone and reads active medicines in EN/HI/TE; 3) Kit C mandates voice teach-back at the pharmacy counter plus caregiver escalation.  
**Proof:** [PharmacyPage.tsx](../apps/web/src/pages/PharmacyPage.tsx), [MedicineHubPage.tsx](../apps/web/src/pages/MedicineHubPage.tsx), [phase3-dawa-saathi.test.ts](../apps/api/tests/phase3-dawa-saathi.test.ts), Playwright Test 12.

### 30. What if the pharmacy printer prints garbage squares (`□□□`) for Hindi or Telugu?
We self-host WOFF2 Noto Sans Devanagari & Telugu subsets directly under `apps/web/public/fonts/` so thermal `80mm` labels and A4 sheets render vernacular scripts identically completely offline without external CDNs.  
**Proof:** `apps/web/public/fonts/`, [ThermalReceiptView](../apps/web/src/components/print/ThermalReceiptView.tsx), [CareCardPage.tsx](../apps/web/src/pages/CareCardPage.tsx).

### 31. How do you know the patient didn't lose someone else's tablet into their bag and use Pill Finder wrongly?
Pill Finder **never** searches a global pill database (which risks fatal lookalike misidentification). It matches colour + shape **exclusively** against that patient's own active dispensed prescription lots, disambiguates identical-looking drugs by warning the patient to verify the strip with a pharmacist, and refuses unknown shapes (`"Do not take it. Ask a pharmacist."`).  
**Proof:** [MedicineHubPage.tsx](../apps/web/src/pages/MedicineHubPage.tsx), [phase3-dawa-saathi.test.ts](../apps/api/tests/phase3-dawa-saathi.test.ts).

### 32. Don't heavy 3D lobbies and page transitions slow down an old clinic PC or annoy doctors in a hurry?
No: 1) The `bare three` 3D lobby (`133.38 kB` gzip <= `300 KB` budget) is lazy-loaded strictly on `/reception`, never blocks form inputs from frame 0, pauses on `document.hidden`, degrades automatically to 2.5D SVG if software WebGL fails, and honors `prefers-reduced-motion` + persistent **Calm mode**. 2) `SilkTransition` completes cleanly (`250–350 ms`) and unmounts immediately if interrupted; `GlassShatter` suppresses shards during voice dictation.  
**Proof:** [LobbyScene.tsx](../apps/web/src/motion/LobbyScene.tsx), [tokens.ts](../apps/web/src/motion/tokens.ts), Playwright Test 13, [phase-4.md](./reviews/phase-4.md).

---

## E. Business Model, Adoption & Honest Limits

### 33. How long does it actually take a real clinic to onboard without an engineering team?
Under 30 minutes via `/admin/onboarding` ([OnboardingPage.tsx](../apps/web/src/pages/OnboardingPage.tsx)): 6 guided steps let a clinic admin configure branches, languages, modules, doctor cabins, upfront fee tariffs, bulk formulary CSV import (`POST /admin/drugs/import-csv`), and Lobby TV pairing, logging completion via `POST /admin/onboarding/complete`.  
**Proof:** [OnboardingPage.tsx](../apps/web/src/pages/OnboardingPage.tsx), [admin.controller.ts](../apps/api/src/controllers/admin.controller.ts), Playwright Test 15.

### 34. How do you know your ROI numbers aren't fabricated demo math?
Every KPI in [InsightsPage.tsx](../apps/web/src/pages/InsightsPage.tsx) and the ROI calculator in [PilotReportPage.tsx](../apps/web/src/pages/PilotReportPage.tsx) enforces strict minimum sample rules (`n >= 30` for ETA accuracy, `n >= 10` for teach-back/reminders, `n >= 5` for no-show recovery) and strictly separates `isDemoSeed` rows from `Live clinic only` telemetry. Zero ROI is shown until the admin saves real stopwatch baseline times and visits exist (`"Needs measured baseline & live visit data"`).  
**Proof:** [insights.ts](../apps/api/src/services/insights.ts), [PilotReportPage.tsx](../apps/web/src/pages/PilotReportPage.tsx), [admin.test.ts](../apps/api/tests/admin.test.ts), [phase1-foundations.test.ts](../apps/api/tests/phase1-foundations.test.ts).

### 35. Why model notification costs instead of hiding carrier fees?
At scale (`200+` visits/day), WhatsApp, DLT SMS, and IVR voice costs determine whether SaaS margins survive. Surfacing `~₹0.15` WhatsApp / `~₹0.18` SMS / `~₹0.60` IVR rate-card estimates per visit builds buyer trust upfront ([business-case.md](./business-case.md)).  
**Proof:** [insights.ts](../apps/api/src/services/insights.ts), [InsightsPage.tsx](../apps/web/src/pages/InsightsPage.tsx).

### 36. Can one multi-branch hospital chain filter queues and telemetry per clinic campus?
Yes. `Hospital.settings.branches` defines campuses (`MAIN`, `EAST`, custom), users and visits carry `branchCode`, and Insights, Pilot Report, Users, Visits, and Queue endpoints filter seamlessly via `?branchCode=...`.  
**Proof:** [branch-filter.ts](../apps/api/src/utils/branch-filter.ts), [admin.controller.ts](../apps/api/src/controllers/admin.controller.ts), [visit.controller.ts](../apps/api/src/controllers/visit.controller.ts).

### 37. Why not use a full open-source EHR like Bahmni or OpenMRS instead?
Bahmni and OpenMRS target inpatient/tertiary hospital administration with multi-week IT setup, Java/SQL infrastructure, English-centric UI, and zero EN/HI/TE code-mixed Wispr dictation, Turn Tracker ETA calibration, or Dawa Saathi physical slot bags. VaidyaVani is purposefully light, clinic-ready in < 30 minutes, and interoperable via FHIR R4 (`GET /api/v1/visits/:id/fhir`).  
**Proof:** [fhir.ts](../apps/api/src/services/fhir.ts), [OnboardingPage.tsx](../apps/web/src/pages/OnboardingPage.tsx), [architecture.md](./architecture.md).

### 38. Are you claiming ABDM, DPDP, or CDSCO certification?
**Never.** We explicitly state zero regulatory certification in [README.md](../README.md), [KnownLimitsPage.tsx](../apps/web/src/pages/KnownLimitsPage.tsx), [regulatory-notes.md](./regulatory-notes.md), and every review doc.  
**Proof:** `/known-limits`, [regulatory-notes.md](./regulatory-notes.md).

### 39. Have you proven clinically that Dawa Saathi increases medication adherence?
**No.** As explicitly documented in [InsightsPage.tsx](../apps/web/src/pages/InsightsPage.tsx) and [business-case.md](./business-case.md), adherence improvement from Kit A/B/C and teach-back is a **pilot measurement hypothesis** to be evaluated prospectively once clinics accumulate `n >= 10` real visits, not a claimed clinical trial outcome.  
**Proof:** [insights.ts](../apps/api/src/services/insights.ts) (`adherenceNote`), [business-case.md](./business-case.md).

---

## F. Failure Modes, Accessibility & QA Proof

### 40. Where can a judge or hospital buyer inspect every flaw and system limitation inside the live UI?
At `/known-limits` ([KnownLimitsPage.tsx](../apps/web/src/pages/KnownLimitsPage.tsx)), linked directly on the Sign-In screen (`/login`) without requiring credentials as well as in the Admin sidebar, displaying both static honest scope limits and a live `/api/v1/health` runtime posture card.  
**Proof:** [KnownLimitsPage.tsx](../apps/web/src/pages/KnownLimitsPage.tsx), [LoginPage.tsx](../apps/web/src/pages/LoginPage.tsx).

### 41. How do you verify WCAG 2.2 AA contrast across both Light (`#FFFCE8`) and Dark (`#0F1A17`) themes, including animated pages?
Every major desk, public page (`/t/:code`, `/m/:code`, `/display`, `/known-limits`), and admin page (`/insights`, `/pilot-report`, `/admin/settings`, `/admin/onboarding`, `/dev/motion`) runs automated `@axe-core/playwright` audits in BOTH Light and Dark themes during Playwright CI/E2E runs, verifying zero contrast or ARIA violations and proper `inert` sheet gating on `BookFlip`.  
**Proof:** [e2e/vaidyavani.spec.ts](../e2e/vaidyavani.spec.ts), [BookFlip.tsx](../apps/web/src/motion/BookFlip.tsx).

### 42. If an engineer inherits this codebase tomorrow, how do they verify nothing broke?
Run three commands end-to-end:
1. `pnpm build && pnpm lint -- --quiet` (`0` TS/ESLint errors across all 3 packages + chunk size inspection)
2. `pnpm sim:queue && pnpm test && pnpm --filter @vaidyavani/api load:burst` (`81%` Wait-Promise sim, `10` shared + `170+` API Vitest/Supertest specs, and live 20-clinic burst load targets)
3. `pnpm exec playwright test` (`14+` Playwright browser + Light/Dark WCAG 2.2 AA Axe checks)  
**Proof:** [package.json](../package.json), [phase-5.md](./reviews/phase-5.md).
