# Phase 1 Crew Review — Truth and Foundations

**Phase:** Phase 1 (Tooling Hygiene, Honest Queues & Telemetry, Multi-Doctor Cabins, Clinical Governance & Reception Foundations)  
**Target Workspace:** `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR`  
**Audit Reference:** [docs/v2-audit.md](../v2-audit.md) | **Prior Review:** [docs/reviews/phase-0.md](./phase-0.md)

> [!NOTE]
> Phase 1 verification is **complete** after final edits:
> - `pnpm build`: **0 errors** (`@vaidyavani/shared`, `@vaidyavani/api`, `@vaidyavani/web`)
> - `pnpm lint -- --quiet`: **0 errors** across all `.ts` / `.tsx` workspace files
> - `pnpm test` (Vitest): **9/9 files passed, 157/157 tests passed** (152 V1 tests + 5 new Phase 1 unit & API integration tests in `phase1-foundations.test.ts`)
> - `pnpm exec playwright test`: **10/10 E2E & WCAG 2.2 AA Axe tests passed** (0 severe contrast or accessibility violations across all 13 clinical/admin routes in Light + Dark modes + `/display` TV board)
> - `pnpm seed`: Refreshed dev MongoDB cleanly (`9` users across 3 doctor cabins, `40` drugs, `26` EN/HI/TE synthetic visits tagged `isDemoSeed: true`)
>
> Awaiting user `"go"` to start **Phase 2**.

---

## 1. Hospital Owner

- **What I checked:** Demo credibility (`D1`, `D2`), multi-doctor capacity (`D4`), clinic local timezone tokenization (`D22`), LAN HTTP deployment cookies (`D21`), and upfront price clarity (`D10`).
- **What is broken or weak (remaining post-Phase 1):**
  - No sub-30-minute self-serve Onboarding Wizard (`Phase 6`) or live wait-promise accuracy / WhatsApp outbox yet (`Phase 2`).
- **What I fixed (Phase 1):**
  - Added `Hospital.settings.timezone` (`Asia/Kolkata` default) and switched daily token prefix generation in [patient.controller.ts](../../apps/api/src/controllers/patient.controller.ts) and [demo-data.ts](../../apps/api/src/seed/demo-data.ts) to timezone-aware `getHospitalDateKey`.
  - Issued short daily tokens (`OP 1`..`OP N`, `opNumber`, `shortToken`) alongside `YYYYMMDD-NNN` across visits, thermal receipts, A4 prescriptions, and `/display` TV boards.
  - Seeded 3 doctor accounts across `Cabin 1`–`Cabin 3` (`doctor@`, `doctor2@`, `doctor3@demo.vaidyavani`), exposed `roomNumber` and `department` in [AdminUsersPage.tsx](../../apps/web/src/pages/AdminUsersPage.tsx) & `/auth/*` user payloads, and added one-click **"Refresh demo timestamps"** (`POST /api/v1/admin/refresh-demo-timestamps`) on [OverviewPage.tsx](../../apps/web/src/pages/OverviewPage.tsx).
  - Added `COOKIE_SECURE` override (`shouldUseSecureCookies()` in [env.ts](../../apps/api/src/config/env.ts)) so Clinic-Edge HTTP LAN deployments keep auth/CSRF cookies working (`D21`).
- **What remains:** Queue ETA engine, Turn Tracker (`/t/<code>`), notification outbox, and Chaos Day / Wait-Promise metrics in Phase 2; clinic onboarding wizard and ROI calculator in Phase 6.

## 2. Doctor

- **What I checked:** Doctor sidebar queue readability (`QueuePatientItem.tsx`), triage priority override (`P1–P5`), multi-doctor assignment (`clinical.controller.ts`), and formulary trust warnings (`D7`).
- **What is broken or weak (remaining post-Phase 1):**
  - Idle consult watchdog (`25m`), `"Running late"` broadcast button, and one-card pre-brief vitals/trend drawer remain for Phase 2 (`P1-8`).
