# Phase 0 Crew Review — Audit & Architecture Baseline

**Phase:** Phase 0 (Pre-Build Audit, FMEA, Tenant Matrix, Competitor Scan & Roadmap)  
**Target Workspace:** `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR`  
**Audit Reference:** [docs/v2-audit.md](../v2-audit.md)

> [!NOTE]
> Live baseline execution in `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR` is now **complete**: `pnpm build` (`0` errors), `pnpm test` (`8/8` files, `152/152` passed), `pnpm exec playwright test` (`9/9` E2E + Light/Dark WCAG 2.2 AA passed), live API/DB checks passed, and `pnpm lint` failed on missing `@typescript-eslint/*` root dependencies (`D19`). No Phase 1 feature code has been written; awaiting explicit `"go"` to start Phase 1.

---

## 1. Hospital Owner

- **What I checked:** Onboarding setup cost, demo credibility (`D1`, `D2`, `D4`), messaging/printing hardware reality (`D6`, `D8`), offline resilience (`D9`), and fee estimation transparency.
- **What is broken or weak:**
  - **High:** `190h+` stale active seed queues (`D1`) and mixed demo/live `VoiceEvent` rows (`D2`) make Overview & Insights immediately untrustworthy to a paying clinic owner.
  - **High:** Only one doctor account and no room/cabin fields (`D4`); real polyclinics need multi-doctor queues, zero new TV/printer hardware CapEx (`D6`), and Clinic-Edge LAN fallback (`D9`).
  - **Medium:** No sub-30-minute onboarding wizard, tariff pre-consult estimator, or real-data ROI model yet.
- **What I fixed (Phase 0):** Documented exact root causes across `demo-data.ts`, `insights.ts`, `User.ts`, `adapters.ts`, and `clinical.controller.ts` in [v2-audit.md](../v2-audit.md), verified live API state (`37` visits, `200` taps saved, `2/40` verified drugs), and scoped fixes cleanly across Phases 1–3, 5, and 6.
- **What remains:** Execute Phase 1 (`D1`–`D4`, multi-doctor + cabins, IST daily tokens) and Phase 6 (onboarding + measured ROI) once `"go"` is given.

## 2. Doctor

- **What I checked:** Doctor sidebar queue (`QueuePatientItem.tsx`), consult approval path (`clinical.controller.ts:90-206`), alert/override path, and multi-cabin support.
- **What is broken or weak:**
  - **High (`D4`):** Patient names truncate (`truncate` CSS class on `QueuePatientItem.tsx:93`), risking click errors; lacks idle-consult watchdog (`25 min`) or one-tap `"Running late"` broadcast; lacks pre-brief card with vitals/allergies/last visit cleanly upfront.
  - **Medium:** `WARN` safety alerts lack visit-level acknowledgment controls (`alert fatigue`), and Repeat Rx workflow needs one-tap favourites.
