import { formatPatientAge, formatShortOpToken } from '@vaidyavani/shared';
import { QrCodeSvg } from '../QrCodeSvg';

export interface ThermalReceiptLine {
  description: string;
  amount: number;
  qty?: number;
}

export interface ThermalReceiptViewProps {
  mode: 'token' | 'receipt';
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
    trackerCode?: string;
    priority?: string;
    priorityLevel?: string;
    complaint?: string;
    createdAt?: string;
  };
  items?: ThermalReceiptLine[];
  total?: number;
  subtotal?: number;
  taxAmount?: number;
  taxRatePercent?: number;
  followUpWaived?: boolean;
  paymentMethod?: string;
  status?: string;
  paidAt?: string;
  careCardUrl?: string;
  trackerUrl?: string;
  medicineCode?: string;
  medicineHubUrl?: string;
  pinUnlockHint?: string;
}

export function ThermalReceiptView({
  mode,
  hospital,
  patient,
  visit,
  items = [],
  total = 0,
  subtotal,
  taxAmount,
  taxRatePercent,
  followUpWaived,
  paymentMethod,
  status,
  paidAt,
  careCardUrl,
  trackerUrl,
  medicineCode,
  medicineHubUrl,
  pinUnlockHint,
}: ThermalReceiptViewProps) {
  const token = visit?.dailyToken || patient?.token || '—';
  const shortToken = visit?.shortToken || formatShortOpToken(visit?.opNumber, token);
  const ageLabel = formatPatientAge(patient?.age, patient?.ageMonths);
  const timestamp = paidAt || visit?.createdAt || new Date().toISOString();
  const fullCareCardUrl =
    careCardUrl && typeof window !== 'undefined'
      ? careCardUrl.startsWith('http')
        ? careCardUrl
        : `${window.location.origin}${careCardUrl}`
      : '';
  const resolvedTracker = trackerUrl || (visit?.trackerCode ? `/t/${visit.trackerCode}` : '');
  const fullTrackerUrl =
    resolvedTracker && typeof window !== 'undefined'
      ? resolvedTracker.startsWith('http')
        ? resolvedTracker
        : `${window.location.origin}${resolvedTracker}`
      : '';

  return (
    <div
      className="hidden print:block print-thermal-80mm bg-white text-black font-mono text-[11px] leading-snug mx-auto"
      style={{ width: '76mm', maxWidth: '76mm', padding: '4mm 2mm' }}
    >
      <div className="text-center border-b border-dashed border-black pb-2 mb-2">
        <p className="text-sm font-bold uppercase tracking-wide">
          {hospital?.name || 'VaidyaVani OPD'}
        </p>
        {hospital?.address && <p className="text-[10px]">{hospital.address}</p>}
        {hospital?.phone && <p className="text-[10px]">Tel: {hospital.phone}</p>}
        <p className="mt-1 font-bold uppercase border border-black inline-block px-2 py-0.5 text-[10px]">
          {mode === 'token' ? 'OPD Token Slip' : 'OPD Payment Receipt'}
        </p>
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black pb-2 mb-2">
        <div className="flex justify-between items-baseline">
          <span>Queue Token:</span>
          <span className="font-bold text-base">{shortToken}</span>
        </div>
        <div className="flex justify-between text-[10px]">
          <span>Daily Ref:</span>
          <span className="font-semibold">{token}</span>
        </div>
        {patient?.uhid && (
          <div className="flex justify-between">
            <span>UHID:</span>
            <span className="font-bold">{patient.uhid}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Patient:</span>
          <span className="font-bold text-right">{patient?.name || '—'}</span>
        </div>
        {(patient?.age != null || patient?.sex) && (
          <div className="flex justify-between">
            <span>Age / Sex:</span>
            <span>
              {ageLabel} / {patient?.sex ? String(patient.sex).toUpperCase() : '—'}
            </span>
          </div>
        )}
        {(visit?.priorityLevel || visit?.priority) && (
          <div className="flex justify-between">
            <span>Priority:</span>
            <span className="font-bold">{visit.priorityLevel || visit.priority}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Date:</span>
          <span>{new Date(timestamp).toLocaleString()}</span>
        </div>
      </div>

      {mode === 'token' && (
        <div className="space-y-1 border-b border-dashed border-black pb-2 mb-2">
          {visit?.complaint && (
            <p>
              <span className="font-bold">Complaint:</span> {visit.complaint}
            </p>
          )}
          {patient?.allergies && patient.allergies.length > 0 && (
            <p className="font-bold">
              ALLERGIES: {patient.allergies.join(', ')}
            </p>
          )}
          <p className="text-[10px] pt-1">Please wait for your token on the lobby TV display.</p>
        </div>
      )}

      {mode === 'receipt' && (
        <div className="border-b border-dashed border-black pb-2 mb-2">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-black text-left">
                <th className="py-1">Item</th>
                <th className="py-1 text-right">Amt (₹)</th>
              </tr>
            </thead>
            <tbody>
              {items.map((line, i) => (
                <tr key={i}>
                  <td className="py-0.5 pr-2">
                    {line.description}
                    {line.qty && line.qty > 1 ? ` ×${line.qty}` : ''}
                  </td>
                  <td className="py-0.5 text-right tabular-nums">{line.amount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-dashed border-black mt-1.5 pt-1 space-y-0.5">
            {subtotal != null && taxAmount != null && taxAmount > 0 && (
              <>
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="tabular-nums">₹{subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tax ({taxRatePercent ?? 0}%)</span>
                  <span className="tabular-nums">₹{taxAmount.toFixed(2)}</span>
                </div>
              </>
            )}
            {followUpWaived && (
              <div className="flex justify-between font-bold">
                <span>Follow-up Waiver</span>
                <span>Applied (₹0)</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-xs pt-0.5">
              <span>TOTAL</span>
              <span className="tabular-nums">₹{total.toFixed(2)}</span>
            </div>
            {paymentMethod && (
              <div className="flex justify-between">
                <span>Method:</span>
                <span className="uppercase">{paymentMethod}</span>
              </div>
            )}
            {status && (
              <div className="flex justify-between">
                <span>Status:</span>
                <span className="font-bold uppercase">{status}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {fullTrackerUrl && (
        <div className="flex flex-col items-center text-center pt-1 pb-2 border-b border-dashed border-black mb-2">
          <QrCodeSvg value={fullTrackerUrl} size={84} label="Turn Tracker QR" />
          <p className="text-[10px] font-bold mt-1">Turn Tracker: {visit?.trackerCode || resolvedTracker.split('/').pop()}</p>
          <p className="text-[9px]">Scan to check live wait &amp; queue updates</p>
        </div>
      )}

      {fullCareCardUrl && (
        <div className="flex flex-col items-center text-center pt-1 pb-2 border-b border-dashed border-black mb-2">
          <QrCodeSvg value={fullCareCardUrl} size={84} label="Care Card QR" />
          <p className="text-[10px] mt-1">Scan for Digital Care Card</p>
        </div>
      )}

      {medicineCode && (
        <div className="flex flex-col items-center text-center pt-1 pb-2 border-b border-dashed border-black mb-2">
          <p className="text-[10px] font-bold">Medicine Hub: /m/{medicineCode}</p>
          {medicineHubUrl && typeof window !== 'undefined' && (
            <QrCodeSvg value={medicineHubUrl.startsWith('http') ? medicineHubUrl : `${window.location.origin}${medicineHubUrl}`} size={72} label="Medicine Hub QR" />
          )}
          <p className="text-[9px] mt-1">
            {pinUnlockHint || 'PIN: last 4 digits of phone / birth year'}
          </p>
        </div>
      )}

      <p className="text-center text-[10px]">
        Thank you · VaidyaVani Paperless OPD
      </p>
    </div>
  );
}