- **What I fixed (Phase 1):**
  - Replaced `truncate` with `line-clamp-2 break-words` + full `title` tooltips on [QueuePatientItem.tsx](../../apps/web/src/components/QueuePatientItem.tsx), [OverviewPage.tsx](../../apps/web/src/pages/OverviewPage.tsx), and [PatientsPage.tsx](../../apps/web/src/pages/PatientsPage.tsx), paired with `OP N` short tokens, pediatric age (`formatPatientAge`), doctor cabin badges (`Cabin 1..3`), and `"Carryover (>24h)"` alerts.
  - Added `POST /api/v1/visits/:id/priority` and inline `P1–P5` priority confirmation/override with required clinical reason & audit trail on both [TriagePage.tsx](../../apps/web/src/pages/TriagePage.tsx) and [DoctorPage.tsx](../../apps/web/src/pages/DoctorPage.tsx).
  - Added prominent **"Unverified rules"** warnings on drug selectors, medication rows, and A4 printed prescriptions ([PrescriptionPrintView.tsx](../../apps/web/src/components/print/PrescriptionPrintView.tsx)) whenever `clinicalStatus !== 'verified'`.
- **What remains:** Next-patient Call & Idle Watchdog + `"Running late"` broadcast in Phase 2; decimal/non-tablet prescribing forms and 7-day duplicate-therapy guard in Phase 3.

## 3. Patient and Family

- **What I checked:** Reception registration (`ReceptionPage.tsx`), waiting TV comprehension (`WaitingDisplayPage.tsx`), public Care Card accuracy (`care-card.ts` & `CareCardPage.tsx`), and upfront fee clarity (`D10`).
- **What is broken or weak (remaining post-Phase 1):**
  - Public Turn Tracker (`/t/<code>`), live ETA minutes + confidence band, `/m/<code>` Audio Hub, local offline Noto WOFF2 fonts (`D18`), and Dawa Saathi physical pouch printing belong to Phases 2–3.
- **What I fixed (Phase 1):**
  - Fixed fake `"Attending Doctor"` pre-consult wording (`doctorName: null` when unassigned, `"Pre-consultation status"` banner + waiting message before doctor approval) on [care-card.ts](../../apps/api/src/services/care-card.ts) and [CareCardPage.tsx](../../apps/web/src/pages/CareCardPage.tsx) (`D5`).
  - Added respectful `"Reading & schedule help"` (`no`/`some`/`yes`, never labelling anyone `"illiterate"`, auto-enlarging Care Card `largeType` when `'yes'`), pediatric `ageMonths`, optional `birthYear`, family/escort `caregiver`, explicit opt-in `consents` (`notifications`, `caregiverSharing`, `voiceReminders`), and accessibility assistance flags in [ReceptionPage.tsx](../../apps/web/src/pages/ReceptionPage.tsx) & [Patient.ts](../../apps/api/src/models/Patient.ts).
  - Added transparent **Estimated OPD fee today** card (`GET /api/v1/patients/fee-estimate`) computing consultation + triage estimate from hospital tariffs, dynamically reflecting 7-day follow-up consultation fee waivers (`consultationFee: 0`, `estimatedTotal: 50`).
  - Updated [WaitingDisplayPage.tsx](../../apps/web/src/pages/WaitingDisplayPage.tsx) and [visit.controller.ts](../../apps/api/src/controllers/visit.controller.ts) (`D25`) to feature prominent `OP N` short tokens, assigned `Cabin N` room callouts, and exclude `BILLING`, `NO_SHOW`, and `>24h` carryover visits from the doctor waiting queue.
- **What remains:** Queue ETA engine, Turn Tracker + WhatsApp/SMS/IVR status notifications (`Phase 2`), and bilingual medicine audio pouches (`Phase 3`).

## 4. Clinical Safety

- **What I checked:** Pediatric dosing logic (`rules/index.ts`), formulary verification governance (`D7`, `D24`), and triage priority mapping (`P1–P5`).
- **What is broken or weak (remaining post-Phase 1):**
  - Whole-tablet/mg integer assumptions vs `0.5` tab/`ml`/`drops`/`puff` dosage forms, high-risk counselling gates, and cross-visit 7-day duplicate checks are slated for Phase 3 (`D12`).