- **What I fixed (Phase 0):** Logged truncation, lack of consult timer protection (`2.5×` cap), and watchdog requirements in the Phase 0 audit & FMEA (Rows #9, #16, #19).
- **What remains:** Queue name rendering & multi-doctor cabins in Phase 1; Call Next / Idle Watchdog / Pre-brief card in Phase 2; alert fatigue controls & Repeat Rx in Phase 1–3.

## 3. Patient and Family

- **What I checked:** Waiting Display (`visit.controller.ts:137-195`, `WaitingDisplayPage.tsx`), Care Card (`care-card.ts`), Reception intake (`Patient.ts`, `patient.controller.ts`), and Patient journey gaps.
- **What is broken or weak:**
  - **Critical (`D6`):** Zero physical colour/icon slot bags or 80 mm pictogram labels accompany strips home; losing an envelope removes all instructions.
  - **High (`D3`, `D5`, `D10`):** TV shows internal tokens (`YYYYMMDD-020`) & jargon (`DOCTOR_REVIEW`), zero wait estimate; Care Card uses 300+ char SMS links, no reading-help flag, no caregiver contact, no Turn Tracker step-out/rejoin, and relies on external Google Fonts (`D18`) that break regional script print offline.
- **What I fixed (Phase 0):** Verified every gap in `Patient.ts`, `care-card.ts`, `visit.controller.ts`, and `app.ts`; benchmarked existing Indian QMS & JSS Geriatric OPD pictogram pouch studies cleanly (without inflating unverified outcomes).
- **What remains:** Reception fields + upfront fee estimate in Phase 1; Turn Tracker `/t/<code>` + IVR + upgraded TV in Phase 2; Dawa Saathi Kit A/B/C + local Noto WOFF2 fonts + `/m/<code>` Audio Hub + Pill Finder in Phase 3; accessible `BookFlip`/`Pour` in Phase 4.

## 4. Clinical Safety

- **What I checked:** Prescription safety rules (`clinical.controller.ts:98-152`), formulary governance (`admin.controller.ts:77, 416-456`), FEFO dispense (`clinical.controller.ts:335-469`), and pediatric/non-tablet safety (`D10`, `D12`).
- **What is broken or weak:**
  - **Critical (`D7`):** Seeded & newly created drugs default to `demo_unverified`, yet doctors and pharmacists see no prominent `"Unverified rules"` warning banner or kit-printing block.
  - **Critical (`D12`):** `Consultation` and `Drug` schemas assume whole-mg integers without `dosageForm`, `unit`, decimal `quantityPerDose` (`0.5` tab / `ml` / `drops` / `puff`), pediatric `ageMonths`, batch `appearance`, or 7-day cross-visit duplicate-therapy checks.
  - **High:** Injectables/insulin/inhalers lack an explicit `"Needs pharmacist counselling in person"` gate, and meal-timing notes are free-text rather than reviewed templates.
- **What I fixed (Phase 0):** Completed code trace of `saveConsultation`, `approveConsultation`, `dispense`, and `reviewDrugFormulary`; codified clinical controls cleanly in FMEA Rows #1, #4, #5, #6, #7, #8, #11, #12, #20, #23.
- **What remains:** Infant `ageMonths` + unverified warnings in Phase 1; `buildDoseSchedule`, batch `appearance`, risk scoring, 7-day duplicate check, print block gate, and voice Teach-Back in Phase 3; `docs/safety-case.md` in Phase 6.

## 5. Investor

- **What I checked:** Telemetry honesty (`D2`, `insights.ts`), scale architecture (`D9`), unit economics transparency, and competitive differentiation.
- **What is broken or weak:**
  - **High (`D2`):** Mixing synthetic seeded `VoiceEvent` rows into Insights inflates taps saved; no Wait-Promise Accuracy (% called within P80) metric exists yet to prove queue reliability.
  - **Medium-High (`D9`):** Single-node Mongo loop rollback, single-instance Socket.IO, and in-process cron prevent 50-hospital horizontal scaling today; no `k6` load evidence exists yet.
  - **Medium:** No unit-cost model (WhatsApp/SMS/IVR per visit) or clinical-adherence hypothesis disclaimer doc.
- **What I fixed (Phase 0):** Identified seeded-vs-live mixing in `demo-data.ts` & `insights.ts`, mapped Indian QMS & pictogram landscape honestly in `v2-audit.md`, and locked metrics to `Needs more data` thresholds (`n >= 30`).
- **What remains:** `isDemoSeed` split in Phase 1; `etaSnapshots` Wait-Promise Accuracy & `sim:queue` in Phase 2; replica-set transactions, Redis sockets, standalone worker & `k6` `docs/scale-report.md` in Phase 5; `docs/business-case.md` in Phase 6.

## 6. Judge

- **What I checked:** Demo fragility (`D1`, `D2`, `D8`), honesty of simulated adapters (`adapters.ts`, `fhir.ts`), and auditability of claims.
- **What is broken or weak:**
  - **High:** Stale `190h+` demo queues and unlabelled seed stats risk immediate scepticism on stage; judges cannot test SMS/IVR inbound flows or emergency pre-emption (`Chaos Day`) interactively without external API keys.
  - **Medium (`D1`–`D12`):** Missing in-app `/known-limits` transparency page and `docs/judge-qa.md`.
- **What I fixed (Phase 0):** Documented exact gaps without hiding or overclaiming anything, verified live API telemetry (`37` visits, `200` taps saved, `2/40` drugs verified) against `:4000`, and captured `D19`–`D25` before Phase 1.
- **What remains:** Live seed refresh + telemetry toggle in Phase 1; Chaos Day + Outbox Dry-Run / Simulated Inbound SMS-IVR tester in Phase 2; WebGL fallback + calm-mode in Phase 4; `/known-limits` + 40+ Q&As in Phase 6.

## 7. Security and Compliance

- **What I checked:** Every route file (`11/11`), controller RBAC & `hospitalId` scoping, WebSocket gateway (`sockets/index.ts`), CSRF (`csrf.ts`), JWT (`auth-utils.ts`), webhooks (`webhook.controller.ts`), PII redactor (`pii-redactor.ts`), and hash-chained `AuditLog` (`audit.ts`).
- **What is broken or weak:**
  - **Critical (`D13`):** `sockets/index.ts` places `displayOnly` Lobby TV clients inside `hospital:${hospitalId}`, receiving `emitQueueUpdate` broadcasts that leak **plaintext `patientName`**.
  - **High (`D14`, `D23`):** `runFollowUpReminders` queries `.limit(100)` globally before `hospitalId` filtering (cross-tenant starvation) and interpolates plaintext `patient.name` into SMS without IST quiet hours; `patient.controller.ts` & `interop.controller.ts` write plaintext `patient.name` into immutable `AuditLog` entries (`D23`).
  - **High (`D15`, `D16`, `D21`):** Webhook receivers lack a `<= 5 min` replay timestamp guard and rely on a shared global secret across tenants; `/care-card`, `/display-queue?token=`, and `/webhooks/*` lack route-level rate limiting; `CareCard` lacks phone-last-4 unlock (`D5`); `auth.controller.ts` & `csrf.ts` force `Secure` cookies in production even over plain HTTP LAN (`D21`).
  - **Medium (`D10`, `D17`):** `Patient` lacks separate versioned consents; PII (`name`, `phone`) sits plaintext in MongoDB (`AES-256-GCM` + `HMAC-SHA256` blind indexes needed in Phase 5).
- **What I fixed (Phase 0):** Completed the full line-by-line Tenant-Isolation & Security Matrix in [v2-audit.md](../v2-audit.md) across all `/api/v1/*` routes, exposing `D13`–`D16` and `D21`/`D23` prior to feature work, and added the `AuditLog` PII redaction + LAN cookie rules to `SPEC_V2.md`.
- **What remains:** Remediate `D13` WS channel split, `D21` cookie flag, `D23` audit payload cleanup, `D14` scheduler scoping & `D16` rate limits in Phases 1–2; `/m/<code>` + 2nd-factor unlock in Phase 3; field encryption + blind indexes + `D15` webhook replay guard + negative cross-tenant test suite in Phase 5.

## 8. Developer and QA

- **What I checked:** Monorepo build (`pnpm build`), API/rules Vitest suite (`pnpm test`), Playwright E2E + Axe WCAG 2.2 AA (`pnpm exec playwright test`), workspace linter (`pnpm lint`), `package.json`, `Dockerfile`, and `e2e/vaidyavani.spec.ts`.
- **What is broken or weak:**
  - **High (`D19` — newly discovered):** `pnpm lint` fails with exit code `2` because `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` are missing from root `package.json`, while `apps/web/package.json` holds an unused `@anthropic-ai/sdk` devDependency.
  - **High:** Queue ordering, ETA calculation, and dose scheduling currently reside mixed inside controllers/services rather than pure, exhaustively unit-tested helpers in `packages/shared`.
  - **Medium (`D17`, `D20`, `D22`):** Child clinical models (`Vitals`, `Consultation`, `LabResult`, `Dispense`) rely on parent `Visit` joins rather than carrying first-class `hospitalId` fields; `e2e/vaidyavani.spec.ts` hardcodes 4 personal Windows screenshot paths (`D20`); daily token prefixing uses UTC instead of `Asia/Kolkata` (`D22`).
- **What I fixed (Phase 0):** Executed the full runtime baseline (`pnpm build` PASS, `pnpm test` 8/8 files & 152/152 tests PASS, `pnpm exec playwright test` 9/9 PASS, live API checks PASS), updated [SPEC_V2.md](../../SPEC_V2.md) with 5 verified engineering gap-fills (`timezone`, `packSize`/`stockUnit`, `birthYear` PIN fallback, `NO_SHOW` FSM alignment, DPDP `AuditLog`/LAN cookie rules), and finalized [v2-audit.md](../v2-audit.md).
- **What remains:** Fix `D19` (`pnpm lint`), `D20` (portable E2E screenshot paths), and Phase 1 foundations upon explicit `"go"`; verify `docker compose up --build` once Docker Engine is running.
