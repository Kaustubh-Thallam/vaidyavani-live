# VaidyaVani Regulatory, Privacy & Standards Notes (India)

> [!CAUTION]
> **Explicit Non-Certification Notice:** VaidyaVani is an engineering reference and pilot outpatient platform. It is **NOT certified, cleared, or accredited** under India's **DPDP Act (2023)** audit rules, **ABDM (NHA M1–M3)** sandbox/production accreditation, or **CDSCO Medical Device Rules (2017)**. All compliance mappings below describe technical alignment and remaining certification prerequisites.

---

## 1. India Digital Personal Data Protection (DPDP) Act Alignment

| Principle | Implemented Engineering Control | Remaining Steps Before Formal Production Audit |
|---|---|---|
| **Notice & Granular Consent** | Separate, timestamped, versioned consent records (`consent`, `consents.clinical`, `notifications`, `caregiverSharing`, `voiceReminders`) captured at Reception ([schemas/index.ts](../packages/shared/src/schemas/index.ts), `ReceptionPage.tsx`) | Legal review of clinic-specific vernacular consent notice phrasing per hospital entity |
| **Purpose Limitation & Data Minimization** | Non-PII Waiting Room TV (`/display`), non-PII Turn Tracker (`/t/<code>`, OP + initials + cabin only), PII redaction (`[PHONE]`, `[ABHA]`, `[PATIENT]`) before external LLM extraction ([pii-redactor.ts](../apps/api/src/ai/pii-redactor.ts)) | Data Processing Agreement (DPA) execution with any external LLM/messaging sub-processor |
| **Security Safeguards (At Rest & Logs)** | `AES-256-GCM` (`v1:iv:tag:ct`) field encryption on `name`, `phone`, `caregiver.name`, `caregiver.phone`, `abhaId` with deterministic `HMAC-SHA256` blind indexes ([pii-crypto.ts](../apps/api/src/services/pii-crypto.ts)); Pino log redaction ([logger.ts](../apps/api/src/config/logger.ts)) | Disable `ALLOW_DEMO_SECRETS=true`, attach cloud KMS/HSM to `KeyProvider`, and schedule periodic key rotation |
| **Principal Rights (Access & Erasure)** | Admin DPDP JSON export (`GET /api/v1/patients/:id/export`) and DPDP erasure (`DELETE /api/v1/patients/:id`) anonymizing ciphertext fields and clearing blind-index tokens while keeping SHA-256 `AuditLog` hash verification intact ([interop.test.ts](../apps/api/tests/interop.test.ts), [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts)) | Automated retention-expiry purge job aligned to Indian EHR clinical retention statutory rules (minimum statutory record retention vs DPDP erasure exceptions) |
| **Breach Telemetry & Monitoring** | Tamper-evident `AuditLog` SHA-256 chain (`verifyAuditChain`) and priority-gaming/override monitor ([security-monitor.ts](../apps/api/src/services/security-monitor.ts)) | External WORM audit log replication & SOC alerting integration |

---

## 2. ABDM (Ayushman Bharat Digital Mission) & HL7 FHIR R4 Scope

- **What Exists Today:**
  - `GET /api/v1/visits/:id/fhir` builds an HL7 FHIR R4 `Bundle` mapping `Patient`, `Encounter`, `Observation` (LOINC-coded vitals & lab results), `MedicationRequest`, and `Consent` ([fhir.ts](../apps/api/src/services/fhir.ts), [fhir-mapping.md](./fhir-mapping.md)).
  - `POST /api/v1/patients/:id/abha` links an ABHA ID through `ABHA_PROVIDER=simulated` (or configurable `AbdmHttpAdapter` in [adapters.ts](../apps/api/src/services/adapters.ts)).
- **What Has NOT Been Done:**
  - Official NHA **ABDM M1 / M2 / M3** sandbox testing and functional certification.
  - Automated validation of emitted Bundles against NRCES **HL7 FHIR India profiles** (`IG`) via HAPI FHIR validator.
  - Production **WASA (Web Application Security Assessment)** required by NHA prior to Health Information User / Health Information Provider (HIU/HIP) gateway whitelisting.

---

## 3. CDSCO Medical Device Rules (2017) & Clinical Software Boundaries

Under India's CDSCO risk classification for Software as a Medical Device (SaMD):

1. **Boundary Maintained by Design:**
   - VaidyaVani **must remain an administrative OPD workflow + deterministic formulary reference tool**, never an autonomous diagnostic or treatment engine.
   - All safety rules (`allergy`, `interaction`, `adult dose`, `pediatric mg/kg`, `minAgeYears`, `deprecated`) run transparent threshold checks against hospital-curated `Drug` documents and **always leave final clinical decision authority with a named licensed doctor or pharmacist**.
   - Patient warnings and meal instructions are fixed deterministic templates reviewed by clinicians—never autonomous AI medical advice.
2. **If Future Diagnostic ML/AI Is Added:**
   - Autonomous triage classification or diagnostic risk scoring that replaces rather than assists clinical judgement would trigger CDSCO SaMD classification review (typically Class B/C depending on clinical risk) and clinical validation trials.

---

## 4. Telecom, Messaging & Telemedicine Operational Requirements

- **TRAI DLT Compliance (India SMS):** Production hospitals switching from `MESSAGING_PROVIDER=simulated` to Twilio/MSG91/webhook adapters must register their Entity ID, 6-char Header (`MESSAGING_SENDER_ID`), and `DLT-VV-*` templates on an approved Indian DLT portal before sending SMS.
- **Quiet Hours & Opt-Out:** Automated dose reminders enforce `Asia/Kolkata` (`21:00–07:00`, bedtime `22:00` cap) and immediate `STOP` keyword opt-out ([dose-reminder-scheduler.ts](../apps/api/src/services/dose-reminder-scheduler.ts), [webhook.controller.ts](../apps/api/src/controllers/webhook.controller.ts)).
- **Public Link Security:** Short URLs (`/t/<code>`, `/m/<code>`) carry 40-bit Crockford Base32 tokens; medical details behind `/m/<code>` require 2nd-factor unlock (`phone last 4` or explicit `birthYear`) plus per-token brute-force lockouts.

---

## 5. Summary: What VaidyaVani Is & Is Not

- **IS:** A working, tested, voice-first OPD workflow + patient turn/adherence architecture with explicit human-in-the-loop approvals, blind-indexed encryption, FHIR R4 export, and honest runtime limits.
- **IS NOT:** A certified medical device, ABDM-accredited HIP/HIU, or formally audited DPDP deployment out of the box.