- **What I fixed (Phase 1):**
  - Extended `checkPediatricDose` in [rules/index.ts](../../apps/api/src/rules/index.ts) and `saveConsultation` in [clinical.controller.ts](../../apps/api/src/controllers/clinical.controller.ts) to include fractional `ageMonths` (`ageYears + ageMonths/12`) for `minAgeYears` (`1y 6m` blocked on Ciprofloxacin `minAgeYears: 12`) and `mg/kg` checks on infants (`6m`, verified in `phase1-foundations.test.ts` Test 2).
  - Mounted `PATCH /api/v1/clinical/drugs/:id/review` (`authorize('admin', 'pharmacist')`, `D24`) and added inline **"Verify"** governance actions + **"Unverified rules"** flags on [PharmacyPage.tsx](../../apps/web/src/pages/PharmacyPage.tsx), while keeping `/api/v1/admin/*` strictly admin-only (`403` for non-admins verified by automated tests).
  - Surfaced `hasUnverifiedFormulary` warnings on Doctor Rx, Pharmacy Dispense, Public Care Card, A4 Print, and `verifiedPct` in [insights.ts](../../apps/api/src/services/insights.ts) and [AdminSettingsPage.tsx](../../apps/web/src/pages/AdminSettingsPage.tsx).
- **What remains:** `dosageForm`/`unit` schema extensions, batch appearance checks, risk scoring, print blocks on unverified high-risk orders, and voice Teach-Back in Phase 3.

## 5. Investor

- **What I checked:** Insights & Overview voice ROI honesty (`D2`, `insights.ts`), carryover distortion (`D1`), and testability of live vs demo metrics.
- **What is broken or weak (remaining post-Phase 1):**
  - Wait-Promise Accuracy (`% called within P80`) and multi-hospital Redis/replica-set scale evidence (`docs/scale-report.md`, `k6`) belong to Phases 2 and 5.
- **What I fixed (Phase 1):**
  - Tagged all seeded `Visit` and `VoiceEvent` documents `isDemoSeed: true`, forced live `VoiceEvent` logs (`POST /api/v1/voice/events`) to `isDemoSeed: false`, and defaulted `computeHospitalInsights`, `exportInsightsCsv`, and `getPilotReportData` to `telemetry=live` (`isDemoSeed: { $ne: true }`).
  - Added interactive **"Live clinic only"** / **"Include demo seed"** telemetry switches on [OverviewPage.tsx](../../apps/web/src/pages/OverviewPage.tsx) and [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx) alongside explicit demo-seed counters and `"Needs more data"` empty states.
  - Separated `carryoverActiveVisits` (`>24h` in current state) from `liveActiveVisits` cleanly.
- **What remains:** Snapshot-backed Wait-Promise metrics (Phase 2), Redis + BullMQ horizontal scale (Phase 5), and unit-cost/business-case documentation (Phase 6).

## 6. Judge

- **What I checked:** Demo queue freshness (`D1`), claims honesty (`D2`, `D5`, `D7`), and multi-cabin OPD circulation.
- **What is broken or weak (remaining post-Phase 1):**
  - Interactive Chaos Day / Outbox Dry-Run (`Phase 2`) and the in-app `/known-limits` + `docs/judge-qa.md` deck (`Phase 6`) are not built yet.
- **What I fixed (Phase 1):**
  - Eliminated misleading `190h+` timers by tightening seeded offsets to realistic current-shift waits (`3m–36m`) + adding 1-click **"Refresh demo timestamps"** (`POST /api/v1/admin/refresh-demo-timestamps`), plus explicit amber **"Carryover (>24h)"** badges whenever a visit actually stalls past 24 hours.
  - Prevented seeded voice counts from inflating Overview/Insights default live KPIs, removed `"Attending Doctor"` guesswork on pre-consult Care Cards, and highlighted `"Unverified rules"` everywhere synthetic formulary data is used.
