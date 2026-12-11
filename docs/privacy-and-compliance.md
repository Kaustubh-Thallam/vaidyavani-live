# Privacy, Security & Compliance Architecture

> **Important Notice:** VaidyaVani is a reference outpatient platform designed around India's Digital Personal Data Protection (DPDP) Act principles and ABDM data-sharing patterns, **but is NOT certified for DPDP compliance, ABDM M1–M3 production accreditation, or CDSCO clinical certification** ([regulatory-notes.md](./regulatory-notes.md)).

---

## 1. Blind-Indexed Field-Level PII Encryption at Rest

Implemented in [pii-crypto.ts](../apps/api/src/services/pii-crypto.ts) and [Patient.ts](../apps/api/src/models/Patient.ts):

- **Ciphertext Envelope:** Patient `name`, `phone`, `caregiver.name`, `caregiver.phone`, and `abhaId` are encrypted before MongoDB persistence using versioned **`AES-256-GCM`** (`v1:<iv_base64>:<tag_base64>:<ciphertext_base64>`) with random 96-bit IVs and authenticated tags.
- **Deterministic Blind Indexes (`HMAC-SHA256`):**
  - `phoneHash` / `caregiverPhoneHash`: normalized 10-digit last-10 HMAC digest for exact duplicate detection, returning-patient phone matching, `STOP`/`"1"` SMS webhook lookup, and IVR missed-call matching ([patient.controller.ts](../apps/api/src/controllers/patient.controller.ts), [webhook.controller.ts](../apps/api/src/controllers/webhook.controller.ts)).
  - `phoneLast4Hash` / `caregiverPhoneLast4Hash`: last-4-digit HMAC lookup index.
  - `nameTokens`: normalized lowercase prefix n-gram (`>= 2` char substrings) HMAC array supporting returning-patient name prefix search (`GET /api/v1/patients/lookup?q=`) without exposing plaintext names in MongoDB indexes or queries.
- **Key Provider Abstraction:** `KeyProvider` interface ships with `EnvKeyProvider` (`PII_ENCRYPTION_KEY`, `PII_HMAC_KEY`). Non-production / local `docker compose up --build` uses an explicit `ALLOW_DEMO_SECRETS=true` fallback; production systems must enforce `ALLOW_DEMO_SECRETS=false` and inject 32-byte keys or a KMS-backed `KeyProvider`.

---

## 2. Transport, Sessions, Multi-Tenancy & Public Links

- **Auth & Clinic-Edge Cookies:** JWT `access_token` (`15m`) + `refresh_token` (`7d`) stored in `httpOnly`, `sameSite=strict` cookies, paired with double-submit CSRF tokens (`X-CSRF-Token`). `cookie.secure` enables only under HTTPS (`shouldUseSecureCookies` in [env.ts](../apps/api/src/config/env.ts)), allowing `CLINIC_EDGE_MODE=true` clinics to run safely over private LAN HTTP (`192.168.x.x` / `.local`, validated by `isClinicLanOrigin` in [sockets/index.ts](../apps/api/src/sockets/index.ts)).
- **Strict Tenant Isolation:** Every query across visits, vitals, consultations, lab results, pharmacy, billing, outbox, metrics, and multi-branch filtering enforces `hospitalId` from the verified JWT session (`req.user.hospitalId`), denying cross-tenant ObjectIds with `404`.
- **Public URL Bounds (`/t/<code>`, `/m/<code>`, `/display`):**
  - Both `/t/<code>` (Turn Tracker) and `/m/<code>` (Medicine Hub) use 8-character Crockford Base32 tokens (`40 bits` entropy), IP rate limiting, and clinic-day / course expiry.
  - `/t/<code>` exposes strictly zero clinical data (short `OP` token, initials, cabin, ETA window).
  - `/m/<code>` enforces a 2nd-factor PIN check (`last 4 digits` of patient/caregiver phone or `birthYear`) with temporary lockout after consecutive wrong attempts.
  - Waiting Display (`/display?token=...`) requires staff auth OR clinic `displayToken` and strips medical conditions and full names (`formatNameInitials`).

---

## 3. Webhook Security, Priority-Gaming Monitor & Logging

- **HMAC + Timestamp Replay Guard:** Messaging and payment webhooks validate raw-body `HMAC-SHA256` signatures (`crypto.timingSafeEqual`), reject stale timestamps outside `WEBHOOK_REPLAY_WINDOW_SEC` (`300s`), and reject replayed payloads (`REPLAY_DETECTED`) in [webhook.controller.ts](../apps/api/src/controllers/webhook.controller.ts).
- **Priority-Gaming & Override Monitor:** [security-monitor.ts](../apps/api/src/services/security-monitor.ts) automatically detects clinicians upgrading `> 30%` of `>= 10` visits to `P1/P2` within `24h` (`PRIORITY_GAMING_SPIKE`) or logging `>= 3` clinical overrides in an `8h` shift (`EXCESSIVE_SAFETY_OVERRIDES`), raising admin notifications and surfacing alerts on `InsightsPage` and `AdminSettingsPage`.
- **Structured Log & LLM Redaction:**
  - [logger.ts](../apps/api/src/config/logger.ts) uses `pino` with `X-Request-Id` correlation ([request-context.ts](../apps/api/src/middleware/request-context.ts)) and redacts cookies, auth headers, passwords, `phone`, `abhaId`, `recipientPhone`, `patientName`, and `caregiverPhone`.
  - [pii-redactor.ts](../apps/api/src/ai/pii-redactor.ts) strips names, phone numbers, and ABHA IDs (`[PATIENT]`, `[PHONE]`, `[ABHA]`) before any external `LLM_PROVIDER` API call.

---

## 4. Consent, DPDP Export/Erasure & Audit Integrity

- **Consent Lifecycle:** Explicit intake consents (`clinical`, `notifications`, `caregiverSharing`, `voiceReminders`) + instant SMS `STOP` opt-out.
- **DPDP Export & Erasure:**
  - `GET /api/v1/patients/:id/export` writes an `EXPORT` audit event and returns complete hospital records.
  - `DELETE /api/v1/patients/:id` replaces encrypted PII with `[ERASED]` / anonymized placeholders and clears `phoneHash`, `phoneLast4Hash`, `caregiverPhoneHash`, and `nameTokens` so erased records can never match future lookups.
  - Because `AuditLog` entries store only ObjectIds, `uhid`, tokens, and anonymized initials (never plaintext names or phones), DPDP erasure preserves the per-hospital **SHA-256 `seq` / `prevHash` / `entryHash` audit chain** intact ([audit.ts](../apps/api/src/services/audit.ts), verified in [phase5-hardening.test.ts](../apps/api/tests/phase5-hardening.test.ts)).
- **Transaction Scope:** [db-transaction.ts](../apps/api/src/utils/db-transaction.ts) runs multi-document ACID ClientSession transactions when backed by a MongoDB replica set / `mongos`, seamlessly falling back to optimistic `version` locking and atomic `findOneAndUpdate` on single-node standalone MongoDB.
