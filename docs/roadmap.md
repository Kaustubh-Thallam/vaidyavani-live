# VaidyaVani — Product & Engineering Roadmap

1. **Inpatient & Bed Management (IPD)**
   - Extend `VisitState` with `ADMITTED`, `WARD_ROUND`, and `DISCHARGE_SUMMARY` transitions.
   - Add nursing medication administration records (MAR) and shift handoff voice briefs.

2. **Full Offline-First PWA & Conflict UI**
   - Add Workbox service-worker asset caching and manifest for installable tablet use in low-connectivity clinics.
   - Surface a dedicated field-level merge dialog when `409 VERSION_CONFLICT` occurs across simultaneous clinicians.

3. **Live WhatsApp Business & SMS Gateway**
   - Implement `SmsWhatsAppAdapter` with Twilio / Gupshup / Meta Cloud API templates in EN/HI/TE for Care Card delivery and follow-up reminders.

4. **Production ABDM & ABHA Integration**
   - Implement `AbhaAdapter` against ABDM Sandbox Gateway (M1/M2/M3 APIs: OTP/demographic auth, HIU consent artefact flow, HIP health information push).
   - Validate generated FHIR R4 Bundles against official NRCES ABDM FHIR R4 profiles using HAPI FHIR / HL7 Validator.

5. **HMIS & Diagnostics Device Interop**
   - Add HL7 v2 ORU/ORM and ASTM adapters for automated CBC/glucometer lab machine ingestion, plus bidirectional webhook sync alongside existing hospital HMIS software.