- **What remains:** Chaos Day pre-emption rehearsal & simulated SMS/IVR round-trip tester in Phase 2; `/known-limits` transparency route and Q&A evidence bank in Phase 6.

## 7. Security and Compliance

- **What I checked:** Socket.IO display room isolation (`D13`), `AuditLog` PII hygiene (`D22`/`D23`), pharmacist RBAC separation (`D24`), Reception DPDP granular consents (`D10`), and LAN HTTP cookie configuration (`D21`).
- **What is broken or weak (remaining post-Phase 1):**
  - `runFollowUpReminders` cross-tenant `.limit(100)` bug (`D14`), webhook replay `<=5 min` & per-hospital secret (`D15`), public route rate limiting (`D16`), phone-last-4 Care Card unlock (`Phase 3`), and AES-256-GCM field encryption (`Phase 5`) are scheduled for Phases 2–5.
- **What I fixed (Phase 1):**
  - Split Socket.IO public TV room into `display:${hospitalId}` separate from staff `hospital:${hospitalId}` in [sockets/index.ts](../../apps/api/src/sockets/index.ts), emitting strictly `DisplayQueueEvent` (`initial`, `shortToken`, `roomNumber`, `priorityLevel` — zero `patientName` or `phone`).
  - Removed raw `patient.name` from `AuditLog` entries in `createPatient`, `createVisitForExistingPatient`, `deletePatientRecord`, and `seedHospitalData`, storing only `initials`, `uhid`, `token`, and `shortToken` (`D22`/`D23`).
  - Added granular `Patient.consents` (`clinical`, opt-in `notifications`, `caregiverSharing`, `voiceReminders`) captured cleanly at Reception.
  - Added optional `COOKIE_SECURE` env boolean in [env.ts](../../apps/api/src/config/env.ts), [csrf.ts](../../apps/api/src/middleware/csrf.ts), and [auth.controller.ts](../../apps/api/src/controllers/auth.controller.ts) (`D21`).
- **What remains:** Fix `D14`, `D15`, and `D16` early in Phases 2 & 5, add second-factor patient unlock in Phase 3, and add AES-256-GCM PII encryption + negative cross-tenant harness in Phase 5.

## 8. Developer and QA

- **What I checked:** Monorepo build, ESLint setup (`D19`), portable Playwright paths (`D20`), unit/integration test coverage, and WCAG 2.2 AA Axe contrast compliance across all Light/Dark routes.
- **What is broken or weak (remaining post-Phase 1):**
  - Docker Engine on host machine was unavailable during Phase 1 (`docker compose up --build` still needs verification once Docker Desktop runs); pre-existing minor contrast classes outside Phase 1 edits did not fail Axe severe checks.
- **What I fixed (Phase 1):**
  - Installed `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, and `eslint-config-prettier`, removed unused `@anthropic-ai/sdk` from `apps/web`, and resolved all 26 lint errors -> `pnpm lint -- --quiet` exits `0`.
  - Replaced all 4 hardcoded Windows screenshot paths in [e2e/vaidyavani.spec.ts](../../e2e/vaidyavani.spec.ts) with portable `testInfo.outputPath(...)` (`D20`).
  - Extracted reusable shared TypeScript domain helpers into `@vaidyavani/shared` ([utils/index.ts](../../packages/shared/src/utils/index.ts), [constants/index.ts](../../packages/shared/src/constants/index.ts), [schemas/index.ts](../../packages/shared/src/schemas/index.ts)).
  - Added [phase1-foundations.test.ts](../../apps/api/tests/phase1-foundations.test.ts) (5 end-to-end integration tests) + E2E Test 10 in `e2e/vaidyavani.spec.ts`, verifying `157/157` Vitest tests (`9/9` suites) and `10/10` Playwright + Axe WCAG 2.2 AA tests with zero severe violations.
- **What remains:** Implement Phase 2 (`etaEngine`, `NotificationOutbox`, `/t/<code>`, Turn Tracker, WS `sim:queue`, Chaos Day) once `"go"` is given, and verify Docker build once Docker Desktop is started.
