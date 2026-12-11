/** Formats a clinician display name without duplicating the "Dr." title prefix. */
export function formatDoctorTitle(name?: string | null): string {
  const clean = String(name || '').trim();
  if (!clean) return '';
  return /^dr\.?\s/i.test(clean) ? clean : `Dr. ${clean}`;
}
