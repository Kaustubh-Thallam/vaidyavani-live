// ══════════════════════════════════════════════
// FHIR R4 Bundle Builder (OPD Visit Export)
// NOTE: This mapping is intentionally lightweight and
// NOT validated against ABDM NRCES FHIR profiles.
// ══════════════════════════════════════════════

import { LOINC, type FhirBundle, type FhirResource, type VisitState } from '@vaidyavani/shared';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Vitals } from '../models/Vitals.js';
import { Consultation } from '../models/Consultation.js';
import { LabResult } from '../models/LabResult.js';
import { createError } from '../middleware/error-handler.js';

const LAB_LOINC_MAP: Record<string, string> = {
  'cbc': '58410-2',
  'blood sugar': '2339-0',
  'hemoglobin': '718-7',
  'creatinine': '2160-0',
  'urine': '24356-8',
  'tsh': '3016-3',
  'cholesterol': '2093-3',
  'triglycerides': '2571-8',
  'esr': '4537-7',
  'platelets': '777-3',
  'hba1c': '4548-4',
};

const LANG_BCP47: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
};

function mapEncounterStatus(state: VisitState): string {
  if (state === 'COMPLETED') return 'finished';
  if (state === 'ABANDONED') return 'cancelled';
  return 'in-progress';
}

function mapFrequencyTiming(frequency: string): { frequency: number; period: number; periodUnit: string; text: string } {
  switch (frequency.toUpperCase()) {
    case 'OD': return { frequency: 1, period: 1, periodUnit: 'd', text: 'Once daily (OD)' };
    case 'BD': return { frequency: 2, period: 1, periodUnit: 'd', text: 'Twice daily (BD)' };
    case 'TDS': return { frequency: 3, period: 1, periodUnit: 'd', text: 'Three times daily (TDS)' };
    case 'QID': return { frequency: 4, period: 1, periodUnit: 'd', text: 'Four times daily (QID)' };
    default: return { frequency: 1, period: 1, periodUnit: 'd', text: 'As needed (SOS)' };
  }
}

function mapInterpretation(flag: string): { code: string; display: string } {
  switch (flag) {
    case 'high': return { code: 'H', display: 'High' };
    case 'low': return { code: 'L', display: 'Low' };
    case 'critical': return { code: 'HH', display: 'Critical' };
    default: return { code: 'N', display: 'Normal' };
  }
}

export interface FhirAssemblyInput {
  patient: {
    _id: string;
    token: string;
    name: string;
    age: number;
    sex: 'male' | 'female' | 'other';
    phone?: string;
    preferredLanguage?: string;
    allergies?: string[];
    abhaId?: string;
    consent?: { givenAt?: Date | string; method?: string; version?: string };
  };
  visit: {
    _id: string;
    state: VisitState;
    priority: string;
    complaint?: string;
    timestamps?: Record<string, Date | string>;
    createdAt?: Date | string;
    updatedAt?: Date | string;
  };
  vitals?: {
    _id: string;
    systolic?: number;
    diastolic?: number;
    pulse?: number;
    weightKg?: number;
    temperatureF?: number;
    spo2?: number;
    createdAt?: Date | string;
  } | null;
  consultation?: {
    _id: string;
    complaint: string;
    diagnosis?: string;
    medications?: Array<{
      drugCode: string;
      name: string;
      doseMg: number;
      frequency: string;
      days: number;
      instructions?: string;
    }>;
    approvedAt?: Date | string;
    createdAt?: Date | string;
  } | null;
  labResults?: Array<{
    _id: string;
    test: string;
    value: number;
    unit: string;
    refLow?: number;
    refHigh?: number;
    flag: string;
    loincCode?: string;
    createdAt?: Date | string;
  }>;
}

/**
 * Pure assembler that produces a FHIR R4 Bundle from normalized visit documents.
 */
