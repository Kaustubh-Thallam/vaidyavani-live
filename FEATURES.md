# VaidyaVani — Complete Application Feature Catalog

VaidyaVani is a paperless, voice-first outpatient department (OPD) and post-visit medication adherence operating system engineered for Indian clinics and multi-branch polyclinics across **English (`en`), Hindi (`hi`), and Telugu (`te`)**.

> Live Deployment: **Frontend Web** `https://vaidyavani-live.vercel.app` · **Backend API** `https://vaidyavani-live.onrender.com` · **Mobile APK HTML** `/mobile`

---

## 1. Pre-Arrival Booking & Voice Calling Agent

### 1.1 QR Express Self-Booking (`/book`, `/book/:hospitalId`, `/book/status/:code`)
- **Zero-Login Patient Intake:** Walk-up or home patients scan a clinic entrance QR code to select language (`EN / हिन्दी / తెలుగు`), enter Name, Mobile, Age (`ageMonths` supported for infants), Sex, Chief Complaint, Reading-Help preference, and notification consent.
- **Quick Symptom Chips:** Instant one-tap symptom presets (`Fever / Cold`, `Child`, `ENT`, `Heart`, `Ortho`) trigger live specialist matching.
- **OTP & Dual Pass Verification:** Creates an `Appointment` (`PENDING_CHECKIN`) with a 4-digit OTP (constant-time SHA-256 verification, 5-attempt lockout for 15 minutes). Also supports patient self-check-in with OTP (`POST /api/v1/booking/public/:code/self-check-in`).
- **QR + Code128B Barcode Pass:** Transitions `PENDING_CHECKIN -> BOOKED` and generates a scannable `/book/status/:code` QR code plus standard **Code128B Barcode** (`VV-BK-...`) ready for reception scanners.

### 1.2 Conversational Voice Calling OP Agent (`/book?mode=voice`, `/api/v1/booking/public/voice-turn`)
- **Multilingual Dialog State Machine:** Extracts patient name, 10-digit mobile number, age, symptoms, specialist assignment, and verbal consent across natural EN / HI / TE or code-mixed caller utterances (`Sample EN/HI/TE` 1-shot helpers included).
- **Live Voice & PSTN Phone Callback:** Supports in-browser/WebView TTS + microphone turns (`Start Live Call`), plus **Ring My Phone Free** (`POST /api/v1/booking/public/voice-callback`) via Twilio Programmable Voice (`POST /api/v1/webhooks/twilio/voice`, `/gather`, `/status`) so callers receive a real AI voice call with zero carrier charges.

### 1.3 Deterministic Doctor Selection & Specialist Recommender (`packages/shared/src/specialist-recommender.ts`)
- **Dual Mode Booking:** Patients can explicitly choose a doctor or use `Auto-Recommend Fastest Specialist`.
- **Smart Clinical Routing:** Automatically routes pediatric ages (`< 14` years) to `Pediatrics` and maps ENT, Cardiology, Orthopedics, or General Medicine symptom cues to the lowest-wait `AVAILABLE` doctor using live clinic queue depth.
- **Stopped-Doctor Protection:** Rejects bookings targeting `STOPPED` clinicians (`409 DOCTOR_STOPPED`) while surfacing the best available alternative doctor.

