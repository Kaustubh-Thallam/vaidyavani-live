// ══════════════════════════════════════════════
// PII Redactor — strips phone numbers, ABHA IDs,
// and patient names before sending to external LLMs
// ══════════════════════════════════════════════

/**
 * Redact PII from transcript before sending to LLM.
 * Strips:
 * - Phone numbers (Indian +91 and 10-digit)
 * - ABHA numbers (14-digit or XX-XXXX-XXXX-XXXX)
 * - Known patient name (if provided)
 *
 * Does NOT strip numbers that look like doses (e.g. "500 mg")
 * or vitals (e.g. "120/80", "98.6 degrees").
 */
export function redactPII(transcript: string, patientName?: string): { redacted: string; redactions: string[] } {
  const redactions: string[] = [];
  // Normalize Indic digits (Devanagari ०-९, Telugu ౦-౯) before PII detection
  let redacted = transcript
    .replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[\u0C66-\u0C6F]/g, (d) => String(d.charCodeAt(0) - 0x0C66));

  // Redact phone numbers: +91XXXXXXXXXX, +91 XXXXX XXXXX, 10-digit standalone
  // But NOT numbers followed by mg, kg, bpm, mmHg, etc. (dose/vitals context)
  const phonePatterns = [
    /\+91[\s-]?\d{5}[\s-]?\d{5}/g,                    // +91 98765 43210
    /\+91\d{10}/g,                                      // +919876543210
    /(?<!\d)(?<![./])\b\d{10}\b(?!\s*(?:mg|kg|bpm|mmHg|mm|%|°|degrees?|tabs?|days?))/g,  // 10-digit not preceded by dot/slash, not followed by units
  ];

  for (const pat of phonePatterns) {
    redacted = redacted.replace(pat, (match) => {
      redactions.push(`phone:${match}`);
      return '[PHONE]';
    });
  }

  // Redact ABHA numbers: 14-digit or XX-XXXX-XXXX-XXXX
  redacted = redacted.replace(/\b\d{2}-\d{4}-\d{4}-\d{4}\b/g, (match) => {
    redactions.push(`abha:${match}`);
    return '[ABHA]';
  });
  redacted = redacted.replace(/(?<!\d)\b\d{14}\b(?!\s*(?:mg|kg|bpm|mmHg))/g, (match) => {
    redactions.push(`abha:${match}`);
    return '[ABHA]';
  });

  // Redact patient name if provided (Unicode-safe for English, Devanagari, Telugu)
  if (patientName && patientName.length >= 2) {
    const escaped = patientName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const isAscii = Array.from(patientName).every((ch) => ch.charCodeAt(0) <= 127);
    const nameRegex = isAscii
      ? new RegExp(`\\b${escaped}\\b`, 'gi')
      : new RegExp(`(?<=^|[\\s,;:.!?।|])${escaped}(?=$|[\\s,;:.!?।|])`, 'gi');
    redacted = redacted.replace(nameRegex, (match) => {
      redactions.push(`name:${match}`);
      return '[PATIENT]';
    });
  }

  return { redacted, redactions };
}