export function assembleFhirR4Bundle(input: FhirAssemblyInput): FhirBundle & { meta: Record<string, unknown> } {
  const { patient, visit, vitals, consultation, labResults = [] } = input;
  const entries: Array<{ resource: FhirResource }> = [];
  const nowIso = new Date().toISOString();

  const patientRef = `Patient/${patient._id}`;
  const encounterRef = `Encounter/${visit._id}`;

  // ── 1. Patient ──
  const identifiers: Array<Record<string, unknown>> = [
    { system: 'urn:vaidyavani:patient-token', value: patient.token },
  ];
  if (patient.abhaId) {
    identifiers.push({ system: 'https://abdm.gov.in/abha', value: patient.abhaId });
  }

  const approxBirthYear = new Date().getFullYear() - (patient.age || 0);
  entries.push({
    resource: {
      resourceType: 'Patient',
      id: patient._id,
      identifier: identifiers,
      name: [{ text: patient.name }],
      gender: patient.sex,
      birthDate: `${approxBirthYear}-01-01`,
      ...(patient.phone ? { telecom: [{ system: 'phone', value: patient.phone }] } : {}),
      communication: [
        {
          language: {
            coding: [
              {
                system: 'urn:ietf:bcp:47',
                code: LANG_BCP47[patient.preferredLanguage || 'en'] || 'en-IN',
              },
            ],
          },
          preferred: true,
        },
      ],
    },
  });

  // ── 2. Encounter ──
  const startTime = visit.timestamps?.REGISTERED || visit.createdAt || nowIso;
  const endTime = visit.timestamps?.COMPLETED || visit.timestamps?.ABANDONED;
  entries.push({
    resource: {
      resourceType: 'Encounter',
      id: visit._id,
      status: mapEncounterStatus(visit.state),
      class: {
        system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
        code: 'AMB',
        display: 'ambulatory',
      },
      priority: {
        coding: [{ system: 'urn:vaidyavani:priority', code: visit.priority, display: visit.priority }],
      },
      subject: { reference: patientRef, display: patient.name },
      period: {
        start: new Date(startTime).toISOString(),
        ...(endTime ? { end: new Date(endTime).toISOString() } : {}),
      },
      ...(visit.complaint ? { reasonCode: [{ text: visit.complaint }] } : {}),
    },
  });

  // ── 3. Vital Signs Observations (LOINC) ──
  if (vitals) {
    const effective = vitals.createdAt ? new Date(vitals.createdAt).toISOString() : nowIso;
    const vitalItems: Array<{ key: string; code: string; display: string; value?: number; unit: string; ucum: string }> = [
      { key: 'systolic', code: LOINC.SYSTOLIC, display: 'Systolic blood pressure', value: vitals.systolic, unit: 'mmHg', ucum: 'mm[Hg]' },
      { key: 'diastolic', code: LOINC.DIASTOLIC, display: 'Diastolic blood pressure', value: vitals.diastolic, unit: 'mmHg', ucum: 'mm[Hg]' },
      { key: 'pulse', code: LOINC.PULSE, display: 'Heart rate', value: vitals.pulse, unit: 'beats/min', ucum: '/min' },
      { key: 'weight', code: LOINC.WEIGHT, display: 'Body weight', value: vitals.weightKg, unit: 'kg', ucum: 'kg' },
      { key: 'temperature', code: LOINC.TEMPERATURE, display: 'Body temperature', value: vitals.temperatureF, unit: 'degF', ucum: '[degF]' },
      { key: 'spo2', code: LOINC.SPO2, display: 'Oxygen saturation in Arterial blood by Pulse oximetry', value: vitals.spo2, unit: '%', ucum: '%' },
    ];

    for (const v of vitalItems) {
      if (v.value === undefined || v.value === null) continue;
      entries.push({
        resource: {
          resourceType: 'Observation',
          id: `${vitals._id}-${v.key}`,
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'vital-signs',
                  display: 'Vital Signs',
                },
              ],
            },
          ],
          code: {
            coding: [{ system: 'http://loinc.org', code: v.code, display: v.display }],
            text: v.display,
          },
          subject: { reference: patientRef },
          encounter: { reference: encounterRef },
          effectiveDateTime: effective,
          valueQuantity: {
            value: v.value,
            unit: v.unit,
            system: 'http://unitsofmeasure.org',
            code: v.ucum,
          },
        },
      });
    }
  }

  // ── 4. Lab Result Observations ──
  for (const lab of labResults) {
    const loinc = lab.loincCode || LAB_LOINC_MAP[lab.test.toLowerCase()];
    const interp = mapInterpretation(lab.flag);
    entries.push({
      resource: {
        resourceType: 'Observation',
        id: lab._id,
        status: 'final',
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                code: 'laboratory',
                display: 'Laboratory',
              },
            ],
          },
        ],
        code: {
          coding: loinc ? [{ system: 'http://loinc.org', code: loinc, display: lab.test }] : [],
          text: lab.test,
        },
        subject: { reference: patientRef },
        encounter: { reference: encounterRef },
        effectiveDateTime: lab.createdAt ? new Date(lab.createdAt).toISOString() : nowIso,
        valueQuantity: { value: lab.value, unit: lab.unit },
        ...(lab.refLow !== undefined || lab.refHigh !== undefined
          ? {
              referenceRange: [
                {
                  ...(lab.refLow !== undefined ? { low: { value: lab.refLow, unit: lab.unit } } : {}),
                  ...(lab.refHigh !== undefined ? { high: { value: lab.refHigh, unit: lab.unit } } : {}),
                },
              ],
            }
          : {}),
        interpretation: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
                code: interp.code,
                display: interp.display,
              },
            ],
          },
        ],
      },
    });
  }

  // ── 5. Condition (Diagnosis / Chief Complaint) ──
  if (consultation || visit.complaint) {
    const condText = consultation?.diagnosis || consultation?.complaint || visit.complaint || 'OPD Consultation';
    entries.push({
      resource: {
        resourceType: 'Condition',
        id: consultation?._id || `cond-${visit._id}`,
        clinicalStatus: {
          coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }],
        },
        verificationStatus: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/condition-ver-status',
              code: consultation?.diagnosis ? 'confirmed' : 'provisional',
            },
          ],
        },
        code: { text: condText },
        ...(consultation?.complaint ? { note: [{ text: `Chief complaint: ${consultation.complaint}` }] } : {}),
        subject: { reference: patientRef },
        encounter: { reference: encounterRef },
        recordedDate: consultation?.createdAt ? new Date(consultation.createdAt).toISOString() : nowIso,
      },
    });
  }

  // ── 6. MedicationRequests ──
  if (consultation?.medications?.length) {
    consultation.medications.forEach((med, idx) => {
      const timing = mapFrequencyTiming(med.frequency);
      entries.push({
        resource: {
          resourceType: 'MedicationRequest',
          id: `${consultation._id}-med-${idx + 1}`,
          status: consultation.approvedAt ? 'active' : 'draft',
          intent: 'order',
          medicationCodeableConcept: {
            coding: [{ system: 'urn:vaidyavani:drug', code: med.drugCode, display: med.name }],
            text: med.name,
          },
          subject: { reference: patientRef },
          encounter: { reference: encounterRef },
          authoredOn: consultation.approvedAt
            ? new Date(consultation.approvedAt).toISOString()
            : nowIso,
          dosageInstruction: [
            {
              text: `${med.doseMg} mg ${timing.text} for ${med.days} days${med.instructions ? ` (${med.instructions})` : ''}`,
              timing: {
                repeat: {
                  frequency: timing.frequency,
                  period: timing.period,
                  periodUnit: timing.periodUnit,
                },
              },
              doseAndRate: [
                {
                  doseQuantity: {
                    value: med.doseMg,
                    unit: 'mg',
                    system: 'http://unitsofmeasure.org',
                    code: 'mg',
                  },
                },
              ],
            },
          ],
          dispenseRequest: {
            expectedSupplyDuration: {
              value: med.days,
              unit: 'days',
              system: 'http://unitsofmeasure.org',
              code: 'd',
            },
          },
        },
      });
    });
  }

  // ── 7. Consent ──
  const consentDate = patient.consent?.givenAt
    ? new Date(patient.consent.givenAt).toISOString()
    : new Date(startTime).toISOString();

  entries.push({
    resource: {
      resourceType: 'Consent',
      id: `consent-${patient._id}`,
      status: 'active',
      scope: {
        coding: [{ system: 'http://terminology.hl7.org/CodeSystem/consentscope', code: 'patient-privacy', display: 'Privacy Consent' }],
      },
      category: [
        {
          coding: [{ system: 'http://loinc.org', code: '59284-0', display: 'Patient Consent' }],
        },
      ],
      patient: { reference: patientRef },
      dateTime: consentDate,
      policyRule: {
        coding: [
          {
            system: 'urn:vaidyavani:consent',
            code: patient.consent?.method || 'digital',
            display: `Version ${patient.consent?.version || '1.0'} (${patient.consent?.method || 'digital'})`,
          },
        ],
      },
      provision: {
        type: 'permit',
      },
    },
  });

  return {
    resourceType: 'Bundle',
    type: 'collection',
    timestamp: nowIso,
    meta: {
      lastUpdated: nowIso,
      profileNote: 'FHIR R4 export generated by VaidyaVani. Not validated against ABDM NRCES profiles.',
    },
    entry: entries,
  };
}

