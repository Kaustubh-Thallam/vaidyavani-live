# VaidyaVani

**Voice-first, paperless outpatient department (OPD) workflow application.**  
Capture patient data once by voice (or typing fallback) in **English, Hindi, or Telugu** across Reception, Triage, Doctor, Lab, Pharmacy, and Billing — backed by deterministic clinical safety rules, real-time Socket.IO queues, FHIR R4 export, signed bilingual Patient Care Cards, and append-only audit logging.

> **Disclaimer:** Decision support and reference implementation only. A clinician must approve every clinical decision. Seeded formulary drugs, dosages, and external SMS/UPI/ABHA adapters are synthetic/simulated for demonstration.

---

## Architecture

```mermaid
flowchart LR
  UI["React 18 + Vite + Tailwind + Framer Motion<br/>(apps/web)"] <-->|"Same-Origin Cookies + CSRF + Socket.IO"| API["Express 4 + Mongoose 8 + Socket.IO<br/>(apps/api)"]
  UI --- Shared["Zod Schemas & State Machine<br/>(packages/shared)"]
  API --- Shared
  API --> Rules["Deterministic Safety Rules Engine<br/>(Allergy, Dose, Interactions, Vitals, Lab, Stock)"]
  API --> AI["Voice & AI Pipeline<br/>(PII Redactor -> Rule or LLM + Zod + Fallback)"]
  API --> DB[("MongoDB")]
  API --> Interop["FHIR R4 Bundle · Signed Care Card · Simulated ABHA/SMS/UPI"]
```

---

## Quick Start

### Option A — One-Command Docker Compose (Zero API Keys, No `.env` Required)

```bash
docker compose up --build
```

- Starts MongoDB (`mongo:7`), waits for healthcheck, auto-seeds demo data (`AUTO_SEED_DEMO=true`), and opens **VaidyaVani** at **http://localhost:4000**.
- Unauthenticated Lobby TV Display: **http://localhost:4000/display?token=VV-DEMO-DISPLAY**
- No external OpenAI/Gemini API keys are required (`EXTRACTION_PROVIDER=rule`, `SPEECH_PROVIDER=browser`, simulated ABHA/SMS/UPI adapters).

### Option B — Local Development

### Prerequisites
- **Node.js** `>= 20` (tested on v22)
- **pnpm** (`corepack enable` or `npm i -g pnpm`)
- **MongoDB** running locally (`mongodb://localhost:27017`) **or** via Docker (`docker compose up -d mongo`)

### 1. Install dependencies & configure `.env`

```bash
pnpm install
cp .env.example .env
```

*(Note on Windows pnpm: if build scripts prompt for approval, run `pnpm approve-builds` for `bcrypt` and `esbuild`.)*

### 2. Start MongoDB & build shared contracts

```bash
docker compose up -d mongo   # skip if local MongoDB is already running on 27017
pnpm --filter @vaidyavani/shared build
```

### 3. Seed demo hospital, users, 40 drugs & 25 synthetic visits

```bash
pnpm seed
```

### 4. Run development servers

```bash
pnpm dev
```

- **Web App**: http://localhost:5173
- **API & Health**: http://localhost:4000/api/v1/health
- **OpenAPI Docs**: http://localhost:4000/api/docs

---

## Demo Accounts (Non-Production Only)

Password for all seeded accounts: **`Demo@1234`** (also clickable directly on the `/login` demo panel).

| Role | Email | Primary Desk |
| --- | --- | --- |
| Admin | `admin@demo.vaidyavani` | Overview, Insights, Pilot Report, Users, Settings, Audit |
| Receptionist | `reception@demo.vaidyavani` | Reception intake, consent, token QR, Care Card |
| Nurse | `nurse@demo.vaidyavani` | Triage vitals & automatic priority computation |
| Doctor | `doctor@demo.vaidyavani` | Consultation, prescriptions, safety overrides, lab review |
| Lab Technician | `lab@demo.vaidyavani` | Ordered lab results & critical flagging |
| Pharmacist | `pharmacy@demo.vaidyavani` | Dispensing, stock checks, counselling Care Card |
| Billing Clerk | `billing@demo.vaidyavani` | Itemized billing & simulated UPI QR settlement |

---

## Environment Variables

See [`.env.example`](.env.example) for the complete reference:

- `MONGODB_URI`: MongoDB connection string (default `mongodb://localhost:27017/vaidyavani`)
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET`: signing secrets (min 16+ chars in dev; strong random strings in prod)
- `SPEECH_PROVIDER`: `browser` (default zero-key Chrome/Edge Web Speech API) or `server` (Whisper/OpenAI/Gemini via `MediaRecorder`)
- `EXTRACTION_PROVIDER`: `rule` (default zero-key EN/HI/TE parser) or `llm` (requires `LLM_API_KEY`, selects `LLM_PROVIDER=gemini|openai` and optional `LLM_MODEL` / `AI_API_URL`)

---

## Testing & Verification

```bash
# Build shared types
pnpm --filter @vaidyavani/shared build

# API unit & integration tests (Vitest + Supertest)
pnpm test:api

# End-to-end Playwright + axe accessibility tests (ensure MongoDB, API, and Web are running)
pnpm exec playwright test

# Full production build (shared + api + web)
pnpm build
```

---

## Documentation Index

- [Architecture Overview](docs/architecture.md)
- [Voice & AI Pipeline](docs/ai-pipeline.md)
- [FHIR R4 Mapping](docs/fhir-mapping.md)
- [Privacy, Security & DPDP/ABDM Notes](docs/privacy-and-compliance.md)
- [Deployment Guide](docs/deployment.md)
- [Roadmap](docs/roadmap.md)

