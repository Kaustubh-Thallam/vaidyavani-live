import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { useAuth } from './hooks/useAuth';
import { useAuthStore } from './lib/auth-store';
import { ROLE_DESK_MAP, type Role } from '@vaidyavani/shared';
import { Skeleton } from './components/Skeleton';

// Eager login route; secondary desk & admin routes are code-split
import { LoginPage } from './pages/LoginPage';

const OverviewPage = lazy(() => import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const ReceptionPage = lazy(() => import('./pages/ReceptionPage').then((m) => ({ default: m.ReceptionPage })));
const TriagePage = lazy(() => import('./pages/TriagePage').then((m) => ({ default: m.TriagePage })));
const DoctorPage = lazy(() => import('./pages/DoctorPage').then((m) => ({ default: m.DoctorPage })));
const LabPage = lazy(() => import('./pages/LabPage').then((m) => ({ default: m.LabPage })));
const PharmacyPage = lazy(() => import('./pages/PharmacyPage').then((m) => ({ default: m.PharmacyPage })));
const BillingPage = lazy(() => import('./pages/BillingPage').then((m) => ({ default: m.BillingPage })));
const InsightsPage = lazy(() => import('./pages/InsightsPage').then((m) => ({ default: m.InsightsPage })));
const PilotReportPage = lazy(() => import('./pages/PilotReportPage').then((m) => ({ default: m.PilotReportPage })));
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })));
const AuditLogPage = lazy(() => import('./pages/AuditLogPage').then((m) => ({ default: m.AuditLogPage })));
const AdminSettingsPage = lazy(() => import('./pages/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const KnownLimitsPage = lazy(() => import('./pages/KnownLimitsPage').then((m) => ({ default: m.KnownLimitsPage })));
const PatientsPage = lazy(() => import('./pages/PatientsPage').then((m) => ({ default: m.PatientsPage })));
const CareCardPage = lazy(() => import('./pages/CareCardPage').then((m) => ({ default: m.CareCardPage })));
const MedicineHubPage = lazy(() => import('./pages/MedicineHubPage').then((m) => ({ default: m.MedicineHubPage })));
const TrackerPage = lazy(() => import('./pages/TrackerPage').then((m) => ({ default: m.TrackerPage })));
const AttendantMarshalPage = lazy(() => import('./pages/AttendantMarshalPage').then((m) => ({ default: m.AttendantMarshalPage })));
const AdminOutboxPage = lazy(() => import('./pages/AdminOutboxPage').then((m) => ({ default: m.AdminOutboxPage })));
const MotionGalleryPage = lazy(() => import('./pages/MotionGalleryPage').then((m) => ({ default: m.MotionGalleryPage })));
const WaitingDisplayPage = lazy(() => import('./pages/WaitingDisplayPage').then((m) => ({ default: m.WaitingDisplayPage })));
const BookAppointmentPage = lazy(() => import('./pages/BookAppointmentPage'));
const ShowcasePage = lazy(() => import('./pages/ShowcasePage'));
const SimulationPage = lazy(() => import('./pages/SimulationPage'));
const ArchitecturePage = lazy(() => import('./pages/ArchitecturePage'));
const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const LandingKitPage = lazy(() => import('./pages/LandingKitPage').then((m) => ({ default: m.LandingKitPage })));
const NotFoundPage = lazy(() => import('./pages/ErrorPages').then((m) => ({ default: m.NotFoundPage })));
const ForbiddenPage = lazy(() => import('./pages/ErrorPages').then((m) => ({ default: m.ForbiddenPage })));

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-cream dark:bg-dark-bg">
      <div className="text-center space-y-4">
        <div className="animate-pulse">
          <h1 className="font-display text-xl text-primary dark:text-dark-primary font-bold">VaidyaVani</h1>
        </div>
        <Skeleton className="w-48 h-3 mx-auto" />
      </div>
    </div>
  );
}

function ProtectedRoute({ children, allowedDesks }: { children: React.ReactNode; allowedDesks?: string[] }) {
  const user = useAuthStore((s) => s.user);

  if (!user) return <Navigate to="/login" replace />;

  if (allowedDesks) {
    const userDesks = ROLE_DESK_MAP[user.role as Role] || [];
    const hasAccess = allowedDesks.some((d) => userDesks.includes(d));
    if (!hasAccess) return <ForbiddenPage />;
  }

  return <>{children}</>;
}

