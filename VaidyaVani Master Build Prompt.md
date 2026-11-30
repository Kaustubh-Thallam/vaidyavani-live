# VaidyaVani: Master Build Prompt

**How to use this document**

1. Paste everything between "BEGIN PROMPT" and "END PROMPT" into your tool as the first message. In Claude Code, also save it in the project root as `SPEC.md` and add one line to `CLAUDE.md`: "Read SPEC.md before every task."
2. Do not ask for the whole product in one go. Section 22 gives the build phases. After the master prompt, send "Execute Phase 1", review, then continue.
3. Run the app yourself after every phase. If something is broken, paste the exact error back.

---

## BEGIN PROMPT

# ROLE AND WORKING MODE

You are a senior product engineer, UI/UX designer and solution architect building **VaidyaVani**, a production-quality, voice-first, paperless workflow application for hospital outpatient departments. Your output will be judged as a real product, not a demo.

Working rules:

- First produce a short plan (architecture, folder structure, phase order). Then build phase by phase. After each phase, run the app and the tests, fix failures, and give a short summary of what works and what is next.
- No placeholder text, no lorem ipsum, no dead buttons, no TODO comments left in delivered code, no mock features presented as real. Where something is simulated (for example WhatsApp delivery), label it clearly in the UI and code as a simulated adapter.
- Every screen must have loading, empty, error and success states.
- Ask me at most 3 questions in total, and only if you are truly blocked. Otherwise make a sensible decision, state it in one line, and continue.
- Use only synthetic patient data. Never claim clinical accuracy. Show a visible "Decision support only. A clinician must approve." notice where clinical content appears.

# 1. PRODUCT

**One line:** every desk in a hospital (reception, nurse, doctor, lab, pharmacy, billing) runs by voice, so patient data is captured once and never retyped.

**Core principle:** AI proposes, a named human approves, every approval is logged.

**Users:** receptionist, nurse, doctor, lab technician, pharmacist, billing clerk, hospital administrator, patient and family.

**Positioning:** Eka Care documents the doctor's consultation. VaidyaVani runs every desk by voice and hands one approved record through the whole visit. It exports FHIR so it can sit beside an HMIS.

**Success measures the product must be able to report from its own data:** time per patient at each desk, number of fields filled by voice versus typed, number of AI fields corrected by staff, safety flags caught, queue waiting time.

# 2. TECH STACK (use exactly this unless blocked)

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, React Router, TanStack Query, Zustand for local UI state, Zod for validation, Lucide icons.
- **Backend:** Node.js, TypeScript, Express, Zod validation, Socket.IO for realtime queues, JWT auth (access plus refresh tokens in httpOnly cookies), bcrypt, helmet, rate limiting.
- **Database:** MongoDB with Mongoose. The document model suits FHIR-shaped records. The audit log collection is append-only (no update or delete routes).
- **AI and speech:** provider-agnostic adapters behind interfaces (section 7). Configuration through `.env`.
- **Testing:** Vitest for unit tests, Supertest for API tests, Playwright for end-to-end tests.
- **Dev experience:** pnpm workspaces monorepo (`apps/web`, `apps/api`, `packages/shared`), ESLint, Prettier, `docker-compose.yml` for MongoDB, one command to run everything (`pnpm dev`), one command to seed (`pnpm seed`), a thorough `README.md`.

# 3. REPOSITORY STRUCTURE

```
vaidyavani/
  apps/web/src/{pages,components,features,hooks,lib,styles}
  apps/api/src/{routes,controllers,services,models,middleware,sockets,ai,rules,seed}
  packages/shared/src/{schemas,types,constants}   # Zod schemas shared by web and api
  e2e/  docs/  docker-compose.yml  .env.example  README.md
```

# 4. DATA MODEL

Define Mongoose models and shared Zod schemas for:

