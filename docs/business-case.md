# VaidyaVani Business Case, Pricing & Unit Economics

**Prepared For:** Hospital Owners & Seed Investors  
**Scope:** Indian single-specialty OPD clinics, polyclinics (2–6 cabins), and multi-branch nursing homes (`20–300+` outpatient visits/day).

> [!IMPORTANT]
> **Metrics Honesty Rule:** External India market sizing figures and carrier rate cards below are explicitly labelled as external estimates. Operational metrics reported elsewhere in the app (`/insights`, `/pilot-report`) strictly reflect measured database logs (`"Needs more data"` below statistical sample gates) and are never pre-filled with assumed ROI.

---

## 1. The Operational Problem in Indian Outpatient Departments

1. **Multi-Counter Friction:** Walk-in OPD visits cross 5–6 physical steps (Reception -> Triage -> Doctor -> Lab -> Pharmacy -> Billing). Paper registers force duplicate name/phone writing and bury clinical safety checks (allergies, pediatric `mg/kg`, expired lots).
2. **Wait Anxiety & Lobby Crowding (Problem 1 — Turn Tracker):** Patients receive raw OP numbers (`042`) with zero ETA window, preventing them from stepping out for water, restroom, or pharmacy errands without risking silent cancellation.
3. **Low-Literacy Discharge Non-Adherence (Problem 2 — Dawa Saathi):** Elderly and non-literate patients rely on printed tick-box envelopes. Once blister strips leave the envelope—or batch pill colours change across generic procurement—patients guess or skip doses.

---

## 2. Defensible Product Moat

1. **Multilingual Voice Telemetry Without Desk Friction:** Captures EN, हिन्दी (`hi-IN`), తెలుగు (`te-IN`), Hinglish/Tenglish, and Indic numerals (`०–९`, `౦–౯`) via **Wispr Flow (`W`)**, browser STT, or server STT, logging per-language latency, correction rates, and taps saved ([ai-pipeline.md](./ai-pipeline.md)).
2. **Deterministic Safety Engine + Formulary Governance:** Separates AI draft extraction from pure TypeScript clinical safety rules ([rules/index.ts](../apps/api/src/rules/index.ts)) with pharmacist `verified`/`deprecated` sign-off and audit hash chains.
3. **Closed-Loop Queue + Physical-Digital Pharmacy Kit:** Combines `etaEngine` (`p50–p80` confidence intervals + self-measuring `EtaSnapshot` accuracy) with colour+icon+language slot bags, batch pill-appearance tiles, scoped Pill Finder (`/m/<code>`), and IVR missed-call voice recovery.
4. **Clinic-Edge LAN Resilience & Blind-Indexed Privacy:** Operates over clinic Wi-Fi even during internet dropouts (`CLINIC_EDGE_MODE=true`) while protecting patient names/phones with `AES-256-GCM` + `HMAC-SHA256` blind indexes ([pii-crypto.ts](../apps/api/src/services/pii-crypto.ts)) and HL7 FHIR R4 export.

---

## 3. Pricing Tiers & Commercial Positioning (Proposed Estimates)

*Pricing tiers below are illustrative commercial packaging anchored to Indian OPD clinic willingness-to-pay (`INR`, subject to pilot pricing validation):*

| Tier | Target Segment | Monthly SaaS (Est.) | Included Capabilities |
|---|---|---|---|
| **Starter Clinic** | Solo practitioner (`1` cabin, up to `60` OPD visits/day) | **₹4,999 / month** | 6-desk voice-first OPD workflow, deterministic safety checks, Lobby TV `/display`, A4/80mm thermal print, Turn Tracker `/t/<code>` (usage-billed notifications) |
| **Growth Polyclinic** | Multi-doctor clinic (`2–6` cabins, `1` campus, `60–200` visits/day) | **₹12,999 / month** | Everything in Starter + per-doctor queues, Attendant Marshal view, Dawa Saathi Kit A/B/C pack plan, batch pill-appearance tracking, Impact & Pilot ROI dashboards, CSV formulary import |
| **Multi-Branch + Clinic-Edge** | Polyclinic chains & Tier-2/3 hospitals (`>= 2` branches or LAN appliance) | **₹24,999 / month** | Everything in Growth + multi-branch switcher (`branchCode`), Clinic-Edge LAN failover box mode, dedicated Redis Socket scaling + worker cluster, custom DLT/Meta/PSP webhook onboarding, Prometheus `/admin/metrics` |

---

