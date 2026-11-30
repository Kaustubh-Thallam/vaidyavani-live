# FHIR R4 Mapping — VaidyaVani

> **Compliance Notice:** This FHIR R4 Bundle export is generated for outpatient interoperability and HMIS preview purposes. **It is NOT validated against official ABDM NRCES (National Resource Centre for EHR Standards) FHIR R4 profiles and must not be claimed as ABDM-certified.**

## Endpoint

`GET /api/v1/visits/:id/fhir`

- Authentication: Required (`access_token` httpOnly cookie)
- Roles allowed: `admin`, `doctor`, `nurse`, `receptionist`, `pharmacist`
- Audit trail: Every export writes an `EXPORT` entry to `AuditLog` (`hospitalId`-scoped)
- Output: FHIR R4 `Bundle` (`type: "collection"`)

---

## Resource Mappings

### 1. `Patient`

| VaidyaVani (`Patient` model) | FHIR R4 `Patient` Field | Notes |
| --- | --- | --- |
| `_id` | `id` | MongoDB ObjectId |
| `token` | `identifier[0]` | `system: "urn:vaidyavani:patient-token"` |
| `abhaId` (optional) | `identifier[1]` | `system: "https://abdm.gov.in/abha"` (simulated adapter in demo mode) |
| `name` | `name[0].text` | Single text representation |
| `sex` | `gender` | `male \| female \| other` |
| `age` | `birthDate` | Approximated as `YYYY-01-01` from age |
| `phone` | `telecom[0]` | `system: "phone"` |
| `preferredLanguage` | `communication[0].language.coding` | BCP-47 (`en-IN`, `hi-IN`, `te-IN`) |

### 2. `Encounter`

| VaidyaVani (`Visit` model) | FHIR R4 `Encounter` Field | Notes |
| --- | --- | --- |
| `_id` | `id` | Visit ID |
| `state` | `status` | `COMPLETED -> finished`, `ABANDONED -> cancelled`, otherwise `in-progress` |
| Static OPD outpatient | `class` | `http://terminology.hl7.org/CodeSystem/v3-ActCode` (`AMB`) |
| `priority` | `priority.coding[0]` | `ROUTINE \| URGENT \| CRITICAL` |
| `patientId` | `subject.reference` | `Patient/{id}` |
| `timestamps.REGISTERED` / `COMPLETED` | `period.start` / `period.end` | ISO-8601 timestamps |
| `complaint` | `reasonCode[0].text` | Presenting complaint |

### 3. `Observation` — Vital Signs

Mapped with standard LOINC codes (`http://loinc.org`) and UCUM units (`http://unitsofmeasure.org`):

| VaidyaVani (`Vitals`) | LOINC Code | Display | UCUM Code |
| --- | --- | --- | --- |
| `systolic` | `8480-6` | Systolic blood pressure | `mm[Hg]` |
| `diastolic` | `8462-4` | Diastolic blood pressure | `mm[Hg]` |
| `pulse` | `8867-4` | Heart rate | `/min` |
| `weightKg` | `29463-7` | Body weight | `kg` |
| `temperatureF` | `8310-5` | Body temperature | `[degF]` |
| `spo2` | `2708-6` | Oxygen saturation by pulse oximetry | `%` |

### 4. `Observation` — Laboratory Results

| VaidyaVani (`LabResult`) | FHIR R4 `Observation` Field | Notes |
| --- | --- | --- |
| `category` | `category[0]` | `laboratory` |
| `test` / `loincCode` | `code` | Built-in LOINC table for CBC (`58410-2`), Blood Sugar (`2339-0`), Hemoglobin (`718-7`), Creatinine (`2160-0`), TSH (`3016-3`), etc. |
| `value`, `unit` | `valueQuantity` | Numeric value + unit |
| `refLow`, `refHigh` | `referenceRange[0]` | Low/high reference bounds |
| `flag` | `interpretation[0]` | `normal -> N`, `high -> H`, `low -> L`, `critical -> HH` |

### 5. `Condition`

| VaidyaVani (`Consultation` / `Visit`) | FHIR R4 `Condition` Field | Notes |
| --- | --- | --- |
| `diagnosis` or `complaint` | `code.text` | Working diagnosis or complaint |
| `diagnosis` presence | `verificationStatus` | `confirmed` when diagnosis recorded, else `provisional` |
| `complaint` | `note[0].text` | Preserves chief complaint alongside diagnosis |

### 6. `MedicationRequest`

| VaidyaVani (`Consultation.medications[]`) | FHIR R4 `MedicationRequest` Field | Notes |
| --- | --- | --- |
| `approvedAt` | `status` | `active` if doctor approved, else `draft` |
| `drugCode`, `name` | `medicationCodeableConcept` | Local code (`urn:vaidyavani:drug`) + human name |
| `doseMg` | `dosageInstruction[0].doseAndRate[0].doseQuantity` | Value in `mg` (UCUM) |
| `frequency` (`OD`, `BD`, `TDS`, `QID`, `SOS`) | `dosageInstruction[0].timing.repeat` | Frequency `1..4` per `1 d` |
| `days` | `dispenseRequest.expectedSupplyDuration` | Supply duration in days (`d`) |

### 7. `Consent`

| VaidyaVani (`Patient.consent`) | FHIR R4 `Consent` Field | Notes |
| --- | --- | --- |
| `consent.givenAt` | `dateTime` | Recorded consent timestamp |
| `consent.method` (`verbal \| written \| digital`) | `policyRule.coding[0].code` | Capture channel |
| `consent.version` | `policyRule.coding[0].display` | Policy version string (e.g., `1.0`) |
| Static privacy scope | `scope`, `category`, `provision.type` | `patient-privacy`, LOINC `59284-0`, `permit` |

---

## Simulated Adapters & Future Real Integration

- **ABHA Adapter** (`apps/api/src/services/adapters.ts`): Formats and verifies ABHA numbers/addresses deterministically in demo mode behind `AbhaAdapter`. Real ABDM Gateway (M1/M2/M3) OAuth & HIP APIs can be plugged into this interface without touching controllers or UI.
- **SMS / WhatsApp Adapter** (`SmsWhatsAppAdapter`): Logs a simulated delivery record and dashboard notification so Care Card links work in demos without live Twilio/Gupshup credentials.