/**
 * Load all MongoDB records for a hospital-scoped visit and build its FHIR R4 Bundle.
 */
export async function buildFhirBundleForVisit(visitId: string, hospitalId: string) {
  const visit = await Visit.findOne({ _id: visitId, hospitalId }).lean();
  if (!visit) throw createError(404, 'NOT_FOUND', 'Visit not found.');

  const [patient, vitals, consultation, labResults] = await Promise.all([
    Patient.findOne({ _id: visit.patientId, hospitalId }).lean(),
    Vitals.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
    Consultation.findOne({ visitId: visit._id }).lean(),
    LabResult.find({ visitId: visit._id }).sort({ createdAt: 1 }).lean(),
  ]);

  if (!patient) throw createError(404, 'NOT_FOUND', 'Patient not found.');

  return assembleFhirR4Bundle({
    patient: {
      _id: patient._id.toString(),
      token: patient.token,
      name: patient.name,
      age: patient.age,
      sex: patient.sex,
      phone: patient.phone,
      preferredLanguage: patient.preferredLanguage,
      allergies: patient.allergies,
      abhaId: patient.abhaId,
      consent: patient.consent,
    },
    visit: {
      _id: visit._id.toString(),
      state: visit.state,
      priority: visit.priority,
      complaint: visit.complaint,
      timestamps: visit.timestamps,
      createdAt: visit.createdAt,
      updatedAt: visit.updatedAt,
    },
    vitals: vitals
      ? {
          _id: vitals._id.toString(),
          systolic: vitals.systolic,
          diastolic: vitals.diastolic,
          pulse: vitals.pulse,
          weightKg: vitals.weightKg,
          temperatureF: vitals.temperatureF,
          spo2: vitals.spo2,
          createdAt: vitals.createdAt,
        }
      : null,
    consultation: consultation
      ? {
          _id: consultation._id.toString(),
          complaint: consultation.complaint,
          diagnosis: consultation.diagnosis,
          medications: consultation.medications,
          approvedAt: consultation.approvedAt,
          createdAt: consultation.createdAt,
        }
      : null,
    labResults: labResults.map((l) => ({
      _id: l._id.toString(),
      test: l.test,
      value: l.value,
      unit: l.unit,
      refLow: l.refLow,
      refHigh: l.refHigh,
      flag: l.flag,
      loincCode: l.loincCode,
      createdAt: l.createdAt,
    })),
  });
}

