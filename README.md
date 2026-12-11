# VaidyaVani

**Speak Once. Care Safely.**  
*Voice-first, deterministic safety-guarded clinical & OPD operations platform for Indian outpatient clinics.*

Scaler × Wispr Flow ("Build for Bharat") | Healthcare Track · Team: **The Illusioners**

---

## Contents

- [Overview](#overview)
- [The Problem](#the-problem)
- [Our Solution](#our-solution)
- [System Pipeline](#system-pipeline)
- [Pipeline Stages](#pipeline-stages)
- [Safety Outcomes and Priorities](#safety-outcomes-and-priorities)
- [Key V2 Capabilities](#key-v2-capabilities)
- [Dashboard & Public Portals](#dashboard--public-portals)
- [External Adapters and Data Sources](#external-adapters-and-data-sources)
- [Technology Stack](#technology-stack)
- [Repository Structure](#repository-structure)
- [Running with Docker](#running-with-docker)
- [Running Locally (Development Mode)](#running-locally-development-mode)
- [Running an OPD Walkthrough](#running-an-opd-walkthrough)
- [Testing & Verification Commands](#testing--verification-commands)
- [What Is Real, What Is Simulated & Known Limits](#what-is-real-what-is-simulated--known-limits)
- [Roadmap](#roadmap)
- [Disclaimers](#disclaimers)
- [Documentation Index](#documentation-index)
- [Team](#team)

---

## Overview

**VaidyaVani** (Sanskrit: *"Doctor's Voice"*) is a full-stack paperless outpatient department (OPD) operating system built for high-volume Indian clinics and multi-branch polyclinics. Spoken clinical notes in **English, Hindi (हिन्दी), Telugu (తెలుగు), or Hinglish/Tenglish** are parsed into structured Zod-validated fields with per-field confidence meters, while all clinical safety decisions, queue ordering, ETA bounds, pharmacy FEFO deductions, and billing tariffs run through **deterministic TypeScript engines** verified before execution.

Voice and AI never make autonomous clinical decisions. Unsafe prescriptions trigger a hard **`422 SAFETY_BLOCK`** until resolved or overridden with an audited justification. Beyond the 6-desk workflow (`Reception -> Triage -> Doctor -> Lab -> Pharmacy -> Billing`), VaidyaVani includes a zero-PII live **Turn Tracker** (`/t/:code`) with P50/P80 time windows and step-out recovery, **Dawa Saathi** Risk-Stratified Medication Kit workflows (`Kit A / B / C`) with pictorial slot-bag dispensing, Counter Teach-Back, a PIN-protected **Medicine & Care Hub** (`/m/:code`), an **Attendant Marshal Board**, multi-branch clinic onboarding (`< 30 min`), and a public **Known Limits** transparency portal (`/known-limits`).

---

## The Problem

Busy Indian clinics and nursing homes struggle to reconcile speed, safety, adherence, and waiting-hall chaos:

| Challenge | Why it is difficult |
| --- | --- |
| **Form fatigue** | Staff spend minutes clicking across disconnected counters for every walk-in visit while patients wait in crowded corridors. |
| **Language & literacy barriers** | Patients and staff speak English, Hindi, Telugu, Hinglish, and Tenglish, whereas discharge slips are English-only and unreadable for low-literacy or elderly patients. |
| **Medication & dose risk** | Allergies, drug-drug interactions, pediatric `mg/kg` bounds, look-alike tablets, and expired stock are easily missed under queue pressure. |
| **Queue anxiety & walkouts** | Waiting rooms lack reliable ETAs, causing crowd buildup around doctor cabins or patients losing their slot when stepping out briefly. |
| **Privacy & fragmented records** | Paper registers duplicate charts, noisy speaker callouts expose sensitive health info, and single-sheet bills skip follow-up waivers. |

---

## Our Solution

1. **Speak once per desk:** Press **`W`** (to arm **Wispr Flow** via `Caps Lock`) or tap the mic (`Space`) to populate intake, vitals, consultations, lab values, or pharmacy confirmations with per-field confidence bars (`ConfidenceMeter` + `LowConfidenceGate`).
2. **Deterministic safety engine:** Checks direct/class allergies, adult daily caps, pediatric age & `mg/kg` bounds, drug interactions, formulary verification (`verified` / `demo_unverified` / `deprecated`), and vital plausibility in pure shared TypeScript rules.
3. **Calm, transparent Turn Tracker (`/t/:code`):** Uses weighted priority (`P1`–`P4`), waiting-time aging (`+2 pts/min`), care-need boosts, and a starvation lock (`<= 3` bumps) to compute rolling P50/P80 arrival windows, step-out deferrals, inbound `"1"` / `"STOP"` SMS commands, and missed-call IVR scripts.
4. **Dawa Saathi Adherence Loop (`/m/:code` + `/pharmacy`):** Classifies each prescription into `Kit A` (Standard), `Kit B` (Slot Bags + WhatsApp), or `Kit C` (Mandatory Counter Teach-Back + IVR Voice + Caregiver escalation), tracks FEFO tablet shape/colour batches, prints visual slot bags, and locks Patient Medicine Hubs behind a 4-digit PIN (5-attempt lockout).
5. **Hospital Controls & Governance:** Includes toggleable per-clinic feature flags (`turnTracker`, `kitWorkflow`, `ivrReminders`, `lobby3d`), Clinic-Edge LAN buffering, CSV formulary import, multi-branch filtering (`branchCode`), SHA-256 hash-chained `AuditLog`, FHIR R4 Bundles, DPDP export/erasure, and honest **Impact Economics / Measured ROI** dashboards (`/insights`, `/pilot-report`).

---

## System Pipeline

```text
VOICE / TEXT INPUT (Wispr Flow [W + Caps Lock] | Browser STT | Server STT)
        |
        v
PRIVACY & PARSE    redactPII ([PHONE], [ABHA], [PATIENT]) -> Indic/EN Rule Engine (or LLM + Zod fallback)
        |
        v
D1 RECEPTION       Returning UHID lookup + Granular DPDP Consent -> REGISTERED (8-char Crockford Turn Code)
        |
        +--> Public Zero-PII Turn Tracker (/t/:code) + Step-Out / Rejoin + P50/P80 ETA Snapshots
        v
D2 TRIAGE          Vitals capture -> Auto P1..P4 priority + Fairness Score Queue -> TRIAGED
        |            (Attendant Marshal /attendant + Waiting Room TV /display)
        v
D3 DOCTOR          Queue claim + Prior History + Templates -> Deterministic Safety Rules
        |
        +-- BLOCK (Allergy / Pediatric mg/kg / Max Dose / Deprecated) --> Hold until fixed or Audited Override
        +-- Lab orders present ------------------------------------------> LAB_PENDING -> D4 LAB -> DOCTOR_REVIEW
        +-- Ready for dispensing ----------------------------------------> PHARMACY
                                                                              |
                                                                              v
D5 PHARMACY        FEFO lot/appearance + Risk Kit A/B/C + Slot-Bag Print + Kit C Teach-Back -> BILLING
                                                                              |
                                                                              v
D6 BILLING         Authoritative tariffs + follow-up waiver + UPI QR / Cash -> COMPLETED
        |
        +--> PIN-Protected Medicine & Care Hub (/m/:code) + Care Card JWT (/care-card)
        +--> Dose Reminder & Caregiver Escalation Loop + Outbox Simulator (/admin/outbox)
        +--> A4 Rx / Thermal Slips / FHIR R4 Bundle / SHA-256 AuditLog
```

---

## Pipeline Stages

### Stage 1 — Reception (`/reception`) & Turn Tracker (`/t/:code`)
- 3-mode `VoiceConsole` extracts name, age, sex, phone, allergies, preferred language, caregiver contacts, accessibility flags, and chief complaint in EN/HI/TE (with PII redaction and offline IndexedDB queuing when connectivity drops).
- Issues persistent UHIDs (`VV-XXXXXX`), 8-char Crockford Base32 Turn Tracker codes, 80mm thermal slips, optional lazy-loaded 2.5D/3D Lobby scene (`lobby3d` feature flag), and zero-PII queue tracking at `/t/:code`.

### Stage 2 — Triage (`/triage`) & Attendant Marshal (`/attendant`)
- Nurse captures vitals (`systolic`, `diastolic`, `pulse`, `weightKg`, `temperatureF`, `spo2`), automatically computing `CRITICAL (P1)` / `URGENT (P2)` / `P3` / `ROUTINE (P4)` priority and flagging implausible dictation typos.
- Clinic attendants manage lost/confused walk-ins on `/attendant`: manual check-in, cabin reassignment, absent/recall/requeue actions, and live doctor running-late shifts.

### Stage 3 — Doctor Workspace (`/doctor`) & Lab Desk (`/lab`)
- Doctors inspect vitals, lab alerts, longitudinal prior visits (`Repeat Rx`), and Order Templates; `runPrescriptionSafetyChecks` enforces direct/class allergies, adult caps, pediatric `minAgeYears` and `maxSingleMgPerKg`, interactions, and formulary status (`verified` / `demo_unverified` / `deprecated`).
- Lab technicians enter ordered results matched against built-in LOINC reference ranges (`CRITICAL`, `HIGH`, `LOW`, `NORMAL`), triggering high-visibility critical value banners for the reviewing doctor.

### Stage 4 — Pharmacy & Dawa Saathi (`/pharmacy`) & Medicine Hub (`/m/:code`)
- Computes pack quantities across `OD`/`BD`/`TDS`/`QID`/`HS`/`SOS`, tracks earliest non-expired batches (**FEFO**) with physical tablet shape & colour tags, and assigns **`Kit A`**, **`Kit B`**, or **`Kit C`** risk tiers.
- Enforces **mandatory Counter Teach-Back** on `Kit C` (unless audited skip or `kitWorkflow: false`), gates Kit printing on pharmacist formulary verification (`verified` or admin override), and unlocks `/m/:code` via a 4-digit patient PIN (`5`-attempt lockout, Pill Finder visual ID, EN/HI/TE audio schedules, and caregiver escalation).

### Stage 5 — Billing (`/billing`) & Patient Care Card (`/care-card`)
- Server-authoritative preview (`/api/v1/clinical/bills/preview/:visitId`) applies hospital tariffs and automatic follow-up consultation waivers, settling via Cash, Card, or UPI QR / signed PSP webhook.
- Expiring JWT Care Card (`/care-card/:token`) delivers EN/HI/TE dosage slots, `.ics` follow-up calendar download, and teach-back confirmation.

### Stage 6 — Administration, Onboarding & Transparency
- **Clinic Onboarding Wizard (`/admin/onboarding`):** 6-step setup (branches, EN/HI/TE + module feature toggles, clinicians & cabins, tariff rules, CSV formulary import, Lobby TV check) targeting `< 30 min` setup.
- **Outbox & Chaos Simulator (`/admin/outbox`):** Inspect SMS/WhatsApp/IVR delivery queue, trigger dry runs, test inbound SMS (`1`, `STOP`, `TRACK <code>`) and IVR missed-call lookups, and trigger controlled **Chaos Day** P1 burst simulations.
- **Insights & Pilot Report (`/insights`, `/pilot-report`):** Stage turnarounds, ETA P80 accuracy (`sampleCount >= 30` guard), Teach-Back & reminder adherence (`>= 10` sample guard), no-show recovery & modelled unit-economics costs, and clinic paper-vs-measured ROI calculator.

---

## Safety Outcomes and Priorities

| Signal / Code | Category | Behavior |
| --- | --- | --- |
| **`BLOCK` (`HTTP 422 SAFETY_BLOCK`)** | Safety Engine | Prescription violates allergy direct/class match, adult single-dose limit, pediatric `minAgeYears`, pediatric `maxSingleMgPerKg`, deprecated formulary, or zero stock. Blocked unless doctor/admin logs a typed override reason (`>= 5` chars). |
| **`422 TEACH_BACK_REQUIRED`** | Pharmacy Gate | `Kit C` high-risk prescriptions require recorded counter teach-back or an audited skip reason (`>= 5` chars) before dispensing when `kitWorkflow` is enabled. |
| **`422 UNVERIFIED_FORMULARY`** | Kit Print Gate | Patient slot-bag printing requires `verified` formulary status across all prescribed items (or an audited Admin override). |
| **`403 FEATURE_DISABLED`** | Feature Flag Guard | Enforces per-hospital toggles (`turnTracker`, `kitWorkflow`, `ivrReminders`, `lobby3d`) across public tracker routes, pharmacy kit endpoints, IVR webhooks, and background dose schedulers. |
| **`409 VERSION_CONFLICT`** | Concurrency Guard | Rejects stale optimistic lock `version` writes and launches `ConflictModal` for safe state reload. |

---

## Key V2 Capabilities

- **Zero-key out of the box:** Boots with deterministic EN/HI/TE rules, browser Web Speech + Wispr Flow dictation, simulated SMS/WhatsApp/IVR/ABHA/UPI adapters, and auto-seeded synthetic clinic data.
- **Zero-PII public surfaces + AES-256-GCM PII encryption:** Encrypts patient phones, ABHA IDs, and caregiver contacts at rest using AES-256-GCM with HMAC-SHA256 blind indexes for lookup while keeping `/t/:code`, `/m/:code` pre-PIN teaser, and `/display` strictly non-PII.
- **Bundled Indic fonts & offline resilience:** `@fontsource/noto-sans-devanagari` and `@fontsource/noto-sans-telugu` serve locally from `'self'`, paired with IndexedDB draft persistence and `vaidyavani-shell-v2` static-only PWA caching (`never` caches `/api/` clinical data).
- **Tamper-evident audit chain:** Append-only Mongoose hooks paired with per-hospital SHA-256 `seq` / `prevHash` / `entryHash` verification (`GET /api/v1/admin/audit/verify`).
- **Accessibility by default:** Verified **`100 / 100`** Lighthouse Accessibility and `0` critical/serious `@axe-core/playwright` WCAG 2.2 AA violations across Light & Dark themes.

---

## Dashboard & Public Portals

Code-split React 18, TypeScript, Tailwind CSS, Three.js (`LobbyScene` lazy-loaded), Matter.js (`PillJarPhysics` lazy-loaded) application (`apps/web` — 24 page modules):

| Page | Route | Purpose |
| --- | --- | --- |
| **Login** | `/login` | Staff login, 1-click role demo auto-fill (`Demo@1234`), Wispr Flow guide, links to `/display` & `/known-limits` |
| **Overview Pipeline** | `/` | Real-time 8-column OPD Kanban board, KPI cards, branch filter, Guided Demo Runner, demo timestamp refresh |
| **Reception** | `/reception` | Multilingual intake, Returning UHID lookup, DPDP consent, lazy `LobbyScene` queue banner, token card & print |
| **Triage** | `/triage` | Voice/form vitals capture, automatic `P1`–`P4` urgency classification, offline queue buffering |
| **Attendant Marshal** | `/attendant` | Floor coordinator queue for walk-in recovery, cabin reassignment, recall, and doctor delay announcements |
| **Doctor Workspace** | `/doctor` | `Waiting` / `My Patients` / `All` queue filters, prior-visit history, Order Templates, Safety Overrides, A4 Rx print |
| **Lab Desk** | `/lab` | Pending test orders, LOINC reference checks, critical result alerts to doctors |
| **Pharmacy Desk** | `/pharmacy` | FEFO batch/expiry & appearance inspection, `Kit A/B/C` pack plan, slot-bag print, `Kit C` teach-back |
| **Billing Desk** | `/billing` | Server tariff preview, follow-up waivers, UPI QR & simulated PSP webhooks, 80mm thermal receipts |
| **Patient Records** | `/patients`, `/patients/:id` | Longitudinal timeline, ABHA linking, FHIR R4 Bundle download, DPDP export & anonymization |
| **Turn Tracker (Public)** | `/t`, `/t/:code` | Zero-PII 8-char queue tracker with P50/P80 window, "Why am I in this order?", and Step-Out / "I'm here" |
| **Medicine Hub (Public)** | `/m`, `/m/:code` | Pre-PIN teaser + 4-digit PIN personal pill schedule, Pill Finder, red-flag warnings, and dose acknowledgement |
| **Patient Care Card** | `/care-card`, `/care-card/:token` | Expiring JWT bilingual discharge view with `.ics` export and Teach-Back check |
| **Waiting Display** | `/display` | Non-PII lobby TV board with tokens, initials, cabin/counter status, EN/HI/TE speech callouts |
| **Known Limits** | `/known-limits` | Public transparency disclosure + live `/api/v1/health` posture badge |
| **QR & Voice Booking (Public)** | `/book`, `/book/:hospitalId`, `/book/status/:code` | Pre-arrival QR self-registration, EN/HI/TE Voice Calling Agent, OTP verification, Specialist Recommender, QR + Code128B Barcode Pass & WhatsApp updates |
| **Judge E2E Architecture** | `/architecture` | Interactive 6-stage OPD workflow diagram & complete categorized application feature list |
| **Component Showcase (Read-Only)** | `/showcase` | Non-mutating, component-weighted paced demo of every core screen |
| **Mobile APK HTML (Single File)** | `apps/mobile/vaidyavani-mobile.html` | Self-contained offline/WebView HTML for Android APK wrapper (defaults to `http://localhost:4000`, uses Bearer JWT) |
| **Operational Insights** | `/insights` | Stage timings, ETA P80 accuracy, Dawa Saathi funnel, Impact Economics, observability & security alerts, CSV export |
| **Pilot Report** | `/pilot-report` | Paper clinic baseline vs measured workflow timings & clinic ROI calculator |
| **Onboarding Wizard** | `/admin/onboarding` | `< 30m` clinic onboarding: branches, languages/features, clinicians, tariffs, CSV formulary import, TV verification |
| **Outbox & Simulator** | `/admin/outbox` | Outbox log, dry-run sender, inbound SMS (`1`/`STOP`/`TRACK`) & IVR missed-call tester, Chaos Day burst |
| **Users, Settings & Audit** | `/admin/users`, `/admin/settings`, `/admin/audit` | RBAC accounts, tariffs/branches/feature flags, formulary governance, follow-up trigger, SHA-256 chain verification |
| **Motion Gallery** | `/motion` | Showcase of animated 2.5D/3D Lobby orbs, Pill Jar physics (`matter-js`), and Book Flip transitions |

---

## External Adapters and Data Sources

Every integration sits behind a typed interface (`apps/api/src/services/adapters.ts`) with safe simulated defaults:

| Capability | Provider / Protocol | Default Mode | Configured Live / Production Modes |
| --- | --- | --- | --- |
| **Dictation & STT** | Wispr Flow Desktop, Web Speech API (`en-IN` / `hi-IN` / `te-IN`), `MediaRecorder` | Zero-key (`wispr` + `browser`) | `SPEECH_PROVIDER=server` (OpenAI Whisper / Gemini / custom HTTP endpoint) |
| **Structured Extraction** | Deterministic EN/HI/TE rule parser or external LLM | Zero-key (`rule`, offline) | `EXTRACTION_PROVIDER=llm` (`LLM_PROVIDER=gemini\|openai`, redacted via `pii-redactor.ts`) |
| **Patient Messaging** | Turn Tracker, Medicine & Care Card PNGs, WhatsApp Cloud / Twilio dispatch & inbound reply webhooks | `MESSAGING_PROVIDER=simulated` | `meta_whatsapp`, `twilio`, `webhook` + PNG media rendering + `/api/v1/webhooks/meta-whatsapp` & `/api/v1/webhooks/twilio/whatsapp` |
| **Voice Telephony (IVR)** | Real inbound/outbound PSTN phone calls with speech/DTMF OP booking & missed-call status | In-browser / API Voice Desk (`simulated`) | Twilio Programmable Voice TwiML (`POST /api/v1/webhooks/twilio/voice`, `/gather`, `/status`) — see [Deployment Guide](docs/deployment.md#option-e-real-phone-calling-twilio-voice--live-whatsapp-cloud-setup) |
| **Health ID (ABHA)** | Ayushman Bharat Health Account linking | `ABHA_PROVIDER=simulated` | `abdm` (`ABDM_BASE_URL`, `ABDM_CLIENT_ID`, `ABDM_CLIENT_SECRET`) |
| **Payments (UPI QR)** | Itemized UPI payment intent & PSP settlement webhook | `PAYMENT_PROVIDER=simulated` | `razorpay`, `webhook` (`PAYMENT_MERCHANT_VPA`, `/api/v1/webhooks/payments`) |

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS 3, Framer Motion 12, Three.js (`LobbyScene`), Matter.js (`PillJarPhysics`), React Router 7, TanStack Query 5, Zustand 5, Socket.IO Client 4, `@fontsource` Indic WOFF2 fonts |
| **Backend** | Node.js 20+, Express 4, TypeScript, Mongoose 8, Socket.IO 4 (optional `@socket.io/redis-adapter`), Pino structured logger, Zod, `jsonwebtoken`, `bcrypt`, `helmet`, `express-rate-limit` |
| **Database & Cache** | MongoDB 7 (single-node optimistic concurrency OR replica-set ACID transactions auto-detected), optional Redis 7 |
| **Shared Contracts** | `@vaidyavani/shared` (Zod schemas, FSM transitions, Queue Priority & ETA engines, Dawa Saathi dose scheduler & risk scorer, Discrete-Event Simulation CLI, LOINC map) |
| **Testing & Audits** | Vitest 3 (`10` shared + `176` API tests across 14 files), Supertest, Playwright (`15` E2E + `@axe-core/playwright` specs), Lighthouse CLI, synthetic burst load runner (`load:burst`) |
| **Infrastructure** | Docker, Docker Compose, multi-stage Alpine single-origin build (`apps/api/Dockerfile`), PWA Web Manifest + Service Worker (`vaidyavani-shell-v2`) |

---

## Repository Structure

```text
vaidyavaniR/
  apps/
    api/
      Dockerfile                  # Multi-stage single-origin build (Node 22 Alpine)
      scripts/load-burst.ts       # 900-call burst throughput & latency benchmark
      src/
        ai/                       # PII redactor, EN/HI/TE rule extraction, LLM fallback, server STT
        config/                   # Env Zod validation, MongoDB connection, Pino logger, OpenAPI spec
        controllers/              # Auth, Patient, Visit, Clinical, Voice, Interop, MedicineHub, Tracker, Admin, Webhooks
        middleware/               # JWT cookies, RBAC authorize, CSRF double-submit, error handler, hospital scope
        models/                   # 17 Mongoose schemas (Hospital, User, Patient, Visit, EtaSnapshot, NotificationOutbox, DoseReminder, AuditLog, etc.)
        routes/                   # /api/v1 Express routers + OpenAPI docs
        rules/                    # Deterministic clinical safety checks (Allergy, Pediatric mg/kg, Interaction, Vitals, Lab, FEFO)
        seed/                     # Demo hospital, 10 accounts (8 roles), 42 formulary drugs, 26 visits across MAIN & EAST branches
        services/                 # Visit FSM + undo, ETA engine tracker, Notification orchestrator, Dose scheduler, Audit hash-chain, Insights
        sockets/                  # Socket.IO server with cookie + displayToken + tracker visit room isolation
        utils/                    # Optional TX helper, branch filter, hospital feature flag resolver
        worker.ts                 # Outbox dispatcher, no-show/idle watchdogs, follow-up & dose reminder workers
      tests/                      # 14 Vitest + Supertest integration & rule test suites (176 tests)
    web/
      public/                     # PWA manifest, SVG icon, Service Worker (vaidyavani-shell-v2)
      src/
        components/               # AppLayout, VoiceConsole, Waveform, FieldRow, QueuePatientItem, ConflictModal, print/, meds/
        features/                 # GuidedDemoRunner
        hooks/                    # Auth, VoiceCapture, VoiceFields, SocketQueue, OfflineSync, Hotkeys, Theme
        lib/                      # API client & actions, SpeechProvider, IndexedDB offline queue, voice commands, .ics generator
        motion/                   # Calm Mode tokens, Three.js LobbyScene, Matter.js PillJarPhysics, BookFlip
        pages/                    # 24 page components across desks, public portals, WaitingDisplay, KnownLimits & Admin
  packages/
    shared/                       # Shared Zod schemas, constants, queue priority & ETA engine, dose-scheduler, clinic sim (10 unit tests)
  e2e/                            # Playwright + @axe-core/playwright end-to-end & WCAG 2.2 AA suite (15 tests)
  docs/                           # Architecture, Scale Report, Safety Case, Business Case, Regulatory Notes, Judge Q&A, Phase Reviews 0-7
  docker-compose.yml              # Zero-key mongo:7 + single-origin app startup on port 4000
  .env.example                    # Environment configuration reference
```

---

## Running with Docker

The entire stack boots with a single command — **no local Node.js, pnpm, MongoDB, `.env`, or external API keys required**.

### Prerequisites
- Docker Engine 24+ and Docker Compose v2 (`docker compose`)
- Free ports `4000` (Web + API) and `27017` (MongoDB)

```bash
git clone <YOUR_PUBLIC_REPO_URL>
cd vaidyavaniR
docker compose up --build
```

| Service | Port | Role |
| --- | --- | --- |
| `mongo` | `27017` | Persistent MongoDB 7 with `mongosh` healthcheck |
| `app` | `4000` | Production Express API serving built React UI (`apps/web/dist`), Socket.IO, OpenAPI docs, and auto-seeded demo data (`AUTO_SEED_DEMO=true`) |

Verify with `curl http://localhost:4000/api/v1/health`.

---

## Running Locally (Development Mode)

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Optional env setup (env.ts supplies development defaults automatically)
cp .env.example .env

# 3. Ensure MongoDB is running on 27017 (or run: docker compose up -d mongo)
# 4. Build shared package & seed 1 hospital, 10 accounts, 42 drugs, 26 visits
pnpm --filter @vaidyavani/shared build
pnpm seed

# 5. Start API (:4000) and Vite Web dev server (:5173)
pnpm dev
```

*(Windows pnpm note: if build scripts prompt for approval, run `pnpm approve-builds` for `bcrypt` and `esbuild`.)*

---

## Running an OPD Walkthrough

Run an end-to-end journey using **Overview -> Guided Demo Runner** (Admin) or manually across desks using **`Demo@1234`**:

| Step | Login / URL | Action |
| --- | --- | --- |
| **1. Reception & Tracker** | `reception@demo.vaidyavani` | Dictate/enter intake -> issue 8-char **Turn Tracker** code -> open `/t/:code` -> test `"Step out 10m"` & `"I'm here"`. |
| **2. Triage & Display** | `nurse@demo.vaidyavani` | Dictate `"BP 158 over 96, pulse 108, temp 101.6, SpO2 92, weight 72 kg"` -> verify `P1/P2` priority -> view `/display?token=VV-DEMO-DISPLAY`. |
| **3. Doctor** | `doctor@demo.vaidyavani` | Try Amoxicillin on penicillin-allergic patient -> verify **`422 SAFETY_BLOCK`** -> prescribe safe regimen + Approve. |
| **4. Pharmacy & Medicine Hub** | `pharmacy@demo.vaidyavani` | Inspect FEFO shape/colour lots -> review `Kit A/B/C` slot bags -> complete Counter Teach-Back -> Dispense -> open `/m/:code` with 4-digit PIN. |
| **5. Billing & Care Card** | `billing@demo.vaidyavani` | Review server tariffs + waiver + simulated UPI QR -> settle -> inspect Care Card (`/care-card`) audio & `.ics`. |
| **6. Admin Ops & Onboarding** | `admin@demo.vaidyavani` | Inspect `/insights`, `/pilot-report`, `/admin/outbox` (Chaos Day & SMS/IVR simulator), `/admin/onboarding` (`CSV` import), and `/admin/audit`. |

---

## Testing & Verification Commands

```bash
# 1. Full TypeScript & Vite production build across all 3 packages
pnpm build

# 2. Lint workspace source
pnpm lint -- --quiet

# 3. Shared + API unit and integration tests (10 shared + 176 API across 14 suites)
pnpm test

# 4. Discrete-event outpatient queue simulation (p95 wait/ETA benchmark)
pnpm sim:queue

# 5. API burst load benchmark (900 calls across 60 concurrent clients)
pnpm --filter @vaidyavani/api load:burst

# 6. Playwright E2E + Light/Dark Axe WCAG 2.2 AA suite (15 tests, with dev servers & Mongo running)
pnpm exec playwright test --reporter=list
```

---

## What Is Real, What Is Simulated & Known Limits

### What Is Real
- **Deterministic safety & workflow engine:** Allergy cross-checks, adult daily limits, pediatric `minAgeYears`/`maxSingleMgPerKg`, FEFO atomic stock decrement, optimistic concurrency (`version`), SHA-256 tamper-evident `AuditLog`, FHIR R4 JSON Bundles, AES-256-GCM encrypted PII storage + HMAC-SHA256 blind indexes, and RBAC/CSRF middleware.
- **Live queue ETA & adherence loops:** Priority+aging queue scoring, rolling P50/P80 estimation backed by `EtaSnapshot` actuals, idempotent `NotificationOutbox`, `Kit A/B/C` stratification, 4-digit PIN-gated Medicine Hub (`/m/:code`), offline IndexedDB queueing, and Light/Dark WCAG 2.2 AA accessible UI (`100 / 100` Lighthouse Accessibility on `/t/:code`, `/m/:code`, `/display`, `/known-limits`, and `/reception`).
- **Route code-splitting & budgets:** `TrackerPage` route chunk is `6.00 kB` gzip (`18.06 kB` min) and lazy-loaded Three.js `LobbyScene` is `133.38 kB` gzip (`530.74 kB` min).

### What Is Simulated
- **Messaging, IVR, ABHA & Payment gateways:** Default out-of-the-box adapters (`MESSAGING_PROVIDER=simulated`, `ABHA_PROVIDER=simulated`, `PAYMENT_PROVIDER=simulated`) model delivery webhooks, WhatsApp journey threads & Visual Medicine Cards (`NotificationOutbox`), UPI settlement, and EN/HI/TE Voice Calling Agent slots locally with zero paid API keys. Live Meta Cloud WhatsApp v21.0 header-image payloads are generated alongside simulated delivery threads.
- **Local Ollama Clinical Advisor & Zero-Key Fallback:** When Ollama is reachable (`LLM_PROVIDER=ollama`, `OLLAMA_BASE_URL`), `/clinical/ai-suggest` and `/clinical/ai-suggest/stream` discover local models and stream differential diagnoses, lab suggestions, allergy-filtered in-stock Rx drafts, and advice; whenever Ollama is offline cold or times out (`4.5s`), deterministic clinical rules answer instantly with zero failures. Mandatory deterministic `422 SAFETY_BLOCK` still governs final prescription approval.
- **Demo data:** All 10 seeded users, 42 drugs (flagged `demo_unverified` until Pharmacist/Admin sign-off), and 26 visits are 100% synthetic.
- **Modelled unit-economics:** Messaging cost rate-cards on `/insights` (`~₹0.15` WhatsApp / `~₹0.18` SMS / `~₹0.60` IVR) and clinic ROI estimates on `/pilot-report` are explicit modelling aids, not billed telecom invoices or clinical trial outcomes.

### Known Limits (see `/known-limits` live in app)
- **Zero regulatory certification:** NOT CDSCO SaMD cleared, NOT ABDM M1–M3 production certified, and NOT formally DPDP audit certified (`docs/regulatory-notes.md`, `docs/safety-case.md`).
- **Standalone MongoDB in single-node Compose:** Uses `optimistic_fallback` atomic guards + compensation instead of replica-set multi-document ACID transactions.
- **PII key management & demo flags:** Deployments handling real patients must set `ALLOW_DEMO_SECRETS=false`, `AUTO_SEED_DEMO=false`, and supply 32-byte KMS-managed `PII_ENCRYPTION_KEY` / `PII_HMAC_KEY`.
- **Docker host check note:** `docker compose config --quiet` validates cleanly (`0` warnings), and `NODE_ENV=production node apps/api/dist/server.js` single-origin execution is tested directly with strict CSP headers (`0` CSP violations); local `docker compose up --build` requires a running Docker Engine daemon (`dockerDesktopLinuxEngine` was not started on the Windows verification host).

---

## Roadmap

1. **Automated ABDM NRCES FHIR validation & Sandbox M1–M3 harness** against official HAPI/NRCES StructureDefinitions.
2. **Turnkey live gateway adapters** (Meta WhatsApp Cloud API, DLT-registered SMS templates, telephony IVR callbacks, and Razorpay signature verification).
3. **Production KMS envelope encryption & multi-clinic tenant isolation** with Redis-backed multi-worker scheduling.

---

## Disclaimers

- **Clinical decision support only:** VaidyaVani assists outpatient documentation and workflow coordination; licensed clinicians remain responsible for every clinical order, vital override, dispense, and care instruction.
- **No false compliance claims:** Privacy, security, and FHIR designs follow published engineering principles without claiming formal government or standards-body accreditation.

---

## Documentation Index

- [Architecture Overview](docs/architecture.md)
- [End-to-End Flow & Complete Feature Catalog (V2.1)](docs/features-and-e2e-flow.md)
- [Multi-Instance Horizontal Scaling Compose](docker-compose.scale.yml)
- [Scale & Latency Report](docs/scale-report.md)
- [Clinical Safety Case](docs/safety-case.md)
- [Business Case & Impact Economics](docs/business-case.md)
- [Regulatory & Compliance Notes](docs/regulatory-notes.md)
- [Privacy, Security & DPDP Notes](docs/privacy-and-compliance.md)
- [Voice & AI Pipeline](docs/ai-pipeline.md)
- [FHIR R4 Mapping](docs/fhir-mapping.md)
- [Deployment Guide](docs/deployment.md)
- [Technical Judge Q&A (42 Q&As)](docs/judge-qa.md)
- [V2 Audit & Phase Reviews (0–7)](docs/reviews/phase-7.md)

---

## Team

**Scaler × Wispr Flow ("Build for Bharat") · Team: The Illusioners**

| Member | Role |
| --- | --- |
| **Mannepalli Bala Praharsha** | Team Lead |
| **Rakesh Sankar Pydi** | Member |

---

**VaidyaVani** | **Speak Once. Care Safely.**
