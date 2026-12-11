# Phase 3 Crew Review — Dawa Saathi (Pharmacist Counter, Slot Bags & Medicine/Care Hub)

**Phase:** Phase 3 (`buildDoseSchedule`, `computeMedicationRisk`, non-tablet/fractional Rx + 7-day duplicate therapy guard, per-batch pill appearance + Receive Stock Batch, Pharmacist Counter Pack Plan + Kit A/B/C + Teach-Back Gate, formulary print gate + admin override, offline Noto Devanagari/Telugu WOFF2 fonts, `DoseReminder` quiet-hours & escalation scheduler, IVR lost-envelope EN/HI/TE recovery, and public `/m/:code` Medicine & Care Hub)  
**Target Workspace:** `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR`  
**Audit Reference:** [docs/v2-audit.md](../v2-audit.md) | **Prior Reviews:** [phase-1.md](./phase-1.md) · [phase-2.md](./phase-2.md)

> [!NOTE]
> Phase 3 verification is **complete** after final code edits:
> - `pnpm build`: **0 errors** across `@vaidyavani/shared`, `@vaidyavani/api`, and `@vaidyavani/web`; lazy-loaded [MedicineHubPage.tsx](../../apps/web/src/pages/MedicineHubPage.tsx) chunk is **`18.17 kB` (`6.08 kB` gzip)** and [TrackerPage.tsx](../../apps/web/src/pages/TrackerPage.tsx) is **`17.99 kB` (`5.98 kB` gzip)**, well under the `< 60 KB` gzip budget.
> - `pnpm lint -- --quiet`: **0 errors** across all `.ts` / `.tsx` workspace files.
> - `pnpm sim:queue`: **PASS — `81%`** (`94/116` simulated patients called within `P80`; `meanAbsErrorMin: 6`).
> - `pnpm test` (Vitest): **2/2 shared files (`10/10` tests)** + **11/11 API files (`167/167` tests)** passed (including `5/5` integration tests in [phase3-dawa-saathi.test.ts](../../apps/api/tests/phase3-dawa-saathi.test.ts) plus all `162` V1/Phase 1/Phase 2 tests).
> - `pnpm exec playwright test`: **12/12 E2E & WCAG 2.2 AA Axe tests passed (`2.0m`)**, including Test 12 covering fractional/food-timing Rx -> Receive Stock Batch (visual appearance) -> Kit C Pack Plan -> Light/Dark Axe sweep -> Slot Bag Print DOM -> Counter Teach-Back -> Dispense -> Insights Dawa Saathi card -> mobile `/m/:code` zero-PII gate, wrong-PIN rejection, unlock, strict Pill Finder match & unknown refusal, and `"Mark taken"` dose ack + offline Noto `.woff2` `200` font check.
> - `pnpm seed`: Seeds 10 demo accounts (`Demo@1234`), `42` formulary items (including liquid syrup `PARA_SYR` & inhaler `SALB_INH` with batch appearances), `26` synthetic EN/HI/TE patients (`birthYear`, `medicineCode`), sample Kit A/B/C `Dispense` rows, and demo `DoseReminder` records.
>
> Ready for user sign-off (`"go"`) before starting **Phase 4 (Motion Artistry & Polish)**.

---

## 1. Hospital Owner

- **What I checked:** Non-tablet billing accuracy (`packSize`), counter turnaround overhead vs safety gates, print readiness offline, and honest adherence reporting.
- **What is broken or weak (remaining post-Phase 3):**
  - Voice/WhatsApp reminder delivery still runs against the built-in zero-key simulated adapter (`Simulated adapter`) in local environments; real DLT/WhatsApp templates must be provisioned in production.
  - Self-serve Clinic Onboarding Wizard and ROI Calculator belong to Phase 6.
- **What I fixed (Phase 3):**
  - Updated authoritative pharmacy stock deduction (`checkStock`) and billing preview (`computeBillPreviewData` in [clinical.controller.ts](../../apps/api/src/controllers/clinical.controller.ts)) to account for `packSize`, `quantityPerDose`, and `dosageForm` (e.g., billing 60ml syrup bottles accurately while keeping V1 tablet quantities unchanged).
  - Bundled offline `@fontsource/noto-sans-devanagari` and `@fontsource/noto-sans-telugu` `.woff2` subsets into `apps/web/public/fonts/` and removed external CDN dependencies in [globals.css](../../apps/web/src/styles/globals.css), ensuring A4 & 80mm [SlotBagPrintView.tsx](../../apps/web/src/components/print/SlotBagPrintView.tsx) renders cleanly even offline.
  - Added 8-char Crockford `/m/<code>` Medicine Hub links + non-smartphone `birthYear` PIN unlock hints to printed OP slips in [ReceptionPage.tsx](../../apps/web/src/pages/ReceptionPage.tsx) and [ThermalReceiptView.tsx](../../apps/web/src/components/print/ThermalReceiptView.tsx).

