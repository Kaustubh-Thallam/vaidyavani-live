import { api } from './api-client';

/** Fetch CSRF token before state-changing requests */
export async function ensureCsrf() {
  await api.fetchCsrf();
}

// ── Patient ──
export async function registerPatient(data: any) {
  await ensureCsrf();
  return api.post('/patients', data);
}

export async function lookupPatients(params: { phone?: string; q?: string }) {
  const qs = new URLSearchParams();
  if (params.phone) qs.set('phone', params.phone);
  if (params.q) qs.set('q', params.q);
  return api.get<any[]>(`/patients/lookup?${qs}`);
}

export async function createVisitForExistingPatient(patientId: string, data: any) {
  await ensureCsrf();
  return api.post(`/patients/${patientId}/visits`, data);
}

export async function listPatients(search?: string, page = 1) {
  const params = new URLSearchParams({ page: String(page), limit: '20' });
  if (search) params.set('search', search);
  return api.get(`/patients?${params}`);
}

// ── Visits ──
export async function listVisits(params?: Record<string, string>) {
  const qs = new URLSearchParams(params);
  return api.get(`/visits?${qs}`);
}

export async function getVisit(id: string) {
  return api.get(`/visits/${id}`);
}

export async function getQueue(state: string, params?: { assignedDoctor?: string; unassigned?: boolean }) {
  const qs = new URLSearchParams();
  if (params?.assignedDoctor) qs.set('assignedDoctor', params.assignedDoctor);
  if (params?.unassigned) qs.set('unassigned', 'true');
  const suffix = qs.toString() ? `?${qs}` : '';
  return api.get(`/visits/queue/${state}${suffix}`);
}

export async function getDisplayQueue(token?: string) {
  const url = token
    ? `/api/v1/visits/display-queue?token=${encodeURIComponent(token)}`
    : '/api/v1/visits/display-queue';
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Unable to load waiting display queue.');
  }
  return res.json();
}

export async function getPipeline() {
  return api.get('/visits/pipeline');
}

export async function transitionVisit(id: string, targetState: string, version: number, previousState?: string) {
  await ensureCsrf();
  return api.post(`/visits/${id}/transition`, { targetState, version, previousState });
}

export async function undoVisitTransition(id: string) {
  await ensureCsrf();
  return api.post(`/visits/${id}/undo`, {});
}

// ── Clinical ──
export async function recordVitals(data: any) {
  await ensureCsrf();
  return api.post('/clinical/vitals', data);
}

export async function getVitals(visitId: string) {
  return api.get(`/clinical/vitals/${visitId}`);
}

export async function saveConsultation(data: any) {
  await ensureCsrf();
  return api.post('/clinical/consultations', data);
}

export async function getConsultation(visitId: string) {
  return api.get(`/clinical/consultations/${visitId}`);
}

export async function approveConsultation(id: string, version?: number) {
  await ensureCsrf();
  return api.post(`/clinical/consultations/${id}/approve`, { version });
}

export async function listTemplates() {
  return api.get<any[]>('/clinical/templates');
}

export async function createTemplate(data: any) {
  await ensureCsrf();
  return api.post('/clinical/templates', data);
}

export async function deleteTemplate(id: string) {
  await ensureCsrf();
  return api.delete(`/clinical/templates/${id}`);
}

export async function recordLabResult(data: any) {
  await ensureCsrf();
  return api.post('/clinical/lab-results', data);
}

export async function getLabResults(visitId: string) {
  return api.get(`/clinical/lab-results/${visitId}`);
}

export async function completeLabWork(visitId: string, version?: number) {
  await ensureCsrf();
  return api.post(`/clinical/lab-results/${visitId}/complete`, { version });
}

export async function dispenseItems(data: any) {
  await ensureCsrf();
  return api.post('/clinical/dispense', data);
}

export async function createBill(data: any) {
  await ensureCsrf();
  return api.post('/clinical/bills', data);
}

export async function previewBill(visitId: string) {
  return api.get(`/clinical/bills/preview/${visitId}`);
}

export async function settleBill(id: string, paymentMethod: string, version?: number) {
  await ensureCsrf();
  return api.post(`/clinical/bills/${id}/settle`, { paymentMethod, version });
}

export async function getBill(visitId: string) {
  return api.get(`/clinical/bills/${visitId}`);
}

export async function listDrugs() {
  return api.get('/clinical/drugs');
}

// ── Voice / AI ──
export async function extractTranscript(data: {
  transcript: string;
  desk: string;
  language: string;
  patientName?: string;
}) {
  await ensureCsrf();
  return api.post('/voice/extract', data);
}

export async function logVoiceEvent(data: any) {
  await ensureCsrf();
  return api.post('/voice/events', data);
}

export async function updateVoiceEvent(id: string, data: { editedFields: string[]; finalJson?: Record<string, unknown> }) {
  await ensureCsrf();
  return api.patch(`/voice/events/${id}`, data);
}

export async function transcribeAudio(data: { audioBase64: string; mimeType: string; language: string }) {
  await ensureCsrf();
  return api.post('/voice/transcribe', data);
}