- **Hospital** (name, settings, languages enabled, consultation fee).
- **User** (name, email, passwordHash, role, hospitalId, active, lastLoginAt).
- **Patient** (token, name, age, sex, phone, preferredLanguage, allergies\[\], consent {givenAt, method, version}, abhaId optional).
- **Visit** (patientId, hospitalId, state, priority, complaint, timestamps per state, assigned doctor).
- **Vitals** (visitId, systolic, diastolic, pulse, weightKg, temperatureF, spo2, recordedBy, source voice|typed).
- **Consultation** (visitId, complaint, diagnosis, medications\[{drugCode, name, doseMg, frequency, days, instructions}\], labOrders\[\], followUpDays, approvedBy, approvedAt).
- **LabResult** (visitId, test, value, unit, refLow, refHigh, flag, recordedBy).
- **Dispense** (visitId, items\[{drugCode, qty}\], dispensedBy, at).
- **Bill** (visitId, items\[\], total, status, paymentMethod, paidAt).
- **Drug** (code, name, class, maxSingleDoseMg, maxDailyDoseMg, allergyClasses\[\], interactions\[\], stock, reorderLevel, unitPrice).
- **VoiceEvent** (visitId, desk, transcript, extractedJson, confidenceByField, editedFields\[\], finalJson, latencyMs, provider).
- **AuditLog** (actorId, role, action, entityType, entityId, before, after, ip, at).
- **Notification** (target role or user, type, message, readAt).

Every write to Visit, Consultation, Dispense and Bill creates an AuditLog entry.

# 5. VISIT STATE MACHINE

`REGISTERED -> TRIAGED -> WITH_DOCTOR -> LAB_PENDING -> DOCTOR_REVIEW -> PHARMACY -> BILLING -> COMPLETED`

- Transitions happen only through a confirmed action by a user whose role allows it. Reject illegal transitions on the server with a clear error.
- If the doctor orders no tests, skip the lab states.
- Each transition emits a Socket.IO event so the next desk's queue updates live without refresh, with a short highlight animation on the new patient.
- Priority: compute CRITICAL, URGENT or ROUTINE from vitals (rules in section 8). The doctor queue sorts by priority, then waiting time.

# 6. ROLES AND PERMISSIONS (RBAC, enforced on the server)

| Role | Can do |
| --- | --- |
| Admin | Manage users, hospital settings, drug stock, view all analytics and audit logs |
| Receptionist | Register patients, record consent, view the registration queue |
| Nurse | Record vitals, view the triage queue |
| Doctor | Dictate and approve consultations, review lab results, view own queue |
| Lab technician | Enter results for ordered tests |
| Pharmacist | Dispense, manage stock levels |
| Billing | View and settle bills |
| Patient (read-only link) | Open their own care card through a signed, expiring link |

The UI hides what a role cannot do. The server enforces it independently.

# 7. VOICE AND AI PIPELINE (the core of the product)

**Capture:** a push-to-talk component used on every desk. Tap or hold the space bar to talk. Show a live waveform, a live transcript, and a clear state (idle, listening, processing, needs review, error). Language selector: English, Hindi, Telugu. Always provide a typing fallback in the same field.

**Speech-to-text adapters (`SpeechProvider` interface):**

1. `BrowserSpeechProvider` using the Web Speech API (works in Chrome and Edge, no key needed).
2. `ServerSpeechProvider` that records audio and sends it to a configurable speech-to-text endpoint (a Whisper-compatible API or a Gemini or OpenAI audio model, chosen by env variable). Select automatically with fallback if the first fails.

**Extraction adapters (`ExtractionProvider` interface):**

1. `LlmExtractionProvider`: one call per desk. The system prompt contains the desk's exact JSON schema and instructions: extract only what was said, never invent values, return `null` for anything not stated, return a `confidence` from 0 to 1 per field, understand mixed Hindi, Telugu and English (for example "teen din se bukhar hai" means fever for 3 days), and normalise units and frequencies (OD, BD, TDS). The output is validated with Zod. On invalid output, retry once, then fall back.
2. `RuleExtractionProvider`: deterministic regex and dictionary parsing so the app still works with no API key and offline. This is the default in demo mode.

**Per-desk schemas:**

- Reception: name, age, sex, complaint, allergies, preferred language, phone.
- Triage: systolic, diastolic, pulse, weight, temperature, SpO2.
- Doctor: complaint, diagnosis, medications\[\], labOrders\[\], followUpDays. Support commands: "remove X", "change X to N mg", "add X".
- Lab: test, value (per ordered test).
- Pharmacy: dispensed items ("dispense all", or by name).
- Billing: patient consent to the bill and payment method.

**Human-in-the-loop UX (mandatory):**