## 2. Doctor

- **What I checked:** Ergonomics for half-tablets, liquid syrups, inhalers, meal timings, and catching recent cross-visit overlapping medications.
- **What is broken or weak (remaining post-Phase 3):**
  - Tapering dose courses (`days 1–3 then step-down`) and multi-step insulin sliding scales are flagged for in-person pharmacist counselling rather than auto-expanded into custom multi-week slot grids.
- **What I fixed (Phase 3):**
  - Extended [DoctorPage.tsx](../../apps/web/src/pages/DoctorPage.tsx) and [PrescriptionPrintView.tsx](../../apps/web/src/components/print/PrescriptionPrintView.tsx) with `dosageForm`, `quantityPerDose` (`step="0.25"` for `0.25`/`0.5`/`1`/`5`), and `foodRelation` (`before_food`, `after_food`, `with_food`, `empty_stomach`, `anytime`) plus `HS` bedtime slot support, preserving all existing form semantics.
  - Implemented `checkDuplicateTherapy` in [rules/index.ts](../../apps/api/src/rules/index.ts) wired into `saveConsultation` in [clinical.controller.ts](../../apps/api/src/controllers/clinical.controller.ts) to emit non-blocking `WARN` `'duplicate_therapy_7d'` banners whenever the same drug or overlapping therapeutic class (excluding vitamins/supplements) was dispensed for that patient within 7 days.

## 3. Patient and Family

- **What I checked:** Privacy behind a memorable PIN, support for patients without phones, pre-literate iconography, colour-blind distinction, and lost-bag recovery.
- **What is broken or weak (remaining post-Phase 3):**
  - Browser Web Speech (`speechSynthesis`) read-aloud quality varies by device Hindi/Telugu OS voices; server IVR TTS fallback provides guaranteed multilingual strings.
- **What I fixed (Phase 3):**
  - Built mobile-first [MedicineHubPage.tsx](../../apps/web/src/pages/MedicineHubPage.tsx) (`/m` and `/m/:code`, `6.08 kB` gzip) featuring a zero-PII hospital teaser, 4-digit PIN unlock supporting phone last-4, caregiver phone last-4, or registered `birthYear` ([Patient.ts](../../apps/api/src/models/Patient.ts)), EN/HI/TE speech readout, large-text mode, `.ics` follow-up calendar download, Patient/Caregiver `"Mark taken"` dose ack (`POST /api/v1/medicine-hub/:code/dose-ack`), and past visit + lab history (`My Records`).
  - Built [PillTileSvg.tsx](../../apps/web/src/components/meds/PillTileSvg.tsx) rendering deterministic inline SVG shapes, colours, food pictograms, and colour+symbol+script Slot Bag cards so colour is never the sole carrier of meaning.
  - Built the strictly scoped **"Which tablet is this?" Pill Finder** (`POST /api/v1/medicine-hub/:code/pill-finder`): searches ONLY the patient's active visit prescription/batch appearances, handles multi-match ambiguity warnings, and explicitly refuses unmatched tablets (`notInPrescription: true`).
  - Extended `processIvrMissedCall` in [webhook.controller.ts](../../apps/api/src/controllers/webhook.controller.ts) so missed calls with a `medicineCode` or post-dispense callers hear clinician-reviewed EN/HI/TE medication readouts (`mode: 'medicine'`), logging `'IVR_MED_RECOVERY'` for auditability.

## 4. Clinical Safety

- **What I checked:** Kit stratification fidelity, Kit C teach-back enforcement, honest slot-bag limits, and formulary verification enforcement before printing patient kits.
- **What is broken or weak (remaining post-Phase 3):**
  - Visual batch appearances rely on accurate selection at Stock Receipt (`Receive batch`); stock transferred without batch metadata defaults to round/white preview until updated.
- **What I fixed (Phase 3):**
  - Built pure shared `buildDoseSchedule` ([dose-schedule.ts](../../packages/shared/src/dose-schedule.ts)) and `computeMedicationRisk` ([medication-risk.ts](../../packages/shared/src/medication-risk.ts)) stratification (`Kit A`, `Kit B`, `Kit C`), static clinician-reviewed EN/HI/TE meal/missed-dose/red-flag templates (zero LLM advice generation at runtime), honest `honestFit` fallback guidance when courses exceed 14 days or 5 medicines, and `SOS` daily ceiling guidance.
  - Enforced server-side `422 TEACH_BACK_REQUIRED` in `POST /api/v1/clinical/dispense` ([clinical.controller.ts](../../apps/api/src/controllers/clinical.controller.ts)) for `Kit C` visits unless `'passed'` / `'demonstrated'` or `'skipped'` with an audited `>= 5`-character `overrideReason`.
  - Enforced server-side `422 UNVERIFIED_FORMULARY` on `POST /api/v1/clinical/dispense/:visitId/kit-print` whenever any prescribed drug has `clinicalStatus !== 'verified'` (pharmacists cannot bypass: `403 FORBIDDEN`; only admins may record an audited override).

