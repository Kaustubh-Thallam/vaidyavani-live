# VaidyaVani — End-to-End Demo Walkthrough, Highlight Features, Wispr Flow Guide & Complete Technical Specifications

> **Scaler × Wispr Flow ("Build for Bharat") Hackathon Documentation**
> Voice-first Outpatient Department (OPD) Clinical Operating System — built with React, TypeScript, Node.js, Express, MongoDB, Socket.IO, and **Wispr Flow**.

---

## Table of Contents
1. [How Wispr Flow Is Used & Integrated](#1-how-wispr-flow-is-used--integrated)
2. [Highlight Features & What Each One Does](#2-highlight-features--what-each-one-does)
3. [Clean End-to-End Demo Walkthrough (Start to Finish)](#3-clean-end-to-end-demo-walkthrough-start-to-finish)
4. [Complete Technical Specifications & Tech Stack](#4-complete-technical-specifications--tech-stack)
5. [Backend Architecture & API Endpoints](#5-backend-architecture--api-endpoints)
6. [MongoDB Collections & Data Models](#6-mongodb-collections--data-models)
7. [Visit State Machine, RBAC & Safety Rules Engine](#7-visit-state-machine-rbac--safety-rules-engine)
8. [Docker Compose & Environment Configuration](#8-docker-compose--environment-configuration)
9. [Running, Seeding & Testing Commands](#9-running-seeding--testing-commands)

---

## 1. How Wispr Flow Is Used & Integrated

### The Bharat Problem VaidyaVani Solves
In Indian outpatient clinics, receptionists, nurses, doctors, lab staff, pharmacists, and billing clerks spend several minutes per patient clicking dropdowns, switching tabs, and manually typing the same clinical details across multiple disconnected forms.

VaidyaVani flips that workflow around the core hackathon idea: **speak naturally once, and let the system fill and advance the clinical workflow automatically — while keeping every clinical safety decision deterministic.**

### How Wispr Flow Works Inside VaidyaVani (Simple 4-Step Flow)

| Layer | Component | What Happens in Plain Terms |
| --- | --- | --- |
| **1. Ambient Capture** | `VoiceConsole` ([`apps/web/src/components/VoiceConsole.tsx`](apps/web/src/components/VoiceConsole.tsx)) | Staff focus any desk's Voice Canvas (shortcut key **`W`**), hold **Caps Lock** using the **Wispr Flow** desktop app (or switch tabs to **Browser Mic** / **Server Audio**), and speak naturally in **English**, **हिन्दी (Hindi)**, **తెలుగు (Telugu)**, or code-mixed **Hinglish/Tenglish**. |
| **2. Burst Detection & Extraction** | `useVoiceCapture` + `POST /api/v1/voice/extract` | As soon as Wispr Flow injects dictated text into the canvas (`>= 10` characters and `>= 2` words in one burst), VaidyaVani waits `550ms` to capture the full phrase and automatically sends it to the extraction endpoint (or staff can press **Enter** / **Fill fields** anytime, or click a **Quick voice test** chip). |
| **3. Privacy & Bilingual Parsing** | `redactPII` + `RuleExtractionProvider` / `LlmExtractionProvider` | Before any optional external LLM call, phone numbers, ABHA IDs (`14-digit` / `XX-XXXX-XXXX-XXXX`), and known patient names are masked (`[PHONE]`, `[ABHA]`, `[PATIENT]`). Devanagari (`०–९`) and Telugu (`౦–౯`) numerals normalize cleanly, and native EN/HI/TE vocabularies extract structured, Zod-validated JSON with per-field confidence scores (`0.0–1.0`). |
| **4. Visual Review, Speak-to-Execute & ROI** | `FieldRow`, `LowConfidenceGate`, `VoiceEvent` telemetry | Populated fields flash with a `Voice AI` badge. Fields with confidence `< 0.5` require human review via `LowConfidenceGate` before submission. Spoken action commands (`"...and register"`, `"apply template Acute Viral Fever"`, `"dispense all"`, `"payment by UPI confirm"`) trigger workflow transitions hands-free. Every session logs `inputSource`, `fieldsFilledCount`, and `estimatedTapsSaved` so Admins see real **Forms Replaced by Voice** metrics. |

### Where Wispr Flow Appears in the UI
- **3-Mode Voice Switcher (`VoiceConsole`):** Present on all 6 operational desks (**Reception**, **Triage**, **Doctor**, **Lab**, **Pharmacy**, **Billing**), with **Wispr Flow (`Caps Lock`)** selected by default alongside **Browser Mic** (Web Speech API) and **Server Audio** (MediaRecorder -> `/api/v1/voice/transcribe`).
- **Global TopBar & Overview Guide (`WisprArchitectureModal`):** Clicking **Wispr Flow** in the top navigation bar or **How Wispr Flow Works** on Overview/Login opens an interactive 4-layer architecture explainer.
- **1-Click Multilingual Sample Chips:** Each desk offers pre-built EN, हिन्दी, and తెలుగు sample buttons (e.g., `EN Sample`, `हिन्दी Sample`, `తెలుగు Sample`, `Hinglish Rx`, `URGENT Sample`, `Template Cmd`) so evaluators without Wispr Flow installed locally can immediately test real multi-field voice extraction + tap-saving metrics.
- **Live Parsed Entity Pills & Telemetry:** Shows live `Extracted:` pills (Name, Age, BP, Pulse, Diagnosis, Rx count, Labs, Follow-up, Payment) plus `"X fields · Y taps saved"` and extraction latency in milliseconds.
- **Spoken Commands Supported:**
  - *General navigation/workflow:* `confirm` (`theek hai` / `confirm karo`), `cancel` (`raddh`), `undo` (`wapas`), `next patient` (`agla patient`), `go to <desk|overview|display>`.
  - *Trailing single-sentence action triggers:* `"...and register"` (Reception), `"...save vitals"` (Triage), `"...approve"` (Doctor), `"...complete lab"` (Lab), `"dispense all"` / `"सभी दवा दे दो"` / `"అన్ని మందులు ఇవ్వు"` (Pharmacy), `"...settle bill"` / `"यूपीआई से भुगतान पुष्टि"` (Billing).
  - *Doctor rich voice edits:* `"apply template <name>"`, `"add <drug> <dose>mg"`, `"change <drug> to <dose>mg"`, `"remove <drug>"`, `"repeat last prescription"`, `"print prescription"`.

---

## 2. Highlight Features & What Each One Does

### Voice & Multilingual Bharat Experience
1. **Wispr Flow First Multi-Modal Dictation Console:** Replaces tedious form-filling across all 6 desks with one spoken sentence. Tracks taps saved (`~2` taps per scalar field, `~4` per medication row) and logs per-event ROI to MongoDB.
2. **Native EN / हिन्दी / తెలుగు + Indic Numeral Parsing:** Understands English, Devanagari (`हिन्दी`), Telugu (`తెలుగు`), Hinglish, and Tenglish transcripts (e.g., `"बीपी 130/80 पल्स 84 वजन 64 किलो"` or `"పేరు రాము వయస్సు 40 సంవత్సరాలు"`), automatically converting Indic digits (`०–९`, `౦–౯`) and bilingual symptom/frequency phrases (`subah shaam` -> `BD`).
3. **Human-in-the-Loop Confidence Gating (`LowConfidenceGate`):** Highlights low-confidence (`< 0.5`) extracted fields in red and disables form submission until a clinician explicitly clicks **Confirm reviewed** or edits the field.
4. **Live Audio Waveform Visualizer (`Waveform.tsx`):** Animated canvas bars respond smoothly during Wispr Flow focus, Browser STT, and real `AudioContext` microphone FFT input (paused safely under reduced motion or tab blur).

### Clinical Workflow, Safety & Longitudinal Care
5. **Deterministic Clinical Safety Rules Engine (`apps/api/src/rules/index.ts`):** Pure TypeScript engine (completely decoupled from AI) checks allergies, adult single/daily dosing, pediatric age/weight dosing (`mg/kg` and `minAgeYears`), drug-drug interactions, hospital formulary status, inventory stock, duplicate patients, vital-sign plausibility, and lab critical ranges.
6. **Audited Allergy & Safety Override Flow:** Blocking flags (`BLOCK` severity) halt prescription save (`HTTP 422`) unless an authorized clinician enters a typed `overrideReason` (`>= 5` chars), which is permanently logged in the audit trail as an `OVERRIDE` action.
7. **Returning Patient Lookup & Persistent UHIDs:** Reception automatically looks up returning patients by name, phone, token, or UHID (`VV-XXXXXX`) as staff type or speak, letting them start a new visit under the existing longitudinal chart with allergies pre-flagged.
8. **Doctor Longitudinal History, `Repeat Rx` & Order Templates:** Doctors inspect prior visits via an expandable accordion, copy prior medications in 1 click (`Repeat Rx`), or apply/save clinic `ConsultationTemplate` bundles (e.g., *Acute Viral Fever*).
9. **Multi-Doctor Queue Claiming & Optimistic Concurrency Control:** `Waiting`, `Mine`, and `All` tabs organize doctor workload. Opening a `TRIAGED` visit automatically transitions it to `WITH_DOCTOR` and assigns `assignedDoctor`. Stale-version writes return `409 Conflict` and trigger `ConflictModal` to reload the latest state safely.
10. **Strict 9-State Visit Lifecycle & 60-Second Undo:** Enforces valid role-based state transitions (`REGISTERED -> TRIAGED -> WITH_DOCTOR -> LAB_PENDING <-> DOCTOR_REVIEW -> PHARMACY -> BILLING -> COMPLETED | ABANDONED`) and allows authorized roles to undo recent transitions within 60 seconds.

### Pharmacy, Billing, Lobby Display & Patient Empowerment
11. **Atomic FEFO (First-Expired, First-Out) Pharmacy Dispensing:** Tracks drug lot numbers and expiry dates (`batches`), highlights `Near expiry` (`<= 60` days), allocates FIFO/FEFO lots in order, and performs atomic conditional stock updates (`$gte` guard) with rollback compensation if concurrent dispensing runs out of stock.
12. **Authoritative Server Tariffs & Follow-Up Fee Waivers:** Prevents client-side price tampering by calculating consultation fees (`consultationFee`), triage fees, default lab fees, dispensed medication line items, GST (`taxRatePercent`), and free follow-up waivers (`followUpFreeDays`, default `7` days) directly on the server.
13. **A4 Prescription & 80mm Thermal Receipt Print Views:** Dedicated `@media print` components (`PrescriptionPrintView` `.print-a4` on `/doctor` and `ThermalReceiptView` `.print-thermal-80mm` on `/billing`) with QR links to the patient Care Card.
14. **Non-PII Lobby TV Display (`/display?token=VV-DEMO-DISPLAY`):** Public wait-room board authenticated via clinic display token (or staff cookie) showing only daily tokens, initials (`G. M.`), priority badges, assigned doctor name, and room status — zero phone numbers or full names — updating live over Socket.IO with optional spoken EN/HI/TE callouts.
15. **Bilingual Patient Care Card (`/care-card/:token`):** Public, zero-cookie signed JWT patient summary in EN/HI/TE featuring Large Text mode, Web Speech **Listen aloud** narration, Morning/Afternoon/Night medication badges, `.ics` follow-up calendar download, and an interactive **Teach-Back** comprehension quiz.

### Security, Compliance, Offline & Analytics
16. **Cryptographically Hash-Chained Audit Log:** Every clinical action, transition, login, export, and override writes an append-only `AuditLog` record linking `seq`, `prevHash`, and `entryHash` (SHA-256). Mongoose pre-hooks block updates/deletes, and Admins can run live integrity verification (`GET /api/v1/admin/audit/verify`).
17. **DPDP & Interoperability Suite (FHIR R4 + ABHA + Data Erasure):** Supports per-visit FHIR R4 Bundle JSON export, simulated/pluggable ABDM ABHA linking, DPDP consent capture (`digital` / `verbal` / `written`), Admin patient record JSON export, and PII erasure (anonymization while preserving anonymized clinical audit history).
18. **PWA & Safe Offline Intake Queue:** Uses Service Worker precaching + IndexedDB/`localStorage` to queue **only safe intake actions** (`patient:register`, `vitals:record`) when offline and auto-sync upon reconnect (`SyncBanner`), while strictly blocking blind offline prescription approvals.
19. **Operational Insights & Pilot Report (`/insights`, `/pilot-report`):** Computes measured per-desk cycle times, queue waits, voice vs. typed ratios, AI correction rates by language and desk, **Forms Replaced by Voice**, safety catches, CSV export, and baseline vs. measured pilot time savings.

---

## 3. Clean End-to-End Demo Walkthrough (Start to Finish)

> **Preparation (takes ~10 seconds):**
> Ensure MongoDB is running and run `pnpm dev` from the repo root.
> Open **Tab 1:** `http://localhost:5173` and **Tab 2:** `http://localhost:5173/display?token=VV-DEMO-DISPLAY` (your waiting room TV screen).

### Step 0 — Login & Architecture Intro (`/login` & `/`)
1. On `http://localhost:5173`, optionally click **How Wispr Flow Powers VaidyaVani** to show the 4-layer voice architecture modal.
2. Click the **Admin** quick-fill button (`admin@demo.vaidyavani` / `Demo@1234`) and click **Sign in**.
3. On **Overview (`/`)**, point out:
   - The **Voice-First OPD · Wispr Flow** summary card showing live **Form taps saved**, **Wispr Flow sessions**, and **Staff typing saved**.
   - Real-time KPI cards and **Live pipeline** counts across all visit states.
   - *(Optional shortcut)* Clicking **Play guided demo** executes an automated multi-desk API tour with live animations.

### Step 1 — Voice-First Patient Intake at Reception (`/reception`)
1. Navigate to **Reception** (`/reception`). Notice all registration fields open completely blank.
2. Press **`W`** (to arm Wispr Flow), then hold **Caps Lock** and speak — or click **EN Sample** (or **हिन्दी Sample** / **తెలుగు Sample**):
   > `"Rahul Sharma, age 42, male, phone 9876543210, allergic to penicillin, fever and headache for 3 days"`
3. Watch **all extracted form fields** fill from a single sentence, `Extracted:` entity pills appear, and the green counter badge show live `<N> fields · <M> taps saved` telemetry (with `Voice AI` sweeps on each field).
4. Click **Register patient**. A toast announces the patient's daily token (e.g., `20261130-026`) and persistent UHID (`VV-...`) with a 10-second **Undo** action.
5. *(Bonus check)* Type `"Rahul Sharma"` back into **Full name** — the **Returning patient match** banner appears with 1-click **Start New Visit** under their UHID chart. Click **Clear form** to reset.

### Step 2 — Vitals & Automatic Priority Triage (`/triage`)
1. Go to **Triage** (`/triage`) and select **Rahul Sharma** from the **Waiting triage** queue.
2. In the Wispr Flow box, click **URGENT Sample** (or dictate):
   > `"BP 158 over 96, pulse 108, temp 101.6, SpO2 92, weight 72 kg"`
3. Vitals auto-populate (`158/96`, `108 bpm`, `101.6°F`, `92%`, `72 kg`). Notice the live computed priority badge turns **URGENT** (or **CRITICAL** if systolic >= 180 / SpO2 < 90 / temp >= 103).
4. Click **Save vitals** -> visit advances (`REGISTERED -> TRIAGED`).
5. **Glance at Tab 2 (`/display`):** The Lobby TV automatically updates via Socket.IO showing Rahul's token & initials (`R. S.`) in **Next in Queue — Waiting for Doctor**, prioritized ahead of routine visits.

### Step 3 — Doctor Consultation, Safety Block, Override, Templates & Print (`/doctor`)
1. Go to **Doctor workspace** (`/doctor`). Notice **All**, **Waiting**, and **Mine** queue tabs (`Waiting` sorts **CRITICAL** -> **URGENT** -> **ROUTINE**).
2. Click **Rahul Sharma**. The visit automatically transitions (`TRIAGED -> WITH_DOCTOR`), claiming the visit under your doctor account and updating the Lobby TV **Now Serving — Doctor Cabin** card.
3. On the right panel, observe **Allergies: penicillin**, **Vitals**, and the collapsible **Prior visits** longitudinal history accordion.
4. Click an **Order Template** chip (e.g., **Acute Viral Fever**) OR speak into Wispr Flow:
   > `"Diagnosis viral fever, prescribe paracetamol 500mg BD 5 days, order CBC, follow up 5 days"`
5. *(Safety Guard demo)* Try adding **Amoxicillin 500mg** (penicillin class) and click **Save draft**:
   - The deterministic Safety Engine blocks the save (`HTTP 422`) with a red **BLOCK** alert: *"Patient is allergic to penicillin class."*
   - Either remove Amoxicillin and replace with safe Paracetamol, **OR** type a clinical justification (`>= 5` chars) and click **Save with safety override** (logged as `OVERRIDE` in Audit Log).
6. Click **Print A4 Rx** to preview the print-formatted A4 prescription, then click **Approve and send to lab** (since `CBC` is ordered, moving `WITH_DOCTOR -> LAB_PENDING`) or **Approve and send to pharmacy** (if no labs ordered, skipping straight to `PHARMACY`).

### Step 4 — Lab Entry & Doctor Review (`/lab` -> `/doctor`)
1. If sent to Lab, open **Lab** (`/lab`), select **Rahul Sharma**, click **CBC Sample** (`"CBC result is 13.4"`), click **Record** (server flags `HIGH` against `4.5–11.0` reference range), and click **Complete lab work** (`LAB_PENDING -> DOCTOR_REVIEW`).
2. Return to **Doctor workspace** (`/doctor`), select Rahul (now showing **Pinned lab results** on the right), and click **Approve and send to pharmacy** (`DOCTOR_REVIEW -> PHARMACY`).

### Step 5 — Atomic FEFO Pharmacy Dispensing (`/pharmacy`)
1. Open **Pharmacy** (`/pharmacy`) and select **Rahul Sharma** (`Ready to dispense`).
2. Inspect the **Drug & FEFO Lot** column showing earliest-expiring batch number (`LOT-... · Exp ...`) and `Near expiry` warning badges where expiry is `<= 60` days.
3. Click **EN Dispense** (or say `"dispense all medications"`) or click **Dispense**. Inventory deducts atomically in FEFO order and moves the visit to **Billing** (`PHARMACY -> BILLING`).

### Step 6 — Authoritative Billing, UPI QR & Thermal Receipt (`/billing`)
1. Open **Billing** (`/billing`) and select **Rahul Sharma**.
2. Review the itemized bill preview generated from authoritative hospital tariffs (Consultation fee, Triage fee, Lab fee if any, Dispensed medicines, Tax, and **Free follow-up** badge if returning within `followUpFreeDays`).
3. Click **Create bill**, select **UPI (Simulated)** to render the UPI QR code (or click **UPI Confirm** chip / dictate `"payment by UPI confirm"`), and settle payment (`BILLING -> COMPLETED`).
4. Click **Print receipt** (`80mm` thermal format) or **Open Care Card**.

### Step 7 — Bilingual Patient Care Card (`/care-card/:token`)
1. Open the generated **Care Card** link (works cleanly without staff login cookies).
2. Switch between **English / हिन्दी / తెలుగు**, toggle **Large text**, and click **Listen aloud** to hear the spoken medication schedule.
3. Click **Add to calendar (.ics)** to download the follow-up reminder, and test the **Quick check — did everything make sense?** Teach-Back quiz at the bottom.

### Step 8 — Governance, Analytics & SHA-256 Audit Verification (`/insights`, `/admin/audit`, `/patients`)
1. Open **Insights (`/insights`)** to verify measured per-desk durations, **Forms replaced by voice**, **Wispr Flow** session counts, and EN/HI/TE extraction accuracy benchmarks.
2. Open **Patients (`/patients`)** to test FHIR R4 Bundle download, ABHA linking, and Admin DPDP JSON export.
3. Open **Audit log (`/admin/audit`)** and click **Verify Integrity Chain** to confirm `SHA-256 Chain Intact (<N> entries verified)`.

---

## 4. Complete Technical Specifications & Tech Stack

### Workspace Layout (pnpm Monorepo)
- Root workspace configured in [`pnpm-workspace.yaml`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/pnpm-workspace.yaml) & [`package.json`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/package.json) (`engines.node >= 20`):
  - `packages/shared` (`@vaidyavani/shared`): Single source of truth for Zod schemas, shared TypeScript interfaces, role/state/transition constants, and safety rule types.
  - `apps/api` (`@vaidyavani/api`): Express REST API + Socket.IO server + MongoDB models + Clinical Rules Engine + AI Extraction + Seeders + Vitest suite.
  - `apps/web` (`@vaidyavani/web`): React SPA + PWA service worker + Tailwind design system + Print views.
  - `e2e`: Playwright end-to-end + Axe WCAG 2.2 AA accessibility test suite.

### Frontend Stack (`@vaidyavani/web`)
| Technology | Version (`package.json`) | Usage in VaidyaVani |
| --- | --- | --- |
| React & React DOM | `^18.3.1` | Component UI across 18 route pages (lazy code-split desk & admin routes) |
| TypeScript | `^5.7.3` | Strict static typing shared with `@vaidyavani/shared` |
| Vite | `^6.3.5` | Dev server on `:5173` (`/api` + `/socket.io` WS proxy), manual vendor chunks, custom PWA precache plugin |
| Tailwind CSS | `^3.4.17` | Custom clinical color system (`cream`, `ink`, `primary`, `dark-bg`, `dark-card`), `darkMode: 'class'`, `@media print` `.print-a4` / `.print-thermal-80mm` |
| Framer Motion | `^12.12.2` | `AnimatePresence`, `layoutId` shared tab pills, wrapped in `<MotionConfig reducedMotion="user">` |
| TanStack React Query | `^5.80.6` | Polling/cache invalidation for queues, pipeline, clinical records, and insights |
| Zustand | `^5.0.5` | Auth user store (`useAuthStore`) |
| React Router DOM | `^7.6.2` | Role-guarded `<ProtectedRoute>` + public `/login`, `/care-card`, `/display` |
| Socket.IO Client | `^4.8.4` | Real-time `queue:update` sync across desks and lobby display |
| Lucide React | `^0.513.0` | Consistent vector iconography |
| QRCode | `^1.5.4` | Care Card & simulated UPI payment QR generation (`QrCodeSvg`) |
| Zod | `^3.24.4` | Client/shared validation schemas |

### Backend Stack (`@vaidyavani/api`)
| Technology | Version (`package.json`) | Usage in VaidyaVani |
| --- | --- | --- |
| Node.js | `>=20` (`node:22-alpine` in Docker) | ES Module runtime (`"type": "module"`) |
| Express | `^4.21.2` | REST API under `/api/v1/*` + serves `apps/web/dist` in production single-origin mode |
| Mongoose | `^8.14.1` | ODM schemas, compound indexes, append-only audit hooks, atomic stock updates |
| Socket.IO | `^4.8.3` | Real-time hospital rooms (`hospital:<id>`), authenticated via JWT cookie or clinic `displayToken` |
| Helmet | `^8.1.0` | Security headers & production CSP (`ws:`/`wss:`, Google Fonts, HTTP compatibility for local Docker) |
| jsonwebtoken & bcrypt | `^9.0.2` / `^6.0.0` | HttpOnly JWT access + refresh tokens, password hashing, signed public Care Card links |
| express-rate-limit | `^7.5.0` | Brute-force protection on `/api/v1/auth/login`, `/refresh`, and `/api/v1/voice` |
| cors & cookie-parser & morgan | `^2.8.5` / `^1.4.7` / `^1.10.0` | Cookie credentials CORS, request parsing (`req.rawBody` captured for HMAC webhooks), HTTP logging |
| Zod | `^3.24.4` | Strict request validation + LLM JSON output enforcement + environment validation (`env.ts`) |

### Testing & QA Stack
| Tool | Version | Coverage |
| --- | --- | --- |
| Vitest + Supertest | `^3.2.1` / `^7.1.0` | **8 test files, 152 tests** covering rules, EN/HI/TE extraction, auth/CSRF/RBAC, state machine/overrides, webhooks/formulary, FHIR/Care Card/DPDP, admin insights, and tenant isolation/FEFO/tariffs/pediatrics/audit tampering |
| Playwright + `@axe-core/playwright` | `^1.65.1` / `^4.14.1` | **9 E2E tests** in Chromium covering full 6-desk patient lifecycle, Wispr Flow extraction/taps-saved/modal, returning patients, offline sync, mobile `390x844` drawer, print/receipt DOM, `/display`, SHA-256 chain verify, and Light/Dark WCAG 2.2 AA scans |

---

## 5. Backend Architecture & API Endpoints

### Middleware Pipeline (`apps/api/src/app.ts`)
1. `helmet(...)` — Production CSP (`script-src 'self'`, allows Google Fonts & `ws:`/`wss:`; disables `upgrade-insecure-requests` when `CLIENT_ORIGIN` is `http://` for local Docker).
2. `cors(...)` — Single-origin in production; `CLIENT_ORIGIN` with `credentials: true` in development.
3. Rate limiters — Auth (`20/15m` prod, `200/15m` dev) & Voice AI (`60/min`).
4. JSON body parser (`10mb` on `/voice/transcribe`, `2mb` elsewhere with `rawBody` capture for HMAC signature verification) + `cookieParser`.
5. `authenticate` -> `authorize(...roles)` -> `csrfProtection` (double-submit CSRF token required on mutating cookie-authenticated requests) -> `hospitalScope` (`hospitalId` tenant checks including `assertVisitInHospital`).
6. OpenAPI Explorer served at `/api/docs` and `/api/docs.json`.
7. Production fallback serves static assets from `apps/web/dist` (`GET *` -> `index.html`).

### REST API Route Groups (`/api/v1/*`)
- **Health:** `GET /health` (MongoDB readiness & adapter modes).
- **Auth (`/auth`):** `GET /csrf`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`.
- **Patients (`/patients`):** `GET /`, `GET /lookup`, `GET /:id`, `POST /`, `POST /:id/visits`, `GET /:id/timeline`, `POST /:id/abha`, `GET /:id/export` (Admin DPDP), `DELETE /:id` (Admin DPDP erasure).
- **Visits (`/visits`):**
  - Public/Token-auth: `GET /display-queue` (sanitized non-PII TV queue).
  - Staff-auth: `GET /`, `GET /pipeline`, `GET /queue/:state`, `GET /:id`, `GET /:id/fhir`, `POST /:id/care-card-link`, `POST /:id/send-care-card`, `POST /:id/transition`, `POST /:id/undo`.
- **Clinical (`/clinical`):**
  - Vitals: `POST /vitals`, `GET /vitals/:visitId`
  - Consultations: `POST /consultations`, `GET /consultations/:visitId`, `POST /consultations/:id/approve`
  - Templates: `GET /templates`, `POST /templates`, `DELETE /templates/:id`
  - Labs: `POST /lab-results`, `GET /lab-results/:visitId`, `POST /lab-results/:visitId/complete`
  - Pharmacy & Billing: `POST /dispense`, `GET /bills/preview/:visitId`, `POST /bills`, `POST /bills/:id/settle`, `POST /bills/:id/upi-qr`, `GET /bills/:visitId`, `GET /drugs`
- **Voice (`/voice`):** `POST /extract`, `POST /transcribe`, `POST /events`, `PATCH /events/:id`.
- **Care Card (`/care-card`):** `GET /:token` (or `?token=`), `POST /teach-back` (public signed JWT access).
- **Notifications (`/notifications`):** `GET /`, `PATCH /:id/read`.
- **Webhooks (`/webhooks`):** `POST /payments`, `POST /messaging` (HMAC-SHA256 verified).
- **Admin (`/admin`):** `GET /insights`, `GET /insights/csv`, `GET /pilot-report`, `PUT /pilot-baseline`, `GET|POST|PATCH /users`, `GET|PUT /settings`, `GET /display-token`, `POST /followups/run`, `POST|PATCH /drugs`, `PATCH /drugs/:id/review`, `GET /audit`, `GET /audit/verify`, `POST /reset-demo`.

### Voice & AI Extraction Architecture (`apps/api/src/ai/`)
- `SPEECH_PROVIDER`: `'browser'` (default Web Speech API) or `'server'` (pluggable `ServerSpeechProvider`).
- `EXTRACTION_PROVIDER`: `'rule'` (deterministic `RuleExtractionProvider`, zero external cost/latency) or `'llm'` (`LlmExtractionProvider` supporting Gemini or OpenAI-compatible endpoints via `LLM_API_KEY` / `AI_API_URL`, with PII redaction, strict Zod validation, 1 retry, and automatic fallback to `RuleExtractionProvider`).

### Background Services (`apps/api/src/server.ts`)
- Runs `runFollowUpReminders()` every 15 minutes (`env.NODE_ENV !== 'test'`) to notify upcoming follow-ups without duplicate sends (`followUpReminderSentAt`).

---

## 6. MongoDB Collections & Data Models

Defined in [`apps/api/src/models/`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/src/models/index.ts) (all multi-tenant models scope records via indexed `hospitalId`):

| Model | Purpose & Key Fields / Indexes |
| --- | --- |
| `Hospital` | Clinic configuration, `settings.consultationFee`, `settings.currency` (`INR`), `settings.languagesEnabled` (`en`/`hi`/`te`), `settings.tariff` (`consultationFee`, `triageFee`, `defaultLabFee`, `followUpFreeDays`, `taxRatePercent`), `settings.displayToken`, `settings.pilotBaselineSec`. |
| `User` | Staff accounts (`admin`, `receptionist`, `nurse`, `doctor`, `lab_technician`, `pharmacist`, `billing`), bcrypt password hash, `hospitalId`. |
| `Patient` | Demographics (`name`, `age`, `sex`, `phone`), persistent UHID (`VV-XXXXXX`), `token`, `preferredLanguage`, `allergies[]`, optional `abhaId`, DPDP `consent` (`givenAt`, `method`, `version`). |
| `Visit` | Visit workflow state (`state`), `dailyToken` (`YYYYMMDD-NNN`), `priority` (`ROUTINE`/`URGENT`/`CRITICAL`), `complaint`, `assignedDoctor`, `version` (optimistic locking), `lastTransition` (supports 60s undo), `stateTimestamps` map (feeds Insights timings). |
| `Vitals` | Nurse-recorded biometrics per visit (`systolic`, `diastolic`, `pulse`, `weightKg`, `temperatureF`, `spo2`), `recordedViaVoice` boolean. |
| `Consultation` | Doctor `complaint`, `diagnosis`, `medications[]` (`drugCode`, `name`, `doseMg`, `frequency`, `days`, `instructions`), `labOrders[]`, `followUpDays`, `followUpDate`, `followUpReminderSentAt`, `safetyFlags[]`, optional `overrideReason`, `approvedAt`. |
| `ConsultationTemplate` | Reusable clinic order templates (`name`, `complaint`, `diagnosis`, `medications[]`, `labOrders[]`, `followUpDays`) scoped per `hospitalId`. |
| `LabResult` | `test`, numeric `value`, `unit`, reference bounds (`refLow`, `refHigh`), computed `flag` (`normal`/`low`/`high`/`critical`). |
| `Dispense` | Pharmacy fulfillment record per visit containing `items[]`, stock deducted, and `batchAllocations[]` (`batchNumber`, `expiryDate`, `qty`) from FEFO depletion. |
| `Bill` | Authoritative itemized `items[]`, `subtotal`, `taxAmount`, `total`, `paymentMethod` (`cash`/`upi`/`card`), `status`, `paidAt`, optional UPI/webhook metadata. |
| `Drug` | Hospital formulary (`code`, `name`, `class`), adult `maxSingleDoseMg`/`maxDailyDoseMg`, pediatric `maxSingleMgPerKg`/`maxDailyMgPerKg`/`minAgeYears`, `allergyClasses[]`, `interactions[]`, total `stock`, FEFO `batches[]` (`batchNumber`, `expiryDate`, `qty`, `receivedAt`), `reorderLevel`, `unitPrice`, and governance fields (`clinicalStatus`: `demo_unverified`/`verified`/`deprecated`, `reviewedBy`, `reviewedAt`). |
| `VoiceEvent` | Tracks `desk`, `language`, `transcript`, extracted JSON & confidences, `editedFields[]`, `provider`, `latencyMs`, `inputSource` (`wispr_flow`/`browser_stt`/`server_audio`/`manual_sample`), `fieldsFilledCount`, `estimatedTapsSaved`. |
| `AuditLog` | Append-only audit trail (`pre` hooks throw on `updateOne` / `findOneAndUpdate`). Stores `actorId`, `role`, `action`, `entityType`, `entityId`, `before`/`after` diffs, `reason`, plus hash chain fields `seq`, `prevHash`, `entryHash` (SHA-256). |
| `Notification` | Operational & safety/follow-up notifications per hospital (`readAt` tracking). |

---

## 7. Visit State Machine, RBAC & Safety Rules Engine

### Visit State Machine & Role Transitions
```text
REGISTERED ──(nurse/admin)──► TRIAGED
TRIAGED    ──(doctor/admin)─► WITH_DOCTOR
WITH_DOCTOR ──┬─(doctor/admin, if labs ordered)──► LAB_PENDING ──(lab_tech/admin)──► DOCTOR_REVIEW ──► PHARMACY
              └─(doctor/admin, no labs / skip)────────────────────────────────────────────────────────► PHARMACY
PHARMACY   ──(pharmacist/admin)──► BILLING ──(billing/admin)──► COMPLETED
Any non-terminal state ──────────► ABANDONED
```
- **Role Access (`ROLE_DESK_MAP`):**
  - `admin`: full access (`overview`, `reception`, `triage`, `doctor`, `lab`, `pharmacy`, `billing`, `admin`, `insights`, `audit`).
  - `receptionist`: `overview`, `reception` (can register/create visits, abandon).
  - `nurse`: `overview`, `triage`.
  - `doctor`: `overview`, `doctor`, `doctor-review`.
  - `lab_technician`: `overview`, `lab`.
  - `pharmacist`: `overview`, `pharmacy`.
  - `billing`: `overview`, `billing`.

### Deterministic Safety Rules (`apps/api/src/rules/index.ts`)
1. **Allergy Check (`BLOCK`):** Matches exact drug name, `allergyClasses[]` (e.g., `amoxicillin` -> `penicillin`), and drug `class`.
2. **Adult Dose Check:** `BLOCK` if single `doseMg > maxSingleDoseMg`; `WARN` if `doseMg * dosesPerDay > maxDailyDoseMg`.
3. **Pediatric Safety (`< 12y` or `< 35kg`):**
   - `BLOCK` (`pediatric_min_age`) if `ageYears < drug.minAgeYears`.
   - `WARN` (`pediatric_weight_missing`) if pediatric patient has no recorded `weightKg`.
   - `BLOCK` (`pediatric_mg_per_kg_single`) if `doseMg > maxSingleMgPerKg * weightKg`.
   - `WARN` (`pediatric_mg_per_kg_daily`) if daily total exceeds `maxDailyMgPerKg * weightKg`.
4. **Drug Interactions (`WARN`):** Detects interacting pairs configured on `drug.interactions[]` (e.g., `IBU400` + `ASPIRIN`).
5. **Formulary Status:** `BLOCK` on `deprecated` drugs; `WARN` on `demo_unverified`.
6. **Inventory Stock:** `BLOCK` if `stock < totalQty`; `WARN` if remaining stock falls below `reorderLevel`.
7. **Triage Vitals Priority (`computePriority`):**
   - `CRITICAL`: `systolic >= 180` or `< 90`, `pulse > 120` or `< 40`, `temp >= 103°F`, or `SpO2 < 90%`.
   - `URGENT`: `systolic >= 140`, `diastolic >= 90`, `temp >= 100.4°F`, `pulse > 100`, or `SpO2 < 94%`.
   - Otherwise `ROUTINE`.
8. **Plausibility & Lab Flags:** Warns on extreme voice-dictation values (`weight < 1` or `> 300`, `temp < 90` or `> 110`, `systolic > 250`, `SpO2 > 100`); flags labs `low`/`high` outside `[refLow, refHigh]` and `critical` beyond `50%` outside range.

---

## 8. Docker Compose & Environment Configuration

### Docker Setup ([`docker-compose.yml`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/docker-compose.yml) & [`apps/api/Dockerfile`](file:///c:/Users/pydir/OneDrive/Desktop/vaidyavaniR/apps/api/Dockerfile))
- **Services:**
  - `mongo` (`mongo:7`, container `vaidyavani-mongo`, port `27017`, persistent volume `mongo-data`, `mongosh` ping healthcheck every `5s`).
  - `app` (built from root `.` context using `apps/api/Dockerfile`, waits for `mongo` `service_healthy`, exposes port `4000`, `NODE_ENV=production`).
- **Multi-Stage Production Image (`apps/api/Dockerfile`):**
  1. **Builder stage (`node:22-alpine`):** Installs workspace deps with `pnpm install --frozen-lockfile`, compiles `@vaidyavani/shared`, `@vaidyavani/api`, and `@vaidyavani/web` via `pnpm build`.
  2. **Runner stage (`node:22-alpine`):** Installs production deps only (`pnpm install --prod --frozen-lockfile`), copies compiled `dist/` folders (`packages/shared/dist`, `apps/api/dist`, `apps/web/dist`), exposes `4000`, and starts `node apps/api/dist/server.js`.
- **Out-of-the-Box Auto-Seed:** When `AUTO_SEED_DEMO: "true"` is set (enabled by default in `docker-compose.yml`), `server.ts` checks `Hospital.countDocuments() === 0` on boot and automatically seeds the demo hospital, 7 staff accounts, 40 drugs (with batches & pediatric bounds), 4 consultation templates, 25 synthetic EN/HI/TE patients, and hash-chained audit entries.

### Key Environment Variables (`apps/api/src/config/env.ts`)
| Variable | Default / Docker Value | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API + production static server port |
| `NODE_ENV` | `development` / `production` | Controls static serving, CSP headers, and rate limits |
| `MONGODB_URI` | `mongodb://localhost:27017/vaidyavani` (`mongodb://mongo:27017/vaidyavani` in Docker) | MongoDB connection URI |
| `CLIENT_ORIGIN` | `http://localhost:5173` (`http://localhost:4000` in Docker) | Allowed CORS / CSP origin |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` / `CSRF_SECRET` | Dev defaults (override with `>=16` chars in prod) | Token & CSRF signing secrets |
| `EXTRACTION_PROVIDER` | `rule` (`rule` \| `llm`) | Transcript-to-JSON extraction mode |
| `LLM_PROVIDER` / `LLM_API_KEY` / `LLM_MODEL` / `AI_API_URL` | Optional | Enables `gemini` or OpenAI-compatible extraction after PII redaction |
| `SPEECH_PROVIDER` | `browser` (`browser` \| `server`) | Controls client speech capture fallback |
| `MESSAGING_PROVIDER` / `ABHA_PROVIDER` / `PAYMENT_PROVIDER` | `simulated` | Pluggable external adapters (all default safely to simulated) |
| `AUTO_SEED_DEMO` | `"true"` in Docker | Auto-seeds empty database on first boot |

---

## 9. Running, Seeding & Testing Commands

### Local Development
```powershell
pnpm install          # Install all workspace dependencies
pnpm seed             # Seed demo hospital, 7 users (Demo@1234), 40 drugs, 25 patients
pnpm dev              # Start API (:4000) and Vite React UI (:5173)
```

### Local Production Build
```powershell
pnpm build
pnpm --filter @vaidyavani/api start
```

### Docker Compose
```bash
docker compose up --build
```
Then open `http://localhost:4000` (and `http://localhost:4000/display?token=VV-DEMO-DISPLAY` for the lobby TV).

### Test Suites
```powershell
pnpm test:api         # API Vitest suite (8 test files, 152 tests)
pnpm test             # Shared + API Vitest suites
pnpm test:e2e         # Playwright E2E + Axe WCAG 2.2 AA suite (9 tests across Chromium)
pnpm lint             # ESLint across TypeScript/TSX sources
```

### Seeded Demo Logins (Password for all: `Demo@1234`)
- **Admin:** `admin@demo.vaidyavani`
- **Receptionist:** `reception@demo.vaidyavani`
- **Nurse:** `nurse@demo.vaidyavani`
- **Doctor:** `doctor@demo.vaidyavani`
- **Lab Technician:** `lab@demo.vaidyavani`
- **Pharmacist:** `pharmacy@demo.vaidyavani`
- **Billing:** `billing@demo.vaidyavani`
- **Lobby Display Token:** `VV-DEMO-DISPLAY`
