# Phase 6 Crew Review — Product and Business Layer

**Phase:** Phase 6 (`<30 min` Onboarding Wizard with formulary CSV import, Multi-branch schema & branch switcher across users/queues/insights/pilot reports, Impact Economics with No-Show recovery & modelled notification cost estimates, Measured-ROI calculator strictly backed by pilot baseline & measured desk telemetry, public `/known-limits` transparency page, and full safety/business/regulatory/privacy/judge documentation suite)  
**Target Workspace:** `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR`  
**Prior Reviews:** [phase-1.md](./phase-1.md) · [phase-2.md](./phase-2.md) · [phase-3.md](./phase-3.md) · [phase-4.md](./phase-4.md) · [phase-5.md](./phase-5.md)

> [!NOTE]
> Phase 6 verification is **complete** after final code edits:
> - `pnpm build`: **0 errors** across `@vaidyavani/shared`, `@vaidyavani/api`, and `@vaidyavani/web` ([KnownLimitsPage.tsx](../../apps/web/src/pages/KnownLimitsPage.tsx) `3.21 kB` gzip, [PilotReportPage.tsx](../../apps/web/src/pages/PilotReportPage.tsx) `3.63 kB` gzip, [OnboardingPage.tsx](../../apps/web/src/pages/OnboardingPage.tsx) `6.55 kB` gzip, [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx) `5.90 kB` gzip, [LobbyScene.tsx](../../apps/web/src/motion/LobbyScene.tsx) `133.38 kB` gzip).
> - `pnpm lint -- --quiet`: **0 errors** across workspace `.ts` / `.tsx` sources.
> - `pnpm sim:queue`: **PASS — `81%`** (`94 / 116` simulated patients called within `P80`; `meanAbsErrorMin: 6`, `maxWaitMin: 48.8`).
> - `pnpm test` (Vitest): **2/2 shared files (`10/10` tests)** + **13/13 API files (`172/172` tests)** passed, including `2/2` in [phase6-product-business.test.ts](../../apps/api/tests/phase6-product-business.test.ts).
> - `pnpm exec playwright test --reporter=list`: **15/15 E2E & Light/Dark WCAG 2.2 AA Axe tests passed (`4.4m`)**, including Test 15 covering unauthenticated `/known-limits` + Light/Dark WCAG AA, non-admin `403` guard on `/admin/onboarding`, 6-step Onboarding Wizard with CSV formulary import & completion, multi-branch filter on `/insights` & `/pilot-report`, Impact Economics card, and Measured-ROI calculator.
> - `pnpm seed`: Cleanly seeded `10` demo accounts (`Demo@1234`), `42` drugs, and `26` synthetic EN/HI/TE visits across `MAIN` and `EAST` branches.
>
> Ready for user sign-off (`"go"`) before starting **Phase 7 (Red-Team and Polish)**.

---

## 1. Hospital Owner

- **What I checked:** Self-serve clinic setup speed (`< 30 min`), multi-branch campus switching, transparent billing/messaging cost estimates, and ROI calculation integrity.
- **What is broken or weak (remaining post-Phase 6):**
  - Multi-branch filtering tags users and visits inside a shared hospital tenant (`Hospital.settings.branches` + `branchCode`); separate legal entities requiring separate tax IDs/GST invoices still use separate Hospital tenants.
- **What I fixed (Phase 6):**
  - Built the 6-step `< 30 min` Clinic Onboarding Wizard at `/admin/onboarding` ([OnboardingPage.tsx](../../apps/web/src/pages/OnboardingPage.tsx), [admin.controller.ts](../../apps/api/src/controllers/admin.controller.ts)): hospital profile & branch management, EN/HI/TE language & feature toggles, doctor cabin onboarding, fee tariff configuration, bulk CSV formulary import (`POST /api/v1/admin/drugs/import-csv` with sample download and error feedback), Lobby TV pairing, and audited completion tracking (`POST /api/v1/admin/onboarding/complete`).
  - Added multi-branch campus metadata (`Hospital.settings.branches`, `User.branchCode`, `Visit.branchCode`) and `?branchCode=` filtering ([branch-filter.ts](../../apps/api/src/utils/branch-filter.ts)) across visits, queues, user management ([AdminUsersPage.tsx](../../apps/web/src/pages/AdminUsersPage.tsx)), [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx), and [PilotReportPage.tsx](../../apps/web/src/pages/PilotReportPage.tsx).
  - Added the **Measured-ROI & Clinic Unit-Economics Calculator** in [PilotReportPage.tsx](../../apps/web/src/pages/PilotReportPage.tsx) strictly summing real measured time savings across desk stages that have both an admin-entered stopwatch baseline and live visit transitions.

## 2. Doctor

- **What I checked:** Cabin assignment visibility during onboarding/multi-branch setup and non-interference with clinical queues.
- **What is broken or weak (remaining post-Phase 6):**
  - Phase 7 red-team pass will stress-test edge interactions across concurrent multi-branch queues, voice edits, and rapid route switches under throttled conditions.
- **What I fixed (Phase 6):**
  - Onboarding Step 3 (`Doctors & Cabins`) and [AdminUsersPage.tsx](../../apps/web/src/pages/AdminUsersPage.tsx) assign doctors cleanly to branch campuses (`MAIN`, `EAST`, custom) alongside `roomNumber` and `department`, and [visit.controller.ts](../../apps/api/src/controllers/visit.controller.ts) supports branch-filtered queue lookups without breaking single-branch default behavior.

## 3. Patient and Family

- **What I checked:** Transparency around AI/decision-support limits, offline readiness, and multi-branch visit routing.
- **What is broken or weak (remaining post-Phase 6):**
  - `/known-limits` is currently written in concise English for admins, clinicians, and judges; localized patient tooltips in Hindi/Telugu remain focused on `/t/:code`, `/m/:code`, and `/care-card`.