- AI-filled fields appear in the form with an animated fill and a confidence indicator (high, medium, low). Low-confidence fields are highlighted and must be reviewed before confirming.
- Every field is editable. Record which fields the user edited in `VoiceEvent.editedFields`.
- Confirmation by button, by keyboard (Enter), or by voice ("confirm").
- Voice commands: "confirm", "cancel", "undo", "next patient", "go to \<desk>".
- Show an undo toast for 10 seconds after every confirmation.

# 8. SAFETY RULES ENGINE (deterministic, not AI)

Implement in `apps/api/src/rules` as pure functions with full unit tests. The AI never makes safety decisions.

- **Allergy:** block a medication that matches a recorded allergy or its class (for example amoxicillin versus penicillin).
- **Dose:** block a single dose above the drug's max single dose; warn when the daily total exceeds the max daily dose.
- **Interactions:** warn on a seeded list of known interacting pairs.
- **Duplicates:** warn on a possible duplicate patient (same name and phone or age) at registration, with a merge or continue choice.
- **Vitals priority:** CRITICAL if systolic >= 180 or < 90, pulse > 120 or < 40, temperature >= 103 F, SpO2 < 90. URGENT for systolic >= 140 or diastolic >= 90, temperature >= 100.4 F, pulse > 100, SpO2 < 94. Otherwise ROUTINE.
- **Lab flags:** compare each result with the reference range; flag high, low or critical; notify the doctor.
- **Number confusion:** warn when a spoken number is implausible (for example weight 620 kg, temperature 9.9).
- **Stock:** block dispensing more than the available stock; raise a reorder notification below the reorder level.
- A blocked action cannot be approved until the cause is removed or an authorised override with a typed reason is recorded in the audit log.
- Seed the Drug collection with about 40 common drugs and clearly label the data "demo data, verify before clinical use".

# 9. PAGES AND SCREENS (build every one)

1. **Sign-in:** email and password, role-based redirect, clear error states, a "demo accounts" panel in demo mode.
2. **Overview (home):** greeting, today's counts, live pipeline board (columns per visit state, patient cards move with animation), priority badges, notifications bell, quick start for the user's own desk.
3. **Reception:** voice or typed registration, duplicate check, consent capture (consent text, language, timestamp), token generation, a printable and shareable token, simulated SMS adapter.
4. **Triage:** queue list, vitals by voice, live range indicators on each field, automatic priority badge, send to doctor.
5. **Doctor workspace:** three-column layout. Left, the queue with priority. Centre, the voice console and the draft case sheet. Right, patient context (vitals, allergies, past visits, lab results) and live safety checks. The Approve button signs and locks the consultation.
6. **Lab:** worklist of ordered tests, voice result entry, reference-range indicators, abnormal highlighting, send results to the doctor for review.
7. **Doctor review:** after results, the same workspace opens with results pinned and the prescription editable by voice.
8. **Pharmacy:** prescription to dispense, per-item stock status, dispense by voice or tap, counselling card preview, stock table with reorder alerts.
9. **Billing:** auto-assembled itemised bill, patient confirmation, UPI payment link and QR (simulated payment), receipt, completion animation.
10. **Patient care card (public signed link):** large type, language switcher (English, Hindi, Telugu), pictorial medicine schedule (morning, noon, night icons), audio playback in the chosen language, teach-back question with feedback, follow-up date, add-to-calendar file, share with family.
11. **Admin, Insights:** real metrics from the database. Average time per desk, patients per hour, voice-filled versus typed fields, AI correction rate, safety flags caught, queue wait times, stock health. Date range filter, charts, export to CSV.
12. **Admin, Users and settings:** create and deactivate users, assign roles, hospital settings (fee, languages, drug list).
13. **Admin, Audit log:** searchable, filterable, read-only, with before and after diffs.
14. **Patient record:** timeline of one patient's visits, FHIR bundle viewer and a download button (JSON).
15. **Guided demo mode:** a button that plays a full visit automatically on the real UI (types, speaks transcript, confirms, moves desks), with a progress indicator and a skip button. Also a "Reset demo data" action.
16. **Not found, forbidden and error pages.**

# 10. REALTIME AND OFFLINE

