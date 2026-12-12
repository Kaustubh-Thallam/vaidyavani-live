# VaidyaVani

**Speak Once. Care Safely.**  
*Voice-first, deterministic safety-guarded outpatient department (OPD) operations & medication adherence platform for Indian clinics.*

---

## Live Deployments

| Surface | URL |
|---|---|
| **Frontend Web App (Vercel)** | https://vaidyavani-live.vercel.app |
| **Backend API & Socket Server (Render)** | https://vaidyavani-live.onrender.com |
| **Public QR & Voice Booking** | https://vaidyavani-live.vercel.app/book |
| **End-to-End Live Simulator** | https://vaidyavani-live.vercel.app/simulation |
| **Visual Showcase (Read-Only)** | https://vaidyavani-live.vercel.app/showcase |
| **Judge E2E Architecture View** | https://vaidyavani-live.vercel.app/architecture |
| **Single-File Android APK Mobile HTML** | https://vaidyavani-live.onrender.com/mobile |
| **OpenAPI 3.0 Spec & Docs** | https://vaidyavani-live.onrender.com/api/docs |

---

## Contents

- [Overview](#overview)
- [The Problem](#the-problem)
- [Proposed Solution](#proposed-solution)
- [End-to-End Architecture](#end-to-end-architecture)
- [Core Features](#core-features)
- [Tools & Technologies Used](#tools--technologies-used)
- [Repository Structure](#repository-structure)
- [Quick Start (Docker & Local Development)](#quick-start-docker--local-development)
- [Testing & Verification](#testing--verification)
- [What Is Real, What Is Simulated & Known Limits](#what-is-real-what-is-simulated--known-limits)
- [Documentation Index](#documentation-index)

---

## Overview

**VaidyaVani** (Sanskrit: *"Doctor's Voice"*) is a full-stack paperless outpatient department (OPD) platform engineered for high-volume Indian clinics and multi-branch polyclinics.

Instead of manually typing repetitive forms across six hospital counters or leaving families uncertain outside consultation cabins, VaidyaVani accepts natural clinical speech in **English, Hindi (हिन्दी), Telugu (తెలుగు), Hinglish, and Tenglish**, extracts validated structured fields with confidence scoring, enforces **pure deterministic TypeScript safety rules**, tracks waiting queue ETAs transparently, sends timestamped WhatsApp journey updates & pictorial medicine cards, and arms pharmacists with colour-coded slot bags so elderly and low-literacy patients do not mix up medications.

---

## The Problem

Busy Indian clinics and nursing homes face five tightly coupled failures across every outpatient visit:

| Problem Area | Real-World Impact |
|---|---|
| **Pre-visit & Desk Bottlenecks** | Walk-in patients stand in long registration queues while receptionists, triage nurses, doctors, lab staff, pharmacists, and billing clerks manually re-type overlapping demographics and orders across disconnected forms. |
| **Queue Opacity & Walkouts** | Lobby tokens show no trustworthy wait windows; patients afraid of missing their turn crowd outside cabin doors, miss emergency pre-emptions, or lose their spot if they step out briefly. |
| **Clinical & Pediatric Safety Risks** | Penicillin/drug-class allergies, adult daily caps, weight-based pediatric dosing (`mg/kg`), drug-drug interactions, expired lots, and unverified formulary shortcuts slip through under heavy OPD volume. |
| **Illiteracy, Aging & Wrong Medicine Envelopes** | Traditional pharmacies hand over strips inside paper envelopes marked only with English checkboxes. Elderly or non-literate patients confuse morning/night doses, drop strips into the wrong envelope, or lose instructions completely. |
| **Language & Infrastructure Fragmentation** | Staff and patients communicate in English, Hindi, Telugu, and regional code-mixed speech, often in Tier-2/3 clinics with unstable internet, shared family mobile phones, or low-end Android devices. |

---

## Proposed Solution

VaidyaVani connects **pre-arrival automated booking**, **voice-first clinical desks**, **deterministic safety guards**, and **closed-loop WhatsApp & visual pharmacy adherence**:

1. **Automated Pre-Arrival Booking (`/book`, `/mobile`, PSTN Voice):** Patients pre-register via Entrance QR or speak to a multilingual EN/HI/TE Voice Calling Agent (in-browser/WebView or Twilio Free India Phone Callback). A deterministic **Specialist Recommender** matches symptoms and pediatric age to the lowest-wait `AVAILABLE` doctor and issues a 4-digit OTP + QR/Code128B pass sent over WhatsApp.
2. **1-Scan Express Reception (`/reception`) & Speak-Once Voice Intake:** Staff scan the booking QR/barcode (`Approve / Modify / Reject` with `409 ALREADY_PROCESSED` double-scan lock) or dictate once via **Wispr Flow (`W` + `Caps Lock`)**, Web Speech API, or Server STT with PII redaction (`[PHONE]`, `[ABHA]`, `[PATIENT]`) and confidence gating.
3. **Fair Priority Queue & Zero-PII Turn Tracker (`/triage`, `/attendant`, `/display`, `/t/:code`):** Weighted `P1–P5` scoring combines wait aging (`+2 pts/min`), vulnerable boosts, and `<= 3` bump-protection to publish honest `P50–P80` arrival windows on non-PII Lobby TVs and patient phones (`/t/:code` with self-service Step-Out / Rejoin).
4. **Doctor AI Advisor, Cabin Controls & `422 SAFETY_BLOCK` (`/doctor`, `/lab`):** Doctors control `Available / Break / Stop Consult` states in real time, broadcast updates to nurses and patients' WhatsApp queues, optionally stream diagnostic/Rx suggestions from local Ollama or built-in deterministic rules, and rely on a hard `422 SAFETY_BLOCK` check before any prescription can be approved.
5. **Dawa Saathi Visual Pharmacy & WhatsApp Medicine Cards (`/pharmacy`, `/m/:code`):** Computes `Kit A / B / C` risk tiers, tracks batch tablet appearance (`shape` + `colour`) and FEFO expiry, enforces a **1-tap Strip-to-Bag Mismatch Guard** with audio/visual alerts, mandates Counter Teach-Back for `Kit C`, prints offline EN/HI/TE 80mm thermal slot-bag labels, dispatches **Pictorial PNG Medicine Cards** on WhatsApp, and unlocks PIN-gated audio + **Pill Finder** guides on `/m/:code`.

---

## End-to-End Architecture

![VaidyaVani End-to-End Outpatient & Adherence Architecture](docs/images/vaidyavani-e2e-architecture.jpg)

Every outpatient visit flows cleanly through an auditable state machine backed by idempotent notifications:

```text
PRE-ARRIVAL (/book, /mobile, Voice Call)  --> PENDING_CHECKIN --(OTP)--> BOOKED
     | (1-Scan USB / Camera / Walk-in)
     v
D1 RECEPTION (/reception)                 --> REGISTERED (+ 8-char /t/:code)
     v
D2 TRIAGE (/triage)                       --> TRIAGED    (P1-P5 Fairness Score & ETA)
     v
D3 DOCTOR (/doctor)                       --> WITH_DOCTOR (AI Suggest + 422 Safety Check)
     |-- (Labs Ordered) --------------------> LAB_PENDING -> D4 LAB -> DOCTOR_REVIEW
     v (Direct Rx or Post-Lab Approval)
D5 PHARMACY (/pharmacy)                   --> PHARMACY   (FEFO + Strip Guard + Kit A/B/C + PNG Card)
     v
D6 BILLING (/billing)                     --> BILLING    (Tariff + Follow-up Waiver + UPI QR) -> COMPLETED
```

Every transition updates MongoDB (replica-set transaction or optimistic `version` lock), broadcasts sanitized room events over Socket.IO (`/display`, `/t/:code`), appends to the **SHA-256 hash-chained `AuditLog`**, and enqueues timestamped updates into `NotificationOutbox`.

---

## Core Features

See **[FEATURES.md](FEATURES.md)** for the complete, detailed feature-by-feature specification covering every screen, clinical engine, and endpoint. Highlights include:

- **QR Express Booking & EN/HI/TE Voice Calling Agent** (Browser mic, APK keyboard fallback, Twilio Free Callback, QR + Code128B barcode pass).
- **Doctor Selection & Automated Specialist Routing** (Age + complaint specialist match, explicit doctor picker, `409 DOCTOR_STOPPED` protection).
- **Doctor Cabin Controls & Triage Broadcasts** (`Available / Break / Stop`, blocking `Call Next` with `409`, 1-tap Triage + Patient WhatsApp broadcasts, batch queue reassignment, 25m idle watchdog).
- **Deterministic Clinical Safety & LOINC Lab Flags** (Allergies, adult/pediatric `mg/kg` bounds, drug interactions, deprecated formulary blocks, audited overrides, critical lab alerts).
- **Local Ollama Clinical Advisor + Rule Fallback** (SSE streaming diagnoses, lab orders & in-stock safe Rx suggestions with 4.5s timeout fallback).
- **Dawa Saathi Pharmacy & Elderly/Low-Literacy Assistance** (Batch shape/colour tracking, FEFO, 1-tap Strip-to-Bag mismatch guard, `Kit A/B/C`, mandatory Counter Teach-Back, bundled Noto HI/TE 80mm stickers, Scoped Pill Finder).
- **End-to-End WhatsApp Threads & PIN-Locked Medicine Hub** (`/m/:code` with 4-digit PIN, PNG/SVG pictorial Medicine Cards, EN/HI/TE audio guides, IST quiet-hour reminders, caregiver escalation).
- **Controllable Live E2E Simulator (`/simulation`) & Read-Only Showcase (`/showcase`)** (Play/Pause/Step/Prev/Repeat/Loop, `0.5x–4x` pace slider, automatic DB reset on clean).
- **Multi-Tenant Security & Interoperability** (`AES-256-GCM` PII + `HMAC-SHA256` blind indexes, SHA-256 AuditLog chain verification, FHIR R4 export, DPDP export/erasure, Clinic-Edge LAN buffering).

---

## Tools & Technologies Used

| Category | Tools, Libraries & Services |
|---|---|
| **Frontend & UI** | React 18, TypeScript, Vite 6, Tailwind CSS 3, React Router 7, TanStack Query 5, Zustand 5, Framer Motion 12, Lucide Icons, `@fontsource` Noto Sans Devanagari & Telugu WOFF2 fonts |
| **3D, Physics & Graphics** | Three.js (`LobbyScene` with 2.5D fallback), Matter.js (`PillJarPhysics` 404 canvas), custom SVG/Code128B barcode & QR generators, WebGL Silk/Pour/BookFlip/GlassShatter motion kit |
| **Backend & Real-Time** | Node.js 20+, Express 4, TypeScript, Socket.IO 4 (with optional `@socket.io/redis-adapter`), Pino structured telemetry logger, `cookie-parser`, `compression`/zlib |
| **Database & Cache** | MongoDB 7 (Mongoose 8 with auto replica-set transactions / optimistic locking fallback), Redis 7 (optional cache & adapter) |
| **AI, Voice & Speech** | Wispr Flow desktop dictation (`W` / `Caps Lock`), Browser Web Speech API (`SpeechRecognition` & `SpeechSynthesis`), `MediaRecorder`, PII Redactor, Local Ollama HTTP client (`/api/tags`, `/api/chat` SSE), Gemini / OpenAI compatible HTTP extraction & STT adapters |
| **Telephony & Messaging** | Twilio Programmable Voice (TwiML webhooks & PSTN callbacks), Twilio Messaging, Meta WhatsApp Cloud API v21.0, `@resvg/resvg-js` raster PNG generator for WhatsApp visual cards, idempotent `NotificationOutbox` worker |
| **Security & Validation** | Zod shared schemas (`@vaidyavani/shared`), `jsonwebtoken` (httpOnly cookies + Bearer APK auth), `bcrypt`, `helmet`, `express-rate-limit`, double-submit CSRF tokens, Node `crypto` (`AES-256-GCM`, `HMAC-SHA256`, SHA-256 hash chain) |
| **Testing & Quality** | Vitest 3, Supertest, Playwright + `@axe-core/playwright` (WCAG 2.2 AA Light/Dark), ESLint 8, Prettier 3, custom discrete-event Monte-Carlo queue simulator (`sim:queue`) & burst load script (`load:burst`) |
| **DevOps, Hosting & Mobile** | pnpm Workspaces monorepo, Docker & Multi-Stage Alpine `Dockerfile`, Docker Compose (`mongo`, `app`, `docker-compose.scale.yml`), Vercel (Frontend SPA + static `.webp` edge cache), Render (Backend Node API + MongoDB Atlas), Service Worker PWA (`vaidyavani-shell-v2`), Standalone Mobile HTML (`/mobile`) |

---

## Repository Structure

```text
vaidyavaniR/
  apps/
    api/
      Dockerfile                  # Multi-stage single-origin production image (Node 22 Alpine)
      scripts/load-burst.ts       # Concurrent API burst benchmark
      src/
        ai/                       # PII redactor, EN/HI/TE extraction, Ollama/LLM client, server STT
        config/                   # Zod env validation, MongoDB, Pino logger, OpenAPI spec
        controllers/              # Auth, Booking, Patient, Visit, Clinical, Voice, CareCard, MedicineHub, Tracker, Simulation, Admin, Webhooks, Interop
        middleware/               # Cookies/Bearer auth, RBAC authorize, CSRF guard, rate limiting, error handler
        models/                   # Mongoose models (Hospital, User, Patient, Visit, Appointment, EtaSnapshot, NotificationOutbox, DoseReminder, AuditLog, Drug, Consultation, etc.)
        rules/                    # Deterministic safety checks (Allergy, Pediatric mg/kg, Interaction, Vitals, Lab LOINC, FEFO)
        seed/                     # Demo clinic, 11 role accounts, 42 drugs, 26 EN/HI/TE visits across MAIN & EAST
        services/                 # Visit FSM + undo, Queue ETA tracker, Notification orchestrator, PNG renderer, Dose scheduler, Audit hash chain
        sockets/                  # Socket.IO server with tenant-isolated channels
        worker.ts                 # Background Outbox dispatcher, no-show & idle-consult watchdogs
      tests/                      # 16 Vitest + Supertest suites (190 tests)
    web/
      public/                     # PWA manifest, SW, bundled Noto Devanagari/Telugu WOFF2, /landing/*.webp assets
      src/
        components/               # AppLayout, VoiceConsole, VoiceCallAgentModal, WhatsAppThreadModal, ReceptionStage, ConflictModal, print/, meds/
        landing/                  # LandingPage interactive components & copy
        lib/                      # API client & typed actions, IndexedDB offline queue, SpeechProvider, .ics generator
        motion/                   # Silk, PourText, BookFlip, GlassShatter, Three.js LobbyScene, Matter.js PillJarPhysics
        pages/                    # 30 route modules across Landing, Desks, Public Portals, Simulator, Showcase, Architecture, Admin & Errors
    mobile/
      vaidyavani-mobile.html      # Self-contained single-file Android APK WebView HTML + embedded logo
  packages/
    shared/                       # Shared Zod schemas, state FSM, specialist recommender, queue policy, ETA engine, dose scheduler, simulator (14 tests)
  e2e/                            # Playwright + @axe-core/playwright specs across 24 tests in 3 suites
  docs/                           # Architecture PNG, feature catalog, safety case, business case, judge Q&A, scale & compliance docs
  docker-compose.yml              # Zero-key MongoDB 7 + single-origin Node startup on :4000
  vercel.json                     # Vercel build, cache headers, and /api + /mobile rewrites to Render
```

---

## Quick Start (Docker & Local Development)

### Option 1 — Docker Compose (Single-Command Zero-Key Startup)
```bash
git clone <REPO_URL>
cd vaidyavaniR
docker compose up --build
```
Serves API + built React UI on `http://localhost:4000` with auto-seeded demo data (`AUTO_SEED_DEMO=true`).

### Option 2 — Local Development (`pnpm` + MongoDB)
```bash
# 1. Install dependencies
pnpm install

# 2. Configure optional environment variables (safe dev defaults built into env.ts)
cp .env.example .env

# 3. Ensure MongoDB is running on 27017 (or run: docker compose up -d mongo)
# 4. Build packages and seed clean clinic baseline (11 users, 42 drugs, 26 visits)
pnpm --filter @vaidyavani/shared build
pnpm seed

# 5. Start Express API (:4000) and Vite Web (:5173) together
pnpm dev
```

Demo login accounts (`Demo@1234`):
- `admin@demo.vaidyavani`, `reception@demo.vaidyavani`, `nurse@demo.vaidyavani`, `attendant@demo.vaidyavani`
- `doctor@demo.vaidyavani` (Cabin 1), `doctor2@demo.vaidyavani` (Cabin 2), `doctor3@demo.vaidyavani` (Cabin 3), `doctor4@demo.vaidyavani` (Cabin 4)
- `lab@demo.vaidyavani`, `pharmacy@demo.vaidyavani`, `billing@demo.vaidyavani`

---

## Testing & Verification

```bash
# 1. Build TypeScript packages & production Vite bundle
pnpm build

# 2. Lint source files cleanly
pnpm lint -- --quiet

# 3. Shared + API unit and integration tests (14 shared + 190 API = 204 tests)
pnpm test

# 4. Discrete-event Monte-Carlo OPD simulation (target >= 80% within P80)
pnpm sim:queue

# 5. Exhaustive Playwright E2E + Axe WCAG 2.2 AA sweep (24 tests across 3 suites, with pnpm dev running)
npx playwright test --reporter=list
```

Latest verified test metrics:
- **Unit & Integration (`pnpm test`):** `3` shared suites (`14/14` passed) + `16` API suites (`190/190` passed).
- **Queue Simulator (`pnpm sim:queue`):** `81%` of `116` seen patients called within shown P80 (mean absolute error `6` min).
- **Playwright E2E (`npx playwright test`):** `24/24` passed across `full-app-audit.spec.ts` (all 30 routes, error states, mobile HTML), `v21-e2e.spec.ts`, and `vaidyavani.spec.ts`.

---

## What Is Real, What Is Simulated & Known Limits

### What Is Real
- Full deterministic safety checks (`422 SAFETY_BLOCK`), atomic FEFO lot allocation, Strip-to-Bag guard, `Kit A/B/C` risk engine, `P1–P5` queue scoring & rolling ETA calibration, AES-256-GCM PII encryption + HMAC blind indexes, SHA-256 `AuditLog` tamper checks, FHIR R4 Bundle generation, offline IndexedDB queue, RBAC/CSRF protection, and bundled Indic print fonts.
- Controllable real-API E2E execution in `/simulation`, live Render + Vercel deployments, and live Twilio/Meta webhook verification code paths.

### What Is Simulated / Requires External Credentials
- **WhatsApp & Telephony Accounts:** Zero-key `simulated` mode powers local demos and `/admin/outbox` inspection out of the box. Live WhatsApp delivery requires an unblocked/verified Meta Business Cloud API number (`MESSAGING_PROVIDER=meta_whatsapp`) or upgraded Twilio WhatsApp sender (`MESSAGING_PROVIDER=twilio`); live trial accounts impose template/sandbox/daily-quota limits outside code control.
- **Voice AI & LLM Extraction:** Defaults to deterministic EN/HI/TE rules so demos never fail offline; optional local **Ollama** (`LLM_PROVIDER=ollama`) or cloud Gemini/OpenAI keys can be configured in `.env`.
- **Android APK Microphone Permissions:** Inside basic WebView-to-APK wrappers that omit Chrome `SpeechRecognition` or native `RECORD_AUDIO` grants, `vaidyavani-mobile.html` falls back automatically to Android Keyboard `🎤` voice typing (`Gboard` / system mic) and Twilio Free Phone Callback.
- **Payments & ABHA:** Uses simulated UPI QR / ABDM adapters unless Razorpay / ABDM credentials are supplied.

### Known Limits (see `/known-limits` in app)
- **Clinical Decision Support Prototype Only:** Not CDSCO SaMD cleared, not ABDM M1–M3 production certified, and not formally DPDP audit certified (`docs/regulatory-notes.md`, `docs/safety-case.md`). Clinicians hold final responsibility for all clinical decisions.
- **Production Secrets:** Live deployments handling real patients must disable `ALLOW_DEMO_SECRETS` / `AUTO_SEED_DEMO` and supply dedicated 32-byte KMS-managed `PII_ENCRYPTION_KEY` / `PII_HMAC_KEY`.

---

## Documentation Index

- **[Complete Application Feature Catalog](FEATURES.md)**
- **[Architecture Tree Diagram](docs/images/vaidyavani-e2e-architecture.jpg)**
- **[Architecture Notes](docs/architecture.md)**
- **[Clinical Safety Case](docs/safety-case.md)**
- **[Scale & Latency Report](docs/scale-report.md)**
- **[Business Case & Unit Economics](docs/business-case.md)**
- **[Regulatory & Compliance Notes](docs/regulatory-notes.md)**
- **[Privacy & DPDP Flows](docs/privacy-and-compliance.md)**
- **[Voice & AI Extraction Pipeline](docs/ai-pipeline.md)**
- **[FHIR R4 Mapping](docs/fhir-mapping.md)**
- **[Deployment Guide](docs/deployment.md)**
- **[Technical Judge Q&A](docs/judge-qa.md)**
- **[V2 Audit & Phase Reviews (0–7)](docs/reviews/phase-7.md)**

---

**VaidyaVani** · *Speak Once. Care Safely.*
