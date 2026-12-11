# Phase 2 Crew Review — Turn Tracker, Queue Policy & Notification Orchestration

**Phase:** Phase 2 (`queuePolicy`, `etaEngine`, `pnpm sim:queue`, `NotificationOutbox` & worker, public `/t/:code` Turn Tracker, Doctor Call-Next / Running Late / Idle Watchdog, `'attendant'` Floor Marshal `/attendant`, 10-ft Lobby TV upgrade, Chaos Day, Admin Outbox & Inbound SMS/IVR Lab)  
**Target Workspace:** `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR`  
**Audit Reference:** [docs/v2-audit.md](../v2-audit.md) | **Prior Review:** [docs/reviews/phase-1.md](./phase-1.md)

> [!NOTE]
> Phase 2 verification is **complete** after final edits:
> - `pnpm build`: **0 errors** (`@vaidyavani/shared`, `@vaidyavani/api`, `@vaidyavani/web`); lazy-loaded [TrackerPage.tsx](../../apps/web/src/pages/TrackerPage.tsx) chunk is **`17.99 kB` (`5.98 kB` gzip)**, well under the `< 60 KB` gzip budget.
> - `pnpm lint -- --quiet`: **0 errors** across all `.ts` / `.tsx` workspace files.
> - `pnpm sim:queue`: **PASS — `81%`** (`94/116` simulated patients called within shown `P80`; `meanAbsErrorMin: 6`, `maxWaitMin: 48.8`, `p1Count: 8`, `stepOutRecoveryCount: 7`, `noShowCount: 4`).
> - `pnpm test` (Vitest): **1/1 shared file (`7/7` tests)** + **10/10 API files (`162/162` tests)** passed (including `5/5` integration tests in [phase2-turn-tracker.test.ts](../../apps/api/tests/phase2-turn-tracker.test.ts) plus all `157` existing V1 and Phase 1 tests).
> - `pnpm exec playwright test`: **11/11 E2E & WCAG 2.2 AA Axe tests passed (`2.8m`)**, including Test 11 covering registration -> mobile `/t/:code` -> step-out/rejoin -> Chaos Day -> `/display` -> Doctor `Call next` -> `/attendant` -> `/admin/outbox` with zero serious/critical Light & Dark Axe violations.
> - `pnpm seed`: Seeds 10 accounts (including `'attendant'` Floor Marshal), 40 formulary items, 26 synthetic visits with 8-character Crockford `trackerCode`s, initial `etaCache`, and sample Outbox delivery records.
>
> Ready for user sign-off (`"go"`) before starting **Phase 3 (Dawa Saathi)**.

---

## 1. Hospital Owner

- **What I checked:** Multi-cabin queue throughput, attendant role delegation, public waiting room clarity, operational Queue Health visibility, and SMS/WhatsApp provider readiness.
- **What is broken or weak (remaining post-Phase 2):**
  - External Meta WhatsApp Cloud API, DLT SMS, and IVR telephony remain simulated in zero-key demo mode (`provider` + `'Simulated adapter'` badge), even though exact production vendor JSON payloads are constructed in `NotificationOutbox.vendorPayload`.
  - Onboarding Wizard and ROI business calculator remain slated for Phase 6.
- **What I fixed (Phase 2):**
  - Added the **`attendant` (Floor Queue Marshal)** role across [constants](../../packages/shared/src/constants/index.ts), [AuditLog.ts](../../apps/api/src/models/AuditLog.ts), [navigation.ts](../../apps/web/src/lib/navigation.ts), [AttendantMarshalPage.tsx](../../apps/web/src/pages/AttendantMarshalPage.tsx), and seeded `attendant@demo.vaidyavani` (`Floor Marshal Ravi`) in [demo-data.ts](../../apps/api/src/seed/demo-data.ts).
  - Built the **Queue Health & Turn Tracker Pulse** panel (`GET /api/v1/visits/health`) on [OverviewPage.tsx](../../apps/web/src/pages/OverviewPage.tsx) reporting pre-doctor wait counts, oldest waiter, 20-minute step-outs, `>= 3` bump-protected tokens, `>25m` idle consults, doctor delay statuses, and live Outbox delivery tallies.
  - Upgraded the thermal/slip flow in [ReceptionPage.tsx](../../apps/web/src/pages/ReceptionPage.tsx) and [ThermalReceiptView.tsx](../../apps/web/src/components/print/ThermalReceiptView.tsx) with an 8-character `/t/<code>` Turn Tracker QR code and shortcut.
- **What remains:** Pharmacy Dawa Saathi physical pouch printing & `/m/:code` Medicine Hub in Phase 3; onboarding & branch filtering in Phase 6.

## 2. Doctor

- **What I checked:** Cabin turn calling ergonomics, absent patient recovery, running-late transparency, pre-consult context switching, and forgotten active consult timers.
- **What is broken or weak (remaining post-Phase 2):**
  - Fractional dosing (`0.5` tablet), syrups/inhalers, and 7-day cross-visit duplicate checks belong to Phase 3.