## 5. Investor

- **What I checked:** Honest metric gating and clear separation of measured pilot outputs vs hypotheses.
- **What is broken or weak (remaining post-Phase 3):**
  - Horizontal scaling / multi-replica Socket.IO Redis adapter & burst load metrics are scheduled in Phase 5.
- **What I fixed (Phase 3):**
  - Extended [insights.ts](../../apps/api/src/services/insights.ts) and [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx) with `dawaSaathi` metrics (`kitMix`, `teachBackFirstAttemptPct`, `reminderAckPct`, `caregiverEscalations`, `ivrMedicationRecoveries`, plus CSV rows) that strictly return `null` (`"Needs more data"`) when denominator `n < 10`, alongside an explicit disclosure that adherence improvement is a pilot measurement hypothesis.

## 6. Judge

- **What I checked:** End-to-end live demonstrability across Reception -> Doctor -> Pharmacy Counter -> Patient Mobile Hub, plus accessibility polish across light and dark themes.
- **What is broken or weak (remaining post-Phase 3):**
  - Choreographed UI motion polish (`motion` / Phase 4) and guided `/known-limits` presentation (Phase 6) remain ahead.
- **What I fixed (Phase 3):**
  - Upgraded [PharmacyPage.tsx](../../apps/web/src/pages/PharmacyPage.tsx) with **Receive batch** appearance modal + live SVG preview, **Kit C / Score** stratification banner, interactive colour+icon+text **Slot-Bag Pack Plan**, Counter **Teach-Back**, and **"Print Slot Bags"** wired to [SlotBagPrintView.tsx](../../apps/web/src/components/print/SlotBagPrintView.tsx).
  - Fixed a Dark Mode WCAG 2.2 AA contrast issue (`4.39` -> `> 10:1`) discovered by Axe during Test 12 on selected [QueuePatientItem.tsx](../../apps/web/src/components/QueuePatientItem.tsx) OP token badges (`dark:text-teal-200 dark:bg-dark-bg/85`), plus `/50` -> `/75` contrast & `tabIndex={0}` scroll regions on Pharmacy, Care Card, and Insights.

## 7. Security and Compliance

- **What I checked:** Public Hub PIN brute-force defense, zero-PII unauthenticated disclosure, IST reminder quiet hours, caregiver consent enforcement, and RBAC on print overrides.
- **What is broken or weak (remaining post-Phase 3):**
  - Webhook timestamp replay protection (`D15`) and AES-256-GCM blind-indexed field encryption are scheduled in Phase 5.
- **What I fixed (Phase 3):**
  - Enforced 5-attempt brute-force lockout (`429 MEDICINE_HUB_LOCKED` for 10 minutes) in [care-card.ts](../../apps/api/src/services/care-card.ts), applied `publicTokenLimiter` to `/api/v1/medicine-hub` in [app.ts](../../apps/api/src/app.ts), and verified zero PII leaves `/api/v1/medicine-hub/:code` prior to unlock.
  - Enforced strict `21:00–07:00` IST quiet hours, course-end `'stopped'` termination, consent checks, and 90-minute Kit C caregiver escalation inside [dose-reminder-scheduler.ts](../../apps/api/src/services/dose-reminder-scheduler.ts) and [worker.ts](../../apps/api/src/worker.ts).

## 8. Developer and QA

- **What I checked:** Full workspace compilation, ESLint compliance, Vite chunk budgets, API & shared unit/integration coverage, database seeding, and E2E + Axe Dark/Light verification.
- **Fixes verified post-final-edit:**
  - Fixed cross-visit 7-day duplicate therapy therapeutic-class resolution in [clinical.controller.ts](../../apps/api/src/controllers/clinical.controller.ts) by resolving prior dispensed item `Drug.class` values in `saveConsultation`.
  - Fixed HTML5 native `stepMismatch` blocking form submission on `DoctorPage`'s `Quantity per dose` input by switching `step="0.25"` alongside `min="0.25"`.
  - Added [dawa-saathi.test.ts](../../packages/shared/tests/dawa-saathi.test.ts) (`3` tests), [phase3-dawa-saathi.test.ts](../../apps/api/tests/phase3-dawa-saathi.test.ts) (`5` integration suites), and Playwright E2E Test 12 ([vaidyavani.spec.ts](../../e2e/vaidyavani.spec.ts)).
- **Remaining:** Await user `"go"` to start **Phase 4 (Motion Artistry & Polish)**.