- Socket.IO rooms per hospital and per desk. Queue counts and patient cards update live.
- Detect network loss. Show a clear "Offline" banner, queue confirmed actions locally, retry with backoff, and sync when back online. If the speech provider fails, fall back to typing without losing the draft.

# 11. INTEROPERABILITY

- Export each visit as a FHIR R4 Bundle: Patient, Encounter, Observation (vitals with LOINC codes, lab results), Condition, MedicationRequest, and a Consent resource. Provide `GET /api/v1/visits/:id/fhir`.
- Include an ABHA linking adapter with a clear simulated implementation and an interface so a real one can be added later.
- Document the mapping in `docs/fhir-mapping.md`. State honestly that the bundle is not validated against ABDM profiles.

# 12. SECURITY AND PRIVACY

- Passwords hashed with bcrypt, httpOnly secure cookies, CSRF protection, helmet, rate limits on auth and AI routes, input validation with Zod on every route, no secrets in the client.
- Role-check middleware on every route. Hospital-level data isolation on every query.
- Do not send patient names or phone numbers to the AI provider. Send only the transcript and schema, and redact obvious identifiers where possible.
- Consent is recorded at registration and shown on the patient record. Provide a data export and a delete-patient workflow for the admin, logged in the audit trail.
- Write `docs/privacy-and-compliance.md` covering data flow, what is stored, retention, and the intended alignment with India's DPDP Act and ABDM. Do not claim certification.

# 13. DESIGN SYSTEM

**Style:** calm, confident, editorial healthcare. It should look like a premium product, not a template.

**Tokens (light):** background cream `#FFFCE8`, ink `#17201D`, primary deep green `#0B4F44`, lilac `#E9D5FF`, coral `#FF6B4A`, amber `#FFB547`, card white, border `#E8E2C4`. Provide a full dark theme with matching tokens, following the system setting and a manual toggle. Semantic colours for success, warning, danger and info with AA contrast.

**Typography:** Fraunces for headlines and big numbers, Inter for interface text. A defined scale (12, 14, 16, 20, 28, 44, 72). Sentence case everywhere.

**Shape and depth:** large radii (18 to 26 px) on cards, pill navigation, soft layered shadows, a glass top bar, a subtle animated gradient background on the Overview and Sign-in only.

**Motion (purposeful, never decorative):**

- Page transitions with the View Transitions API, falling back to a fade and slide.
- Fields fill with a short highlight sweep when AI populates them.
- Patient cards glide between pipeline columns with layout animation.
- The mic button has a pulsing ring and a live waveform while listening.
- Numbers count up on dashboards. Charts draw in on first view.
- Success moments (visit completed) get a restrained celebration.
- Respect `prefers-reduced-motion` by disabling all non-essential motion.

**Components to build as a reusable library:** Button, IconButton, Input, Select, Textarea, Tabs, Chip, Badge, Card, Modal, Drawer, Toast with undo, Tooltip, Skeleton, EmptyState, ErrorState, DataTable (sort, filter, paginate), Stat card, Chart wrappers, Timeline, Stepper, MicButton, Waveform, ConfidenceMeter, FieldRow (AI-filled, editable), FlagBanner, QueueCard, LanguageSwitcher, CommandPalette.

**Command palette:** press Ctrl or Cmd plus K to jump to any desk, patient or action.

**Accessibility:** WCAG 2.2 AA, full keyboard navigation, visible focus rings, ARIA labels and live regions for voice and toast states, minimum 44 px touch targets, no information by colour alone. Large-type mode for the patient card.

**Responsive:** desktop first for desks, fully usable on tablets, patient care card and Overview excellent on phones.

# 14. MICROCOPY

Sentence case, plain verbs, specific buttons ("Approve and send to lab", not "Submit"). Errors say what happened and what to do next. Empty states invite the next action. Keep the same name for an action throughout the flow.

# 15. EDGE CASES TO HANDLE

Speech not supported or permission denied, background noise and empty transcript, partial or wrong extraction, two patients with the same name, doctor changes a prescription after lab results, allergy added after prescribing, out-of-stock medicine with a substitute suggestion, patient leaves before billing (mark as abandoned), session expiry during a draft (preserve the draft), double-click on confirm, simultaneous edits by two users (optimistic locking with a clear conflict message), slow or failed AI call (timeout, fallback, no lost data).