## 4. Per-Visit Messaging Unit-Cost Model (Estimates)

To ensure hospital owners see transparent variable costs before turning on live SMS/WhatsApp/IVR gateways, `InsightsPage` and `PilotReportPage` compute variable notification cost using cited public Indian rate-card estimates ([insights.ts](../apps/api/src/services/insights.ts)):

| Channel | Assumed Public Rate Card Estimate (India) | Typical Usage Pattern |
|---|---|---|
| **WhatsApp Utility / Turn Alert** | **~₹0.15 / message** *(estimate aligned to Meta India utility conversation tier)* | Registration ETA + Post-consult Care Card link (`2 msgs` for smartphone users) |
| **DLT Transactional SMS** | **~₹0.18 / message** *(estimate aligned to Indian DLT domestic transactional SMS tier)* | Fallback for non-WhatsApp phones + caregiver missed-dose escalation |
| **Automated IVR Voice Call** | **~₹0.60 / 30s pulse** *(estimate aligned to Indian cloud telephony outbound/inbound TTS tier)* | Kit C high-risk non-smartphone dose reminders & missed-call recovery |

**Illustrative Variable Cost per Patient Visit (Estimate):**
- Standard smartphone OPD patient (`2` WhatsApp turns): **~₹0.30 / visit**
- Feature-phone / Kit C high-risk patient (`2` SMS + `2` IVR calls/course): **~₹1.56 / visit**
- At `100` OPD visits/day (`2,600` visits/month) on Growth Polyclinic (`₹12,999`), total SaaS + estimated messaging overhead (`~₹1,300–₹2,000`) represents roughly **₹5.50–₹5.80 per outpatient visit** (< `2%` of a standard `₹300` consultation fee).

---

## 5. Proven Technical Proof vs. Pilot Hypotheses

| Claim Category | What Is Proven Today in Repository | What Remains a Pilot Hypothesis (Needs Live Hospital Data) |
|---|---|---|
| **Scale & Throughput** | Verified **240.87 ms API `p95`**, **226.88 ms Tracker `p95`**, **0.57 ms Socket `p95`**, **0% errors** across `20` concurrent hospitals / `300` burst visits ([scale-report.md](./scale-report.md)) | Sustained 90-day WAN jitter & carrier webhook throughput in Tier-3 clinics |
| **ETA Calibration (`etaEngine`)** | **81% Wait-Promise Accuracy** (`94 / 116` visits within `p80`) in seeded Monte-Carlo simulation (`pnpm sim:queue`, [sim-queue.ts](../apps/api/src/scripts/sim-queue.ts)) | Real-world `Within-P80 %` across live specialty mixes (`n >= 30` guard enforced before displaying %) |
| **Security & Isolation** | `170/170` API tests + `14/14` Playwright E2E + Light/Dark WCAG 2.2 AA (`@axe-core/playwright`), AES-256-GCM + HMAC blind-index tests ([phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts)) | Third-party VAPT & clinic workstation physical security audit |
| **Medication Adherence & Desk Time Savings** | Functional end-to-end Kit A/B/C workflow, teach-back verification, and stopwatch Pilot ROI calculator ([PilotReportPage.tsx](../apps/web/src/pages/PilotReportPage.tsx)) | Whether Kit A/B/C + teach-back measurably reduces medication errors and increases adherence over paper envelopes in a prospective clinical study |

---

## 6. Go-to-Market Strategy & Key Risks

- **Phase 1 Wedge (Polyclinics in Hyderabad / Telugu & Hindi Corridors):** Sell the **Turn Tracker + Voice Consultation** bundle first (`₹4,999–₹12,999`), leveraging bundled EN/HI/TE voice extraction and `< 30 min` Onboarding Wizard (`/admin/onboarding`) so staff can go live in one afternoon without EHR migration shock.
- **Expansion Lever:** Pharmacy Kit A/B/C + Inventory FEFO locks into recurring daily counter use and expands multi-branch rollouts.
- **Primary Adoption Risks & Mitigations:**
  1. *Doctor dictation resistance in noisy clinics:* Wispr Flow one-key (`W`) intake + quick Order Templates + minimal click "Call Next / Approve" workflow.
  2. *Carrier DLT registration delays:* Ship zero-key `simulated` preview + Turn Tracker `/t/<code>` QR printed slip on Day 1 while DLT sender/template approvals complete.
  3. *Pharmacy formulary unverified liability:* Mandatory pharmacist verification badge and CSV onboarding import staging every entry as `demo_unverified` until signed.