- **What I fixed (Phase 2):**
  - Added `POST /api/v1/visits/call-next`, `POST /api/v1/visits/:id/absent`, `POST /api/v1/visits/:id/recall`, and `POST /api/v1/visits/doctor-delay` in [visit.controller.ts](../../apps/api/src/controllers/visit.controller.ts) and wired **Call next**, **Recall**, **Absent**, and **`+10m / +15m / On time`** controls into [DoctorPage.tsx](../../apps/web/src/pages/DoctorPage.tsx).
  - Added the **Pre-brief strip** (vitals snapshot, allergies, prior diagnosis, wait time) and a **`25m` Idle Consult Watchdog** alert banner in [DoctorPage.tsx](../../apps/web/src/pages/DoctorPage.tsx) plus periodic 60s background detection in [worker.ts](../../apps/api/src/worker.ts).
  - Settled open `EtaSnapshot` rows (`settleOpenEtaSnapshots`) whenever a visit is called into `WITH_DOCTOR` to measure actual vs promised wait accuracy.
- **What remains:** Prescription dosage-form schema & high-alert counseling gates in Phase 3.

## 3. Patient and Family

- **What I checked:** Wait transparency without medical jargon, zero-PII public lookup, temporary step-out forgiveness, low-vision readability, Hindi/Telugu support, and 10-foot lobby TV legibility.
- **What is broken or weak (remaining post-Phase 2):**
  - Bilingual `/m/<code>` Medicine & Audio Hub, Care Card phone-last-4 unlock, and animated `Pour`/`BookFlip`/`LobbyScene` motion enhancements are scheduled for Phases 3 and 4.
- **What I fixed (Phase 2):**
  - Built mobile-first [TrackerPage.tsx](../../apps/web/src/pages/TrackerPage.tsx) at `/t` and `/t/:code` (`5.98 kB` gzip) featuring OP token, cabin/doctor info, IST expectation window (`p50–p80`), liquid-fill progress vessel SVG paired with percentage/text readout, `EN / HI / TE` switch, **`A+` Large Text** toggle, 1-line 7-stage journey bar, delayed/emergency explanation banner, **"How we decide order"** fairness explainer modal, and direct `tel:` reception button.
  - Added **"I'm stepping out for 20 min"** and **"I'm back / I'm here"** (`POST /api/v1/tracker/:code/step-out` & `/rejoin`, max 2 deferrals, `45m` inactivity `NO_SHOW` grace expiry, and Marshal recovery in `/attendant`).
  - Upgraded [WaitingDisplayPage.tsx](../../apps/web/src/pages/WaitingDisplayPage.tsx) to a 10-foot lobby TV board (`>=72px` OP tokens, ETA ~p50–p80m badges, EN/HI/TE auto-rotate toggle, QR to `/t`, and calm P1 emergency & running-late banners).
- **What remains:** `/m/:code` Medicine Hub + Pill Finder + audio dosing instructions in Phase 3.

## 4. Clinical Safety

- **What I checked:** Emergency queue pre-emption (`P1`), anti-starvation fairness for waited routine patients, and doctor delay recomputation.
- **What is broken or weak (remaining post-Phase 2):**
  - Risk-stratified counseling Kits A/B/C and duplicate therapy rules remain in Phase 3.
- **What I fixed (Phase 2):**
  - Implemented deterministic `orderQueue` in [queue-policy.ts](../../packages/shared/src/queue-policy.ts): strict `P1` head-of-line priority, `P2..P5` separated bands, `+2/min` wait aging capped at `+90`, capped boosts (`+40` up to `+60` for `<=5y` child, `>=70y` elder, pregnancy, mobility/sensory needs), and `+150` bump-protection lock once `bumpCount >= 3` on non-P1 waiters.
  - Built [eta-engine.ts](../../packages/shared/src/eta-engine.ts) with `5`-min rounded `p50–p80` confidence intervals, `2.5x` open-consult elapsed clamping, Cobham priority inflow adjustment, doctor delay injection, and honest `"low"` confidence defaults when `<10` completed consult samples exist.
- **What remains:** Phase 3 clinical medication safety and printable label verification.

## 5. Investor

- **What I checked:** Honest empirical tracking of wait promises (`EtaSnapshot`) vs Monte-Carlo simulation (`pnpm sim:queue`) and zero inflated accuracy claims below minimum sample size (`n >= 30`).
- **What is broken or weak (remaining post-Phase 2):**
  - Multi-hospital Redis Pub/Sub Socket adapter, replica-set transactions, and `k6` burst load evidence (`docs/scale-report.md`) are Phase 5 deliverables.
- **What I fixed (Phase 2):**
  - Enforced `withinP80Pct: null` / `"Needs more data"` below `30` settled `EtaSnapshot` rows in [insights.ts](../../apps/api/src/services/insights.ts) and surfaced **Settled samples: n / 30** honestly on [InsightsPage.tsx](../../apps/web/src/pages/InsightsPage.tsx) and Insights CSV exports.
  - Added reproducible Monte-Carlo OPM/OPD queue validation (`pnpm sim:queue` achieving **`81%`** wait-promise P80 capture rate across 120 arrivals and realistic disruptions).