# 16. SEED DATA AND DEMO MODE

Seed one hospital, seven demo users (one per role) with documented demo passwords, 40 drugs, and 25 synthetic patients across all visit states with realistic names, complaints, vitals and history in English, Hindi and Telugu. Provide the guided demo (section 9, item 15) and the reset command.

# 17. IMPACT INSTRUMENTATION

- Record a timestamp on every state change and every voice event.
- Insights computes real averages. Where a number cannot be measured yet, show "Needs more data" and never invent a figure.
- Add a "Pilot report" page that compares measured desk times against a baseline the admin enters (for example the paper-based time measured with a stopwatch), and shows the difference with the sample size.
- Export the pilot report as a printable page.

# 18. API

RESTful with a consistent error format `{error: {code, message, details}}`, pagination, filtering, and OpenAPI documentation served at `/api/docs`. Version the API under `/api/v1`.

# 19. TESTING (required)

- Unit tests: rules engine (every rule, including edge values), extraction fixtures (at least 15 English, 15 Hindi-English and 10 Telugu-English utterances with expected JSON), state machine transitions, FHIR mapping.
- API tests: auth, RBAC denial for every role on every protected route, audit log creation.
- End-to-end (Playwright): full visit from registration to completed bill, allergy block, critical-priority ordering, offline then sync, role redirects.
- Run an accessibility check on key pages. Fix all critical issues.

# 20. DOCUMENTATION

`README.md` (setup in under 5 minutes, env variables, demo accounts, architecture diagram in Mermaid, screenshots), `docs/architecture.md`, `docs/ai-pipeline.md`, `docs/privacy-and-compliance.md`, `docs/fhir-mapping.md`, `docs/roadmap.md` (inpatient, offline PWA, WhatsApp, ABHA, HMIS integrations).

# 21. DEPLOYMENT

Provide Dockerfiles and a production build. Environment-based config, a health check endpoint, structured logging, an error tracking hook, and a one-page deployment guide for a free-tier host plus MongoDB Atlas.

# 22. BUILD PHASES (stop and report after each)

- **Phase 1, foundation:** monorepo, shared schemas, models, auth, RBAC, design system tokens and component library, app shell, sign-in, seed data. Done when each role can sign in and sees its own navigation.
- **Phase 2, core flow:** state machine, all six desks with typed input and rule-based extraction, live queues, safety rules engine with tests. Done when a visit completes end to end.
- **Phase 3, voice and AI:** push-to-talk, both speech adapters, LLM extraction with fallback, confidence UI, voice commands, undo. Done when every desk works by voice in all three languages with a key and with no key.
- **Phase 4, patient and interoperability:** care card, audio playback, teach-back, signed links, FHIR export, ABHA and WhatsApp simulated adapters.
- **Phase 5, admin and impact:** Insights, Pilot report, users, settings, audit log, command palette.
- **Phase 6, polish and proof:** motion pass, accessibility pass, offline mode, guided demo, edge cases, Playwright tests, documentation, deployment files.

# 23. DEFINITION OF DONE

All phases complete, all tests passing, `pnpm dev` and `pnpm seed` work from a clean clone, the guided demo runs without errors, no console errors on any page, no placeholder content, Lighthouse accessibility above 90 on key pages, and the README lets a stranger run the app in under five minutes. Finish with a final report listing what is real, what is simulated, known limitations, and the next three improvements.

## END PROMPT

---

## Tips for each tool

- **Claude Code:** keep this as `SPEC.md`, ask it to plan first, and run one phase per session. Commit after each phase so you can roll back.
- **Gemini-based tools and Google Antigravity:** paste the master prompt once, then send each phase as its own task. If the output is cut off, ask it to continue from the last file.
- **All tools:** if a phase goes wrong, do not restart. Paste the exact error and ask for a targeted fix.

**Phase kickoff messages**

- "Read the spec. Give me the plan, folder structure and risks. Then execute Phase 1."
- "Phase 1 is accepted. Execute Phase 2. Run the tests before reporting."
- Repeat for phases 3 to 6.

**Honest warning:** no tool will deliver all of this perfectly in one pass. Expect to iterate on Phases 3 and 6 the most, because speech accuracy and polish need real testing with your own voice and devices.
