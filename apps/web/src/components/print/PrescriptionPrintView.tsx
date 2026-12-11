import { formatPatientAge, formatShortOpToken } from '@vaidyavani/shared';
import { QrCodeSvg } from '../QrCodeSvg';
import { formatDoctorTitle } from '../../lib/format-doctor';

export interface PrintMedication {
  drugCode: string;
  name: string;
  doseMg: string | number;
  frequency: string;
  days: string | number;
  instructions?: string;
}

export interface PrescriptionPrintViewProps {
  hospital?: { name?: string; address?: string; phone?: string };
  patient?: {
    name?: string;
    token?: string;
    uhid?: string;
    age?: number;
    ageMonths?: number;
    sex?: string;
    phone?: string;
    allergies?: string[];
  };
  visit?: {
    _id?: string;
    dailyToken?: string;
    opNumber?: number;
    shortToken?: string;
    createdAt?: string;
  };
  vitals?: {
    systolic?: number;
    diastolic?: number;
    pulse?: number;
    temperatureF?: number;
    spo2?: number;
    weightKg?: number;
  } | null;
  complaint: string;
  diagnosis?: string;
  medications: PrintMedication[];
  labOrders: string[];
  followUpDays?: string | number;
  doctorName?: string;
  careCardUrl?: string;
  unverifiedDrugCodes?: string[];
}

function getMnnDots(frequency: string): { morning: boolean; noon: boolean; night: boolean; label: string } {
  const f = (frequency || '').toUpperCase();
  if (f === 'OD' || f === 'QD') return { morning: true, noon: false, night: false, label: '1-0-0 (OD)' };
  if (f === 'BD' || f === 'BID') return { morning: true, noon: false, night: true, label: '1-0-1 (BD)' };
  if (f === 'TDS' || f === 'TID') return { morning: true, noon: true, night: true, label: '1-1-1 (TDS)' };
  if (f === 'QID') return { morning: true, noon: true, night: true, label: '1-1-1-1 (QID)' };
  return { morning: false, noon: false, night: false, label: f || 'SOS' };
}

