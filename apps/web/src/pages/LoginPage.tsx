import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useLogin } from '../hooks/useAuth';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Badge } from '../components/Badge';
import { WisprArchitectureModal } from '../components/WisprArchitectureModal';
import { SilkHeroReveal, PourText, GlassShatter } from '../motion';
import { Sparkles, Tv, AlertTriangle, QrCode, PhoneCall, Layers, Play } from 'lucide-react';

const DEMO_ACCOUNTS = [
  { label: 'Admin',          email: 'admin@demo.vaidyavani' },
  { label: 'Receptionist',   email: 'reception@demo.vaidyavani' },
  { label: 'Nurse',          email: 'nurse@demo.vaidyavani' },
  { label: 'Doctor',         email: 'doctor@demo.vaidyavani' },
  { label: 'Lab Technician', email: 'lab@demo.vaidyavani' },
  { label: 'Pharmacist',     email: 'pharmacy@demo.vaidyavani' },
  { label: 'Billing',        email: 'billing@demo.vaidyavani' },
  { label: 'Attendant',      email: 'attendant@demo.vaidyavani' },
];

export function LoginPage() {
  const loginMutation = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [wisprOpen, setWisprOpen] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    loginMutation.mutate({ email, password });
  }

  function fillDemo(demoEmail: string) {
    setEmail(demoEmail);
    setPassword('Demo@1234');
  }

  const errorMessage = loginMutation.error instanceof Error ? loginMutation.error.message : '';

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-cream dark:bg-dark-bg clinic-ambient px-4 py-8">
      {/* Gradient accent */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-96 h-96 rounded-full bg-primary/5 blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 rounded-full bg-lilac/20 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        <SilkHeroReveal>
          {/* Logo */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center gap-2 mb-3">
              <Badge variant="primary">Voice-First OPD · Powered by Wispr Flow</Badge>
            </div>
            <h1 className="font-display text-2xl text-primary dark:text-dark-primary font-bold">
              VaidyaVani
            </h1>
            <PourText tone="primary" className="mt-1.5 inline-block">
              <p className="text-ink/85 dark:text-dark-ink/85 text-sm font-medium">
                Speak once across 6 clinic desks instead of typing forms
              </p>
            </PourText>
            <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setWisprOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-primary/10 text-primary dark:bg-dark-primary/15 dark:text-dark-primary hover:bg-primary/20 transition-colors"
              >
                <Sparkles size={13} />
                How Wispr Flow Powers VaidyaVani
              </button>
              <Link
                to="/display?token=VV-DEMO-DISPLAY"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-border dark:border-dark-border hover:border-primary/40 transition-colors"
              >
                <Tv size={13} />
                Lobby TV Board
              </Link>
              <Link
                to="/book"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-primary text-white dark:bg-dark-primary dark:text-[#0F1A17] hover:opacity-90 transition-opacity"
              >
                <QrCode size={13} />
                QR OP Booking
              </Link>
              <Link
                to="/book?mode=voice"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-primary/40 text-primary dark:text-dark-primary hover:bg-primary/5 transition-colors"
              >
                <PhoneCall size={13} />
                Voice Call Agent
              </Link>
              <Link
                to="/showcase"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-border dark:border-dark-border hover:border-primary/40 transition-colors"
              >
                <Play size={13} />
                Showcase Demo
              </Link>
              <Link
                to="/simulation"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:border-emerald-500 transition-colors"
              >
                <Sparkles size={13} />
                Live E2E Simulation
              </Link>
              <Link
                to="/architecture"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-border dark:border-dark-border hover:border-primary/40 transition-colors"
              >
                <Layers size={13} />
                E2E Architecture
              </Link>
              <Link
                to="/known-limits"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-border dark:border-dark-border hover:border-primary/40 transition-colors"
              >
                <AlertTriangle size={13} />
                Known Limits
              </Link>
            </div>
          </div>
        </SilkHeroReveal>

        {/* Sign-in card */}
        <div className="card relative overflow-hidden p-8">
          <GlassShatter triggerKey={loginMutation.isSuccess ? 'signed-in' : null} tone="primary" />
          <h2 className="font-display text-lg font-semibold mb-6">Sign in</h2>

          <form onSubmit={handleSubmit} className="space-y-5">
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@hospital.com"
              required
              autoComplete="email"
            />

            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              autoComplete="current-password"
            />

            {errorMessage && (
              <div
                role="alert"
                className="text-sm text-danger-dark bg-danger-light dark:bg-danger/20 dark:text-red-300 px-4 py-3 rounded-xl"
              >
                {errorMessage}
              </div>
            )}

            <Button
              type="submit"
              loading={loginMutation.isPending}
              fullWidth
              size="lg"
            >
              Sign in
            </Button>
          </form>
        </div>

        {/* Demo accounts panel */}
        <div className="card mt-6 p-6">
          <h3 className="text-sm font-semibold mb-3 text-ink/75 dark:text-dark-ink/75">
            Demo accounts
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => fillDemo(account.email)}
                className="text-left px-3 py-2 rounded-xl text-sm hover:bg-primary/5 dark:hover:bg-dark-primary/10 transition-colors border border-transparent hover:border-primary/20 min-h-[38px]"
              >
                <span className="font-medium text-primary dark:text-dark-primary">
                  {account.label}
                </span>
              </button>
            ))}
          </div>
          <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-3">
            Password for all: <code className="bg-ink/5 dark:bg-dark-ink/10 px-1.5 py-0.5 rounded">Demo@1234</code>
          </p>
        </div>
      </div>

      <WisprArchitectureModal open={wisprOpen} onClose={() => setWisprOpen(false)} />
    </div>
  );
}
