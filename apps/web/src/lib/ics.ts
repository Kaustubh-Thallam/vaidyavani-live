// ══════════════════════════════════════════════
// Calendar (.ics) file generator for follow-up reminders
// ══════════════════════════════════════════════

function toIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcs(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function generateFollowUpIcs(params: {
  patientName: string;
  hospitalName: string;
  followUpDate: string;
  doctorName?: string;
  complaint?: string;
}): string {
  const start = new Date(params.followUpDate);
  start.setHours(10, 0, 0, 0); // 10:00 AM OPD slot
  const end = new Date(start.getTime() + 30 * 60_000);

  const uid = `vaidyavani-followup-${Date.now()}@vaidyavani.local`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VaidyaVani//OPD Follow-Up//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${escapeIcs(`OPD Follow-up: ${params.hospitalName}`)}`,
    `DESCRIPTION:${escapeIcs(`Patient: ${params.patientName}${params.doctorName ? ` | Doctor: ${params.doctorName}` : ''}${params.complaint ? ` | Reason: ${params.complaint}` : ''}`)}`,
    `LOCATION:${escapeIcs(params.hospitalName)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Hospital follow-up reminder',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n');
}

export function downloadFollowUpIcs(params: {
  patientName: string;
  hospitalName: string;
  followUpDate: string;
  doctorName?: string;
  complaint?: string;
}) {
  const content = generateFollowUpIcs(params);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vaidyavani-followup-${params.followUpDate.slice(0, 10)}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

