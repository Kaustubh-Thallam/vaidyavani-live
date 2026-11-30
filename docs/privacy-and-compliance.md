# Privacy, Security & Compliance Notes

> **Important:** VaidyaVani is a demonstration and reference outpatient architecture. It aligns conceptually with India's Digital Personal Data Protection (DPDP) Act and ABDM principles, **but is NOT certified for DPDP compliance, ABDM sandbox/production certification, or clinical use.**

## Data Flow & Storage

- **Database isolation**: All clinical, queue, billing, drug, audit, and telemetry queries filter strictly by `req.user.hospitalId` derived from the verified `access_token` JWT.
- **No PII sent to external LLMs**: When `EXTRACTION_PROVIDER=llm` is active, only the desk field schema and a PII-redacted transcript (`[PHONE]`, `[ABHA]`, `[PATIENT]`) are transmitted.
- **Public Care Cards**: Never expose lists or unauthenticated lookups. Patients view their visit card only via a time-limited HMAC-signed JWT token scoped to `{ purpose: "care_card", visitId, patientId, hospitalId }`.

## Consent & DPDP Workflows

- **Capture at intake**: Reception records explicit consent (`givenAt`, `method`: `digital | verbal | written`, and `version: "1.0"`). Consent is surfaced on the Patient Record page and exported as a FHIR R4 `Consent` resource.
- **Right to access / portability**: Admins can export a patient's complete hospital record as JSON (`GET /api/v1/patients/:id/export`), logged as an `EXPORT` audit event.
- **Right to erasure**: Admins can erase patient PII (`DELETE /api/v1/patients/:id`), anonymizing name, phone, ABHA ID, and allergies while retaining immutable audit logs and de-identified operational metrics.

## Audit Log & Known Limitations

- Every write to Patient, Visit transition, Vitals, Consultation (save, approve, safety override), LabResult, Dispense, Bill, Drug, User, and Hospital Settings writes to `AuditLog`.
- **Single-node MongoDB limitation**: Writes and audit log insertions occur in separate sequential database operations (retried once on failure) rather than multi-document ACID transactions, allowing `docker-compose.yml` to run on a standalone single-node MongoDB without replica-set configuration.
- **Application-level append-only**: `AuditLog` blocks `updateOne`, `findOneAndUpdate`, `deleteOne`, and `findOneAndDelete` Mongoose hooks and exposes read-only HTTP endpoints only. Direct database administrators with root shell access can still modify collections; production deployments should mirror audit logs to WORM/immutable object storage.