### 1.4 Standalone Mobile Single-HTML App (`/mobile`, `apps/mobile/vaidyavani-mobile.html`)
- **Self-Contained APK Wrapper Ready:** Works locally via `file://`, Vite `/mobile`, Express `/mobile`, or Android WebView converters (e.g., Capacitor, TWA, Web-to-APK tools) with zero CDN dependencies and an embedded 128px app icon.
- **5 Mobile Navigation Tabs:** `Book OP` (`QR Booking`), `Voice` (`Voice Agent + Callback`), `Updates` (`Booking Pass / Turn Tracker + WhatsApp Thread`), `Medicines` (`PIN-locked Pictorial Hub`), and `Staff` (`Bearer JWT Sign-In + Quick Scan + Doctor Controls`).
- **3-Tier APK WebView Voice Input (`🎤 Speak`):**
  1. Chrome/Edge Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`).
  2. `MediaRecorder` (`getUserMedia`) -> public transcription (`POST /api/v1/booking/public/voice-transcribe`).
  3. Zero-permission WebView fallback banner focusing the text box for native Android Gboard/Keyboard `🎤` voice typing (zero swallowed `alert()` popups).
- **Explicit Server Switching & Specific HTTP Error Mapping:** Clearly separates Frontend URL (`vaidyavani-live.vercel.app` / `:5173`) from Backend URL (`vaidyavani-live.onrender.com` / `:4000` / `10.0.2.2:4000`), automatically discards stale tunnel URLs, detects HTML static-host 404s (`STATIC_HOST_404`), and surfaces structured `400/401/403/404/409/410/422/429/500+` diagnostics.

---

## 2. Express Reception, Voice Capture & Patient Identity

### 2.1 1-Scan QR / Barcode Reception Check-In (`/reception`)
- **USB / Camera / Pre-Booked Queue Scanner:** Decodes QR URLs or `VV-BK-...` barcodes (`GET /api/v1/booking/staff/scan/:code`) via keyboard wedge input or native browser `BarcodeDetector` (`Scan Camera`).
- **Editable Approval Workflow:** Auto-matches returning patients via blind-indexed phone lookup, allows receptionist modifications, supports **Approve & Issue OP Token** (`POST /api/v1/booking/staff/:id/check-in`) or **Reject** (`409 ALREADY_PROCESSED` atomic lock prevents duplicate tokens).

### 2.2 Voice-First Desk Capture (`VoiceConsole`, `Wispr Flow`)
- **Global Keyboard Shortcuts:** Press `W` (`Caps Lock`) to arm Wispr Flow desktop dictation, `Space` for browser speech, or `Ctrl+K` for Command Palette navigation across every desk.
- **PII Redaction & Extraction:** Runs `redactPII` (`[PHONE]`, `[ABHA]`, `[PATIENT]`) before EN/HI/TE rule extraction (or redacted external LLM extraction) with field-level `ConfidenceMeter` and `LowConfidenceGate`.
- **Voice-ROI Instrumentation:** Logs form-taps saved, fields auto-filled, and edit rates per desk to `VoiceEvent`.

### 2.3 Identity, Consents & Upfront Fee Transparency
- **Persistent UHID & Returning Patient Matching:** Issues `VV-XXXXXX` UHIDs and finds existing charts by encrypted `HMAC-SHA256` blind indexes (`phoneHash`) without storing searchable plaintext phones.
- **Respectful Literacy Support & Caregivers:** Records patient reading-help needs (`no` / `some` / `yes` — never pejorative labels), caregiver contacts/relationships, and granular versioned DPDP consents (`treatment`, `notifications`, `reminders`, `caregiverSharing`).
- **Upfront Tariff & Follow-Up Waiver Estimate:** Computes estimated consultation fees and auto-applies hospital follow-up waiver rules at intake.
- **Interactive 3D Lobby Header:** Lazy-loaded Three.js `LobbyScene` showing live patient queue orbs advancing toward doctor cabins, paired with a persistent `Calm mode` toggle and instant 2.5D SVG/CSS fallback.

### 2.4 Offline Queue Resilience (`offline-queue.ts`)
- Buffers reception registrations and triage vitals locally in browser IndexedDB (`vaidyavani-offline-v1`) when Wi-Fi/WAN drops and synchronizes automatically upon reconnection (`vaidyavani-shell-v2` PWA Service Worker caches static assets only, never clinical API responses).

---

## 3. Nurse Triage, Fairness Queue Engine & Public Turn Tracker

### 3.1 Clinical Vitals & P1–P5 Priority Engine (`/triage`)
- **Voice or Form Vitals:** Captures systolic/diastolic BP, pulse, temperature (°F), SpO₂, and weight (kg) with implausible-value outlier guards.
- **Urgency Scale (`P1–P5`):** Computes severity automatically (`CRITICAL P1`, `URGENT P2`, `MODERATE P3`, `LOW P4`, `PLANNING P5`) while requiring a reason for manual overrides (`AuditLog`).

### 3.2 Anti-Starvation Queue Policy & Rolling ETA Engine (`queue-policy.ts`, `etaEngine`)
- **Fairness Scoring:** Keeps `P1` strictly head-of-line; scores `P2`–`P5` with base band offsets (`400/300/200/100`), `+2 pts/min` aging (capped `+90`), vulnerable care-need boosts (`child <= 5y`, `elder >= 70y`, `pregnancy`, `mobility`), and a `<= 3` non-P1 bump-protection lock (`+150 pts`).
- **Honest P50–P80 ETA Bands:** Estimates turn windows using each doctor's trailing 30 completed consults (`2.5x` median cap) and stores `EtaSnapshot` records to compute real **Wait-Promise Accuracy** (`%` called within shown P80).

### 3.3 Floor Attendant Marshal Board (`/attendant`)
- Lists active waiting patients, notification delivery status, absent candidates, cabin reassignment, recall triggers, doctor running-late broadcasts, and 1-click **Re-queue** for `NO_SHOW` recovery.

### 3.4 Non-PII Waiting Room TV Board (`/display?token=...`)
- **10-Foot Public UI:** Displays large-type short OP tokens (`OP 23`), initials only (zero PII), target cabin/counter instructions, doctor availability badges (`AVAILABLE` / `ON_BREAK` / `STOPPED`), emergency pre-emption alerts, EN/HI/TE rotation with spoken callouts, and QR code to open the Turn Tracker.

### 3.5 Zero-PII Patient Turn Tracker (`/t`, `/t/:code`)
- **Unguessable 8-Char Code:** Uses `>= 40-bit` Crockford Base32 (`I,L,O,U` excluded) exposing zero medical diagnoses or full names.
- **Step-Out & Rejoin Self-Service:** Patients can tap `"I'm stepping out for 20 min"` (deferred up to 2 turns cleanly before `NO_SHOW` ceiling) and `"I'm here"` to rejoin without losing history.
- **Realtime & Low-Bandwidth:** Updates over Socket.IO (`tracker:{visitId}`) with 15s polling fallback, animated liquid-fill SVG glass (`PourText`), `"How we decide order"` explanation sheet, and inbound SMS (`TRACK <code>`, `1`, `STOP`) / IVR missed-call endpoints.

---

## 4. Doctor Consultation, Cabin Controls, AI Advisor & Clinical Safety

### 4.1 Doctor Workspace & Pre-Briefing (`/doctor`)
- **Queue Tabs & Pre-Brief:** Supports `Waiting`, `My Patients`, and `All` views; displays patient allergies, age/weight, vitals, complaint, and longitudinal visit history (`Repeat Rx`), plus clinic Order Templates and printable A4 prescriptions.
- **60-Second Clinician Undo:** Supports safe undo of erroneous state transitions within 60 seconds (`POST /api/v1/visits/:id/undo`) with full audit entries.

### 4.2 Cabin Availability & Broadcast Automation
- **Doctor Controls:** 1-tap `Available`, `Break (15m/30m)`, and `Stop Consultation` switches (`POST /api/v1/visits/doctor-availability`); automatically blocks `Call Next` with `409 DOCTOR_NOT_AVAILABLE` when on break or stopped and updates Lobby TV and public booking rosters in real time.
- **Triage & Queue Broadcasts:** Lets clinicians broadcast announcements to Triage Nurses and affected waiting patients' WhatsApp threads (`POST /api/v1/visits/triage-broadcast`) or batch-reassign waiting queues between doctors (`POST /api/v1/visits/reassign-batch`).
- **Idle-Consult Watchdog:** Flags consultations running > 25 minutes on Overview & Doctor consoles so forgotten consults don't stall waiting room ETAs.

### 4.3 AI Clinical Assistant (`Ollama` + Zero-Key Fallback)
- **Streaming Differential & Rx Drafts:** `/api/v1/clinical/ai-suggest` and `/api/v1/clinical/ai-suggest/stream` (SSE) connect to local Ollama models (`GET /api/v1/voice/ollama-models`) or fall back instantaneously (`4.5s` timeout) to deterministic clinical rules—suggesting candidate diagnoses, LOINC lab orders, allergy-filtered in-stock medications, and patient care advice.

### 4.4 Deterministic Safety Rules Engine (`422 SAFETY_BLOCK`)
- Executes purely deterministically on every prescription save/approval regardless of AI or manual input:
  - Direct & drug-class allergy cross-checks (`Penicillin` -> `Amoxicillin`).
  - Adult single-dose & daily-dose upper limits.
  - Pediatric safety (`minAgeYears` and weight-normalized `maxSingleMgPerKg`).
  - Drug-drug interaction warnings & blocks.
  - Formulary governance (`deprecated` drug hard block).
  - Concurrent stock checks & optional audited clinician override (`overrideReason >= 5 chars`).

### 4.5 Laboratory Desk (`/lab`)
- Manages `LAB_PENDING` orders with built-in **LOINC reference ranges**, automatically classifying values as `NORMAL`, `LOW`, `HIGH`, or `CRITICAL`, highlighting critical flags, and advancing visits to `DOCTOR_REVIEW`.

---

## 5. Pharmacy "Dawa Saathi", Strip-to-Bag Guard & Visual Medicine Hub

### 5.1 Form-Aware Dose Schedule & Risk Stratification (`Kit A / B / C`)
- **`buildDoseSchedule` (`packages/shared`):** Parses tablets (including fractional `0.5` doses), capsules, syrups (`ml`), drops, inhalers, `OD/BD/TDS/QID/HS/SOS` slots, start-time anchoring, meal guidance templates, and 7-day duplicate-therapy warnings.
- **Risk Tiering (`computeMedicationRisk`):** Automatically scores patient age (`>= 65y` or infant `< 5y`), polypharmacy (`>= 4` drugs), high-alert medications, reading-help flags, and solo living status into **Kit A (Standard)**, **Kit B (Slot Bags + Audio)**, or **Kit C (Guided Teach-Back + Voice Reminders + Caregiver Loop)**.

### 5.2 FEFO Inventory, Appearance Tracking & Strip-to-Bag Verification (`/pharmacy`)
- **FEFO Stock Control & Atomic Concurrency:** Automatically picks earliest non-expired batches, prevents concurrent overselling atomically, and records tablet/form appearance (`shape` + `colour`) on **Receive Stock Batch**.
- **1-Tap Strip-to-Bag Mismatch Guard:** Pharmacists tap/verify each medication into its **Morning (Sun / Yellow)**, **Afternoon (Noon / Orange)**, **Night (Moon / Indigo)**, or **Only if Needed (`SOS`)** bag; wrong-bag placement raises an instant visual + Web Audio alert before sealing.
- **Counter Voice Teach-Back & Formulary Gate:** Enforces spoken teach-back confirmation on high-risk `Kit C` dispenses (`422 TEACH_BACK_REQUIRED`) and blocks patient kit bag printing for unverified formulary entries (`422 UNVERIFIED_FORMULARY`) unless overridden by Admin.
- **Offline EN/HI/TE Printouts:** Renders 80mm thermal slot-bag stickers and A4 visual sheets using bundled self-hosted Noto Sans Devanagari and Noto Sans Telugu WOFF2 fonts.

### 5.3 PIN-Protected Medicine & Care Hub (`/m/:code`, `/care-card/:token`)
- **2nd-Factor Unlocked Patient Portal:** Uses 8-char Crockford links unlocked with a 4-digit PIN (last 4 digits of phone or birth year; 5-attempt lockout) revealing zero PHI pre-unlock.
- **Accessible 4-Page `BookFlip` & Audio Guide:** Organizes Cover, Slot Schedules (`Sunrise / Noon / Moon`), Labs/Follow-up (with `.ics` calendar export), and Safety Warnings with EN/HI/TE speech playback (collapsing cleanly to vertical scroll on phones `< 480px` or `prefers-reduced-motion`).
- **Scoped Pill Finder ("Which tablet is this?"):** Matches shape + colour **strictly against the patient's own active prescription** and safely flags multi-batch ambiguities.
- **Pictorial PNG / SVG Cards & Adherence Reminders:** Generates downloadable vector SVGs and rasterized PNGs (`card.svg`, `card.png`) via `@resvg/resvg-js` + dispatches IST quiet-hour (`21:00–07:00`) dose reminders and caregiver escalations.

---

## 6. Billing, End-to-End WhatsApp Outbox & Interoperability

### 6.1 Authoritative Billing Desk (`/billing`)
- Computes consultation fees, applied follow-up waivers, and dispensed medication/lab totals on the server (`GET /api/v1/clinical/bills/preview/:visitId`).
- Settles payments via Cash, Card, or itemized **UPI QR** / HMAC-signed PSP payment webhooks (`POST /api/v1/webhooks/payments` with `<= 5 min` replay protection) and generates 80mm thermal receipts.

### 6.2 End-to-End WhatsApp Journey & Outbox (`NotificationOutbox`, `/admin/outbox`)
- **Timestamped Patient Lifecycle Alerts:** Enqueues idempotent outbox updates across every transition (`BOOKING_OTP`, `BOOKED`, `REGISTERED`, `TRIAGED`, `WITH_DOCTOR`, `LAB_PENDING`, `DOCTOR_REVIEW`, `PHARMACY`, `MEDICINE_CARD`, `BILLING`, `COMPLETED`, `TRIAGE_BROADCAST`, `DOCTOR_BREAK`, `NO_SHOW`).
- **Pluggable Adapters & Outbox Inspector:** Supports `simulated`, `meta_whatsapp` (Cloud API v21.0 header-image payloads), `twilio` (Programmable Messaging & Voice TwiML), and custom `webhook` adapters, with exponential retry workers, Clinic-Edge LAN buffering, dry-run inspection, and live inbound WhatsApp/SMS/IVR webhook testing.

### 6.3 Healthcare Interoperability & DPDP Compliance (`/patients/:id`, `interop.controller.ts`)
- **FHIR R4 Bundle Export:** Exports structured Patient, Encounter, Observation, MedicationRequest, and MedicationDispense resources (`EXPORT` audit-logged).
- **ABHA Adapter & DPDP Rights:** Supports ABHA health ID linking (simulated/ABDM-ready), full machine-readable DPDP patient data export, and cryptographic anonymization / erasure preserving tamper-evident `AuditLog` hashes.

---

## 7. Governance, Live Demo Tooling, Observability & Security

### 7.1 Judge & Stakeholder Portals (`/simulation`, `/showcase`, `/architecture`, `/known-limits`)
- **Interactive End-to-End Simulator (`/simulation`):** Runs real backend workflows across all 8 OPD stages (Booking -> Reception -> Triage -> Doctor AI & 422 Safety Check -> Lab -> Pharmacy Kit & PNG Medicine Card -> Billing & Care Card -> Portals) with Play, Pause, Step, Prev, Repeat, Loop Repeat, `0.5x–4x` continuous pace control, live WhatsApp feed, and automatic `Stop & Clean` reset.
- **Read-Only Showcase (`/showcase`):** Paced component showcase that mutates zero database collections.
- **E2E Architecture View (`/architecture`):** Interactive hospital pipeline map and capability breakdown.
- **Known Limits Portal (`/known-limits`):** Transparent disclosure of prototype boundaries paired with live `/api/v1/health` status.

### 7.2 Clinic Admin, Insights & Pilot Reporting (`/admin/*`, `/insights`, `/pilot-report`)
- **<30-Minute Onboarding Wizard (`/admin/onboarding`):** 6-step setup (branches, languages & module feature flags, doctors & cabins, tariffs, CSV formulary import as `demo_unverified`, Lobby TV verification).
- **Insights & Impact Economics (`/insights`):** Multi-branch filter, Live Clinic vs Demo Seed telemetry switch, stage cycle times, ETA P80 accuracy (`>= 30` samples), Teach-Back & reminder adherence (`>= 10` samples), Voice vs Typed ROI, Priority-Gaming monitor (`> 30% P1/P2` or `>= 3` overrides), and modelled notification unit costs.
- **Pilot Report (`/pilot-report`):** Clinic baseline vs measured workflow savings & ROI calculator.
- **User RBAC, Feature Flags & SHA-256 Audit Verification (`/admin/users`, `/admin/settings`, `/admin/audit`):** Enforces 8 roles, hospital-level toggles (`turnTracker`, `kitWorkflow`, `ivrReminders`, `lobby3d`), follow-up scheduler triggers, and cryptographic `AuditLog` hash-chain verification (`GET /api/v1/admin/audit/verify`).

### 7.3 Hardening, Security & Error Clarity
- **At-Rest Field Encryption & Tenant Isolation:** AES-256-GCM encryption (`v1:iv:tag:ct`) on sensitive fields (`phone`, `abhaId`, caregiver phones), deterministic HMAC-SHA256 blind indexes, `hospitalId` multi-tenant query scoping, `httpOnly` JWT cookies + double-submit CSRF tokens, stateless Bearer JWT mode for mobile `/mobile`, Helmet headers, Express rate limiters, Brotli/Gzip compression, and structured JSON `404` (`API_ROUTE_NOT_FOUND`) + contextual web `NotFoundPage` (`Matter.js` Pill Jar Physics).