- **What remains:** `k6` scale proof & unit-economics case (Phases 5 and 6).

## 6. Judge

- **What I checked:** Live demonstrability of OPD disruption resilience, deterministic notification payloads, and zero-smartphone accessibility via SMS & IVR.
- **What is broken or weak (remaining post-Phase 2):**
  - `/known-limits` transparency route and `docs/judge-qa.md` arrive in Phase 6.
- **What I fixed (Phase 2):**
  - Built 1-click **Chaos Day Demo** (`POST /api/v1/admin/chaos-day`) injecting a live `P1` emergency patient + `15m` Cabin 1 overrun + recomputing every waiting patient's ETA and pushing real-time updates to `/t/:code`, `/display`, and Outbox.
  - Built [AdminOutboxPage.tsx](../../apps/web/src/pages/AdminOutboxPage.tsx) (`/admin/outbox`) featuring filterable outbox delivery status, raw Meta WhatsApp / DLT SMS / IVR TTS vendor payload inspection, dry-run sender (`POST /api/v1/admin/outbox/dry-run`), inbound SMS tester (`TRACK <code>`, `1`, `STOP`), and multi-language missed-call IVR readout generator (`simulateInboundWebhook` / signed `/webhooks/ivr-missed-call` & `/webhooks/messaging-inbound`).
- **What remains:** Dawa Saathi kit printing & `/dev/motion` gallery (Phases 3 and 4).

## 7. Security and Compliance

- **What I checked:** Public Turn Tracker zero-PII containment, Crockford token entropy, cross-tenant scheduler bug (`D14`), rate limits (`D16`), IST quiet hours (`21:00–07:00`), `STOP` opt-out enforcement, and `'attendant'` RBAC boundaries.
- **What is broken or weak (remaining post-Phase 2):**
  - Timestamp replay rejection (`<= 5 min`) on external webhooks (`D15`), phone-last-4 unlock on `/m/:code` (Phase 3), and AES-256-GCM blind-indexed field encryption (Phase 5) remain scheduled next.
- **What I fixed (Phase 2):**
  - Fixed `D14` in [followup-scheduler.ts](../../apps/api/src/services/followup-scheduler.ts): per-hospital queries without global cross-tenant `.limit(100)`, strict clinic-timezone `21:00–07:00` quiet hours guard (overridable only intentionally via `bypassQuietHours`), and PII-free `AuditLog` entries (`initials`, `phoneMask`).
  - Added public `publicTokenLimiter` (`D16`: 30 req/min prod, 120 dev) in [app.ts](../../apps/api/src/app.ts) across `/tracker`, `/care-card`, `/visits/display-queue`, and `/webhooks`.
  - Verified strictly zero PII (`name`, `phone`, `allergies`, `complaint`, `diagnosis`) in `PublicTrackerResponse` and isolated Socket.IO tracker handshakes cleanly to `tracker:${visitId}` in [sockets/index.ts](../../apps/api/src/sockets/index.ts).
  - Enforced `STOP` SMS opt-out revoking `Patient.consents.notifications` & skipping queued outbox items cleanly, and verified `attendant` cannot access `/admin/*` (`403 Forbidden`).
- **What remains:** `D15` replay protection & AES-256-GCM blind-indexed crypto in Phase 5.

## 8. Developer and QA

- **What I checked:** Workspace TypeScript compilation, ESLint compliance, Vite bundle budgets on public mobile routes, simulation repeatability, API test coverage, and WCAG 2.2 AA Axe checks across Light and Dark modes.
- **Fixes verified post-final-edit:**
  - Updated [AuditLog.ts](../../apps/api/src/models/AuditLog.ts) enum to include `'attendant'`, `'NotificationOutbox'`, and `'EtaSnapshot'`.
  - Fixed step-out deferral counter persistence (`deferralsUsed: prevDeferrals + 1`) and end-of-day expiry check (`createdKey !== todayKey`) in [eta-tracker.ts](../../apps/api/src/services/eta-tracker.ts).
  - Fixed TriagePage async submit race condition (`onSuccess` resetting strictly when `curr._id === variables.visitId`) in [TriagePage.tsx](../../apps/web/src/pages/TriagePage.tsx).
  - Added `tabIndex={0}` and `role="region"` accessibility landmarks on scrollable journey & outbox panels resolving `scrollable-region-focusable` in Axe WCAG 2.2 AA sweeps.
- **Automated Gate Results:**
  - `pnpm build`: passed (0 errors; `TrackerPage` = `5.98 kB` gzip)
  - `pnpm lint -- --quiet`: passed (0 errors)
  - `pnpm sim:queue`: passed (`81%` of `116` within P80)
  - `pnpm test`: `@vaidyavani/shared` `7/7` passed; `@vaidyavani/api` `10/10` files / `162/162` tests passed
  - `pnpm exec playwright test`: `11/11` E2E + WCAG 2.2 AA Axe tests passed (`2.8m`)