export function PrescriptionPrintView({
  hospital,
  patient,
  visit,
  vitals,
  complaint,
  diagnosis,
  medications,
  labOrders,
  followUpDays,
  doctorName,
  careCardUrl,
  unverifiedDrugCodes = [],
}: PrescriptionPrintViewProps) {
  const token = visit?.dailyToken || patient?.token || '—';
  const shortToken = visit?.shortToken || formatShortOpToken(visit?.opNumber, token);
  const ageLabel = formatPatientAge(patient?.age, patient?.ageMonths);
  const allergies = patient?.allergies || [];
  const unverifiedSet = new Set(unverifiedDrugCodes);
  const fullCareCardUrl =
    careCardUrl && typeof window !== 'undefined'
      ? careCardUrl.startsWith('http')
        ? careCardUrl
        : `${window.location.origin}${careCardUrl}`
      : '';

  return (
    <div className="hidden print:block print-a4 bg-white text-black font-sans text-xs leading-relaxed p-6">
      {/* Hospital Letterhead */}
      <header className="flex items-start justify-between border-b-2 border-black pb-3 mb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight uppercase">
            {hospital?.name || 'VaidyaVani Hospital & OPD'}
          </h1>
          {hospital?.address && <p className="text-xs text-gray-700">{hospital.address}</p>}
          {hospital?.phone && <p className="text-xs text-gray-700">Phone: {hospital.phone}</p>}
        </div>
        <div className="text-right text-xs">
          <p className="font-bold">OPD PRESCRIPTION</p>
          <p className="font-mono font-bold text-sm">{shortToken}</p>
          <p>Date: {new Date(visit?.createdAt || Date.now()).toLocaleDateString('en-IN')}</p>
          <p className="font-mono text-[10px]">Ref: {token}</p>
          {patient?.uhid && <p className="font-mono font-semibold">UHID: {patient.uhid}</p>}
        </div>
      </header>

      {/* Patient Demographics */}
      <section className="grid grid-cols-4 gap-3 bg-gray-50 border border-gray-300 rounded p-3 mb-3">
        <div>
          <span className="text-[10px] uppercase text-gray-600 block">Patient Name</span>
          <span className="font-bold text-sm">{patient?.name || '—'}</span>
        </div>
        <div>
          <span className="text-[10px] uppercase text-gray-600 block">Age / Sex</span>
          <span className="font-semibold">
            {ageLabel} / {patient?.sex ? String(patient.sex).toUpperCase() : '—'}
          </span>
        </div>
        <div>
          <span className="text-[10px] uppercase text-gray-600 block">Phone</span>
          <span>{patient?.phone || '—'}</span>
        </div>
        <div>
          <span className="text-[10px] uppercase text-gray-600 block">Consultant</span>
          <span className="font-semibold">{doctorName ? formatDoctorTitle(doctorName) : 'OPD Physician'}</span>
        </div>
      </section>

      {/* Allergies Alert */}
      <section
        className={`border rounded px-3 py-2 mb-3 ${
          allergies.length > 0 ? 'border-red-700 bg-red-50 font-semibold' : 'border-gray-300'
        }`}
      >
        <span className="uppercase text-[10px] tracking-wider mr-2">Known Allergies:</span>
        <span>{allergies.length > 0 ? allergies.join(', ') : 'None reported'}</span>
      </section>

      {/* Vitals Strip */}
      {vitals && (
        <section className="flex flex-wrap gap-5 border border-gray-300 rounded px-3 py-2 mb-4 text-xs">
          <span className="font-bold uppercase text-[10px] self-center">Vitals:</span>
          {vitals.systolic && (
            <span>
              BP: <strong>{vitals.systolic}/{vitals.diastolic}</strong> mmHg
            </span>
          )}
          {vitals.pulse && (
            <span>
              Pulse: <strong>{vitals.pulse}</strong> bpm
            </span>
          )}
          {vitals.temperatureF && (
            <span>
              Temp: <strong>{vitals.temperatureF}</strong> °F
            </span>
          )}
          {vitals.spo2 && (
            <span>
              SpO2: <strong>{vitals.spo2}%</strong>
            </span>
          )}
          {vitals.weightKg && (
            <span>
              Weight: <strong>{vitals.weightKg}</strong> kg
            </span>
          )}
        </section>
      )}

      {/* Chief Complaint & Diagnosis */}
      <section className="grid grid-cols-2 gap-4 mb-4">
        <div className="border-l-2 border-black pl-2.5">
          <p className="text-[10px] uppercase text-gray-600 font-semibold">Chief Complaint</p>
          <p className="text-xs mt-0.5">{complaint || '—'}</p>
        </div>
        <div className="border-l-2 border-black pl-2.5">
          <p className="text-[10px] uppercase text-gray-600 font-semibold">Diagnosis</p>
          <p className="text-xs font-semibold mt-0.5">{diagnosis || '—'}</p>
        </div>
      </section>

      {/* Rx Table with Morning - Noon - Night Dots */}
      <section className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-bold">Rx · Prescribed Medications</h2>
          {unverifiedSet.size > 0 && (
            <span className="text-[10px] border border-amber-700 bg-amber-50 px-2 py-0.5 rounded font-semibold">
              Unverified formulary rules ({Array.from(unverifiedSet).join(', ')}) — verify clinically
            </span>
          )}
        </div>
        {medications.length === 0 ? (
          <p className="text-gray-600 italic">No medications prescribed.</p>
        ) : (
          <table className="w-full border-collapse border border-gray-300 text-xs">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="border border-gray-300 px-2.5 py-1.5">#</th>
                <th className="border border-gray-300 px-2.5 py-1.5">Medicine</th>
                <th className="border border-gray-300 px-2.5 py-1.5">Dose</th>
                <th className="border border-gray-300 px-2.5 py-1.5">Schedule (M - N - N)</th>
                <th className="border border-gray-300 px-2.5 py-1.5">Duration</th>
                <th className="border border-gray-300 px-2.5 py-1.5">Instructions</th>
              </tr>
            </thead>
            <tbody>
              {medications.map((m, idx) => {
                const mnn = getMnnDots(m.frequency);
                return (
                  <tr key={`${m.drugCode}-${idx}`}>
                    <td className="border border-gray-300 px-2.5 py-1.5">{idx + 1}</td>
                    <td className="border border-gray-300 px-2.5 py-1.5 font-semibold">
                      {m.name}
                      {(m as any).dosageForm && (m as any).dosageForm !== 'tablet' && (
                        <span className="ml-1 text-[10px] font-normal uppercase text-gray-600">({(m as any).dosageForm})</span>
                      )}
                      {unverifiedSet.has(m.drugCode) && (
                        <span className="block text-[9px] font-normal text-amber-800">
                          [Unverified formulary rules]
                        </span>
                      )}
                    </td>
                    <td className="border border-gray-300 px-2.5 py-1.5 tabular-nums">
                      {m.doseMg} mg
                      {(m as any).quantityPerDose != null && (
                        <span className="block text-[10px] text-gray-700">
                          {(m as any).quantityPerDose} {(m as any).unit || 'tablet'}
                        </span>
                      )}
                    </td>
                    <td className="border border-gray-300 px-2.5 py-1.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-mono text-sm leading-none" aria-hidden="true">
                          <span>{mnn.morning ? '●' : '○'}</span>
                          <span>–</span>
                          <span>{mnn.noon ? '●' : '○'}</span>
                          <span>–</span>
                          <span>{mnn.night ? '●' : '○'}</span>
                        </span>
                        <span className="text-[11px]">{mnn.label}</span>
                      </div>
                      {(m as any).foodRelation && (
                        <span className="block text-[10px] text-gray-700 capitalize">
                          {String((m as any).foodRelation).replace(/_/g, ' ')}
                        </span>
                      )}
                    </td>
                    <td className="border border-gray-300 px-2.5 py-1.5 tabular-nums">{m.days} days</td>
                    <td className="border border-gray-300 px-2.5 py-1.5">{m.instructions || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Lab Orders & Follow-up */}
      <section className="grid grid-cols-2 gap-4 mb-6">
        <div className="border border-gray-300 rounded p-2.5">
          <p className="text-[10px] uppercase text-gray-600 font-semibold">Ordered Investigations</p>
          <p className="mt-1">
            {labOrders.filter(Boolean).length > 0 ? labOrders.filter(Boolean).join(', ') : 'None'}
          </p>
        </div>
        <div className="border border-gray-300 rounded p-2.5">
          <p className="text-[10px] uppercase text-gray-600 font-semibold">Follow-Up</p>
          <p className="mt-1 font-semibold">
            {followUpDays ? `Review after ${followUpDays} day(s)` : 'As advised'}
          </p>
        </div>
      </section>

      {/* Footer: Care Card QR & Doctor Signature */}
      <footer className="flex items-end justify-between border-t border-gray-400 pt-4 mt-6 break-inside-avoid">
        <div className="flex items-center gap-3">
          {fullCareCardUrl && (
            <>
              <QrCodeSvg value={fullCareCardUrl} size={84} label="Patient Care Card QR" />
              <div className="text-[10px] max-w-[180px]">
                <p className="font-bold">Patient Digital Care Card</p>
                <p className="text-gray-700">
                  Scan QR for bilingual audio schedule (EN/HI/TE) and follow-up calendar reminder.
                </p>
              </div>
            </>
          )}
        </div>

        <div className="text-right">
          <div className="h-10 border-b border-black w-48 mb-1 ml-auto" />
          <p className="font-bold">{doctorName ? formatDoctorTitle(doctorName) : 'Authorized Clinician'}</p>
          <p className="text-[10px] text-gray-600">Digitally approved via VaidyaVani OPD</p>
        </div>
      </footer>
    </div>
  );
}