function App() {
  const { isLoading } = useAuth();
  const user = useAuthStore((s) => s.user);

  if (isLoading) return <LoadingScreen />;

  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<LoadingScreen />}>
      <Routes>
      {/* Public / Token-authenticated */}
      <Route path="/welcome" element={<LandingPage />} />
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/care-card" element={<CareCardPage />} />
      <Route path="/care-card/:token" element={<CareCardPage />} />
      <Route path="/m" element={<MedicineHubPage />} />
      <Route path="/m/:code" element={<MedicineHubPage />} />
      <Route path="/t" element={<TrackerPage />} />
      <Route path="/t/:code" element={<TrackerPage />} />
      <Route path="/display" element={<WaitingDisplayPage />} />
      <Route path="/known-limits" element={<KnownLimitsPage />} />
      <Route path="/book" element={<BookAppointmentPage />} />
      <Route path="/book/:hospitalId" element={<BookAppointmentPage />} />
      <Route path="/book/status/:code" element={<BookAppointmentPage />} />
      <Route path="/showcase" element={<ShowcasePage />} />
      <Route path="/simulation" element={<SimulationPage />} />
      <Route path="/architecture" element={<ArchitecturePage />} />

      {/* Protected desk routes (unauthenticated '/' shows public LandingPage) */}
      <Route
        path="/"
        element={
          user
            ? <ProtectedRoute allowedDesks={['overview']}><OverviewPage /></ProtectedRoute>
            : <LandingPage />
        }
      />
      <Route path="/reception" element={<ProtectedRoute allowedDesks={['reception']}><ReceptionPage /></ProtectedRoute>} />
      <Route path="/triage" element={<ProtectedRoute allowedDesks={['triage']}><TriagePage /></ProtectedRoute>} />
      <Route path="/attendant" element={<ProtectedRoute allowedDesks={['attendant']}><AttendantMarshalPage /></ProtectedRoute>} />
      <Route path="/doctor" element={<ProtectedRoute allowedDesks={['doctor', 'doctor-review']}><DoctorPage /></ProtectedRoute>} />
      <Route path="/lab" element={<ProtectedRoute allowedDesks={['lab']}><LabPage /></ProtectedRoute>} />
      <Route path="/pharmacy" element={<ProtectedRoute allowedDesks={['pharmacy']}><PharmacyPage /></ProtectedRoute>} />
      <Route path="/billing" element={<ProtectedRoute allowedDesks={['billing']}><BillingPage /></ProtectedRoute>} />

      {/* Admin routes */}
      <Route path="/insights" element={<ProtectedRoute allowedDesks={['insights']}><InsightsPage /></ProtectedRoute>} />
      <Route path="/pilot-report" element={<ProtectedRoute allowedDesks={['insights']}><PilotReportPage /></ProtectedRoute>} />
      <Route path="/admin/outbox" element={<ProtectedRoute allowedDesks={['admin']}><AdminOutboxPage /></ProtectedRoute>} />
      <Route path="/admin/users" element={<ProtectedRoute allowedDesks={['admin']}><AdminUsersPage /></ProtectedRoute>} />
      <Route path="/admin/audit" element={<ProtectedRoute allowedDesks={['audit']}><AuditLogPage /></ProtectedRoute>} />
      <Route path="/admin/settings" element={<ProtectedRoute allowedDesks={['admin']}><AdminSettingsPage /></ProtectedRoute>} />
      <Route path="/admin/onboarding" element={<ProtectedRoute allowedDesks={['admin']}><OnboardingPage /></ProtectedRoute>} />
      <Route path="/dev/motion" element={<ProtectedRoute allowedDesks={['admin']}><MotionGalleryPage /></ProtectedRoute>} />
      <Route path="/dev/landing-kit" element={<ProtectedRoute allowedDesks={['admin']}><LandingKitPage /></ProtectedRoute>} />
      <Route path="/patients" element={<ProtectedRoute><PatientsPage /></ProtectedRoute>} />
      <Route path="/patients/:id" element={<ProtectedRoute><PatientsPage /></ProtectedRoute>} />

      {/* Error pages */}
      <Route path="/forbidden" element={<ForbiddenPage />} />
      <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
    </MotionConfig>
  );
}

export default App;