- **What I fixed (Phase 6):**
  - Exposed [KnownLimitsPage.tsx](../../apps/web/src/pages/KnownLimitsPage.tsx) at `/known-limits` directly from the Sign-In screen ([LoginPage.tsx](../../apps/web/src/pages/LoginPage.tsx)) and sidebar, clearly stating non-SaMD boundaries, synthetic formulary status, and simulated adapter defaults.

## 4. Clinical Safety

- **What I checked:** CSV formulary onboarding governance and formal hazard/template documentation.
- **What is broken or weak (remaining post-Phase 6):**
  - Hospital medical superintendents must still review seeded and CSV-imported drugs in `/admin/settings` before promoting them from `demo_unverified` to `verified`.
- **What I fixed (Phase 6):**
  - Enforced inside `importFormularyCsv` ([admin.controller.ts](../../apps/api/src/controllers/admin.controller.ts)) that every bulk-imported formulary item initializes strictly as `demo_unverified` (never bypassing pharmacist sign-off verification) with detailed row-level Zod validation and audit logging.
  - Published [safety-case.md](../safety-case.md) containing the 20-item FMEA Hazard Log (`HZ-01` through `HZ-20` with exact technical controls, test proofs, residual risk, and owners) plus the Clinician-Reviewed Patient Template Governance Log.

## 5. Investor

- **What I checked:** Defensibility, market sizing honesty, unit-cost visibility, and measured operational telemetry on Insights.
- **What is broken or weak (remaining post-Phase 6):**
  - Per-visit notification pricing (`~₹0.15` WhatsApp, `~₹0.18` SMS, `~₹0.60` IVR) and SaaS tiers (`₹4,999`–`₹24,999/mo`) are rate-card estimates; live carrier invoice reconciliation is outside current simulated adapters.
- **What I fixed (Phase 6):**
  - Added `noShowStats` (`noShowCount`, `recoveredCount`, guarded `recoveryRatePct`) and `modelledMessagingCost` (`whatsappSent`, `smsSent`, `voiceCallsSent`, `totalEstimatedInr`, `costPerVisitInr`, `isEstimate: true`, explicit rate-card disclaimer) in [insights.ts](../../apps/api/src/services/insights.ts) and surfaced them under **Impact Economics · Turn Recovery & Notification Unit Cost** in [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx).
  - Authored [business-case.md](../business-case.md) separating proven repository metrics from prospective pilot hypotheses cleanly.

## 6. Judge

- **What I checked:** Hard technical/clinical/business due-diligence readiness, in-app honesty page, and non-fabricated ROI.
- **What is broken or weak (remaining post-Phase 6):**
  - Final Phase 7 adversarial red-team review + fresh clean-clone Docker verification (`docker compose up --build`) remains next.
- **What I fixed (Phase 6):**
  - Published [judge-qa.md](../judge-qa.md) with **42 detailed Q&As** across architecture, security/DPDP, clinical safety, Turn Tracker/Dawa Saathi UX, business unit economics, and failure limits—every answer linked directly to proving code, tests, or docs.
  - Added [KnownLimitsPage.tsx](../../apps/web/src/pages/KnownLimitsPage.tsx) (`/known-limits`) accessible without authentication, surfacing live `/api/v1/health` runtime posture alongside 6 scope disclosure cards.

## 7. Security and Compliance

- **What I checked:** Regulatory clarity (DPDP Act 2023, ABDM M1–M3, CDSCO SaMD), updated encryption/privacy documentation, and admin-only onboarding RBAC.
- **What is broken or weak (remaining post-Phase 6):**
  - Formal third-party VAPT, NHA WASA/M1–M3 certification, and HAPI NRCES FHIR validation remain external pre-production milestones, clearly noted as uncompleted.
- **What I fixed (Phase 6):**
  - Authored [regulatory-notes.md](../regulatory-notes.md) with an explicit non-certification banner covering DPDP, ABDM FHIR R4, CDSCO SaMD boundaries, and TRAI DLT quiet-hours rules.
  - Updated [privacy-and-compliance.md](../privacy-and-compliance.md) to document blind-indexed `AES-256-GCM` encryption, Clinic-Edge cookie rules, HMAC timestamp replay protection, Pino log redaction, priority-gaming monitoring, and DPDP erasure preservation of SHA-256 audit chains.
  - Enforced `admin`-only RBAC + CSRF protection on `/admin/drugs/import-csv` and `/admin/onboarding/complete`, verified in [phase6-product-business.test.ts](../../apps/api/tests/phase6-product-business.test.ts) and Playwright Test 15.

## 8. Developer and QA

- **What I checked:** Clean shared Zod schema exports, branch filter safety (avoiding `$or` overwrite bugs), code-split bundle sizes, ESLint health, Light/Dark WCAG 2.2 AA contrast on every new view, and regression coverage across Phases 1–6.
- **What is broken or weak (remaining post-Phase 6):**
  - Parallel test timing surfaced an async unique-index build race when `enqueueTurnNotification` relied solely on Mongo `E11000` in freshly dropped test DBs—resolved immediately with explicit pre-check (`skipPrecheck` preserved cleanly for pre-deduped batch plans).
- **What I fixed (Phase 6):**
  - Added [phase6-product-business.test.ts](../../apps/api/tests/phase6-product-business.test.ts) (`2/2` integration specs) and Playwright Test 15 in [vaidyavani.spec.ts](../../e2e/vaidyavani.spec.ts) (`15/15` E2E specs + Light/Dark Axe sweeps across `/known-limits`, `/admin/onboarding`, `/insights`, and `/pilot-report`).