// ── Phase 4: Interop, FHIR, Care Card, ABHA, Patient Record ──
export async function getVisitFhir(visitId: string) {
  return api.get(`/visits/${visitId}/fhir`);
}

export async function generateCareCardLink(visitId: string) {
  await ensureCsrf();
  return api.post<{ token: string; url: string; expiresAt: string }>(`/visits/${visitId}/care-card-link`, {});
}

export async function sendCareCard(visitId: string, data?: { phone?: string; channel?: 'sms' | 'whatsapp' }) {
  await ensureCsrf();
  return api.post<{ url: string; expiresAt: string; delivery: any }>(`/visits/${visitId}/send-care-card`, data || {});
}

export async function getPublicCareCard(token: string) {
  const res = await fetch(`/api/v1/care-card?token=${encodeURIComponent(token)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Care card unavailable or expired.');
  }
  return res.json();
}

export async function submitCareCardTeachBack(token: string, selectedAnswer: string) {
  const res = await fetch('/api/v1/care-card/teach-back', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, selectedAnswer }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Failed to check answer.');
  }
  return res.json();
}

export async function getPatientTimeline(patientId: string) {
  return api.get(`/patients/${patientId}/timeline`);
}

export async function linkPatientAbha(patientId: string, abhaId: string) {
  await ensureCsrf();
  return api.post(`/patients/${patientId}/abha`, { abhaId });
}

export async function exportPatientData(patientId: string) {
  return api.get(`/patients/${patientId}/export`);
}

export async function deletePatientData(patientId: string) {
  await ensureCsrf();
  return api.delete(`/patients/${patientId}`);
}

export async function getBillUpiQr(billId: string) {
  await ensureCsrf();
  return api.post<{
    simulated: boolean;
    badge: string;
    provider?: string;
    upiUri: string;
    vpa: string;
    amount: number;
    referenceId: string;
    webhookEndpoint?: string;
  }>(
    `/clinical/bills/${billId}/upi-qr`,
    {},
  );
}

// ── Phase 5: Admin, Insights, Pilot Report, Audit Log, Notifications ──
export async function getInsights(params?: { from?: string; to?: string }) {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  return api.get(`/admin/insights?${qs}`);
}

export function getInsightsCsvUrl(params?: { from?: string; to?: string }): string {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  return `/api/v1/admin/insights/csv?${qs}`;
}

export async function getPilotReport(params?: { from?: string; to?: string }) {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  return api.get(`/admin/pilot-report?${qs}`);
}

export async function updatePilotBaseline(data: Record<string, number | undefined>) {
  await ensureCsrf();
  return api.put('/admin/pilot-baseline', data);
}

export async function listAdminUsers() {
  return api.get('/admin/users');
}

export async function createAdminUser(data: { name: string; email: string; password: string; role: string }) {
  await ensureCsrf();
  return api.post('/admin/users', data);
}

export async function updateAdminUser(id: string, data: { name?: string; role?: string; active?: boolean }) {
  await ensureCsrf();
  return api.patch(`/admin/users/${id}`, data);
}

export async function getHospitalSettings() {
  return api.get('/admin/settings');
}

export async function updateHospitalSettings(data: Record<string, unknown>) {
  await ensureCsrf();
  return api.put('/admin/settings', data);
}

export async function updateDrugStock(id: string, data: { stock?: number; reorderLevel?: number; unitPrice?: number }) {
  await ensureCsrf();
  return api.patch(`/admin/drugs/${id}`, data);
}

export async function createAdminDrug(data: Record<string, unknown>) {
  await ensureCsrf();
  return api.post('/admin/drugs', data);
}

export async function reviewAdminDrug(
  id: string,
  data: { clinicalStatus: 'verified' | 'demo_unverified' | 'deprecated'; formularySource?: string; reviewNotes?: string },
) {
  await ensureCsrf();
  return api.patch(`/admin/drugs/${id}/review`, data);
}

export async function listAuditLogs(params?: Record<string, string | number>) {
  const qs = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== '' && v !== undefined) qs.set(k, String(v));
    }
  }
  return api.get(`/admin/audit?${qs}`);
}

export async function getNotifications() {
  return api.get('/notifications');
}

export async function markNotificationRead(id: string) {
  await ensureCsrf();
  return api.patch(`/notifications/${id}/read`, {});
}

export async function resetDemoData() {
  await ensureCsrf();
  return api.post('/admin/reset-demo', {});
}

export async function verifyAuditChain() {
  return api.get<{ intact: boolean; verifiedCount: number; brokenAtSeq?: number; latestHash?: string }>('/admin/audit/verify');
}

export async function runFollowUpReminders() {
  await ensureCsrf();
  return api.post<{ checkedCount: number; sentCount: number; skippedNoPhone: number; dispatched: any[] }>('/admin/followups/run', {});
}

export async function getDisplayToken() {
  return api.get<{ displayToken: string; hospitalName: string }>('/admin/display-token');
}
