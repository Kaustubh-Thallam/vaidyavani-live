import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect, type Page } from '@playwright/test';

const API_ORIGIN = 'http://localhost:4000';

async function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const httpErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return { pageErrors, consoleErrors, httpErrors };
}

async function assertNoBrokenImages(page: Page, routeLabel: string) {
  const candidates = await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    const unresolved: string[] = [];
    for (const img of imgs) {
      const style = window.getComputedStyle(img);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (img.loading === 'lazy' && (!img.complete || img.naturalWidth === 0)) {
        img.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
        await new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) return resolve();
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 1500);
        });
      }
      if (!img.complete || img.naturalWidth === 0) {
        unresolved.push(img.currentSrc || img.getAttribute('src') || img.getAttribute('alt') || '');
      }
    }
    window.scrollTo(0, 0);
    return unresolved;
  });

  const broken: string[] = [];
  for (const src of candidates) {
    if (!src || src.startsWith('data:') || src.startsWith('blob:')) {
      broken.push(src || 'empty-src');
      continue;
    }
    const targetUrl = new URL(src, page.url()).href;
    const assetRes = await page.request.get(targetUrl);
    if (assetRes.status() >= 400) {
      broken.push(`${assetRes.status()} ${targetUrl}`);
    }
  }
  expect(broken, `Broken images on ${routeLabel}`).toEqual([]);
}

test.describe('Full VaidyaVani Whole-Application E2E Audit', () => {
  test('1. Sweeps every public page, error boundary, and API 404 JSON contract', async ({ page }) => {
    const { pageErrors, consoleErrors, httpErrors } = await attachErrorCollectors(page);

    const publicRoutes = [
      '/',
      '/welcome',
      '/login',
      '/book',
      '/book?mode=voice',
      '/book/status/QRBK2026',
      '/simulation',
      '/showcase',
      '/architecture',
      '/display?token=VV-DEMO-DISPLAY',
      '/known-limits',
      '/m',
      '/t',
      '/care-card',
    ];

    for (const route of publicRoutes) {
      await page.goto(route, { waitUntil: 'networkidle' });
      const bodyText = await page.locator('body').innerText();
      expect(bodyText.trim().length, `Empty page body on ${route}`).toBeGreaterThan(20);
      await assertNoBrokenImages(page, route);
    }

    expect(pageErrors, 'Uncaught JS pageerrors on public routes').toEqual([]);
    expect(consoleErrors, 'Console errors on public routes').toEqual([]);
    expect(httpErrors, 'Unexpected >=400 HTTP responses on public routes').toEqual([]);

    // Intentional 404 SPA route displays path & recovery buttons
    await page.goto('/nonexistent-e2e-audit-page', { waitUntil: 'networkidle' });
    await expect(page.getByText('Page not found')).toBeVisible();
    await expect(page.getByText('/nonexistent-e2e-audit-page')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to overview' })).toBeVisible();

    // Unmatched /api/* endpoint must return structured JSON 404 (not bare HTML)
    const api404 = await page.request.get(`${API_ORIGIN}/api/v1/does-not-exist-audit`);
    expect(api404.status()).toBe(404);
    expect(api404.headers()['content-type']).toContain('application/json');
    const api404Json = await api404.json();
    expect(api404Json.error.code).toBe('API_ROUTE_NOT_FOUND');
  });

  test('2. Sweeps every authenticated clinical, admin, dev, and patient route + live /t & /m portals', async ({ page }) => {
    const { pageErrors, consoleErrors, httpErrors } = await attachErrorCollectors(page);

    // Sign in via real UI as admin (grants access to overview, all 6 clinical desks, admin, insights, audit, patients, dev kits)
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.locator('input[type="email"]').fill('admin@demo.vaidyavani');
    await page.locator('input[type="password"]').fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(/Live pipeline/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Reception').first()).toBeVisible();

    const protectedRoutes = [
      '/',
      '/reception',
      '/triage',
      '/attendant',
      '/doctor',
      '/lab',
      '/pharmacy',
      '/billing',
      '/insights',
      '/pilot-report',
      '/admin/outbox',
      '/admin/users',
      '/admin/audit',
      '/admin/settings',
      '/admin/onboarding',
      '/patients',
      '/dev/motion',
      '/dev/landing-kit',
      '/forbidden',
    ];

    for (const route of protectedRoutes) {
      await page.goto(route, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      const bodyText = await page.locator('body').innerText();
      expect(bodyText.trim().length, `Empty body on authenticated route ${route}`).toBeGreaterThan(20);
      await assertNoBrokenImages(page, route);
    }

    // Grab real seeded tracker & medicine codes via authenticated visits endpoint to test live /t/:code and /m/:code
    const visitsRes = await page.request.get('/api/v1/visits?limit=30');
    expect(visitsRes.status()).toBe(200);
    const visitsJson = await visitsRes.json();
    const visitWithTracker = (visitsJson.visits || []).find((v: any) => v.trackerCode);
    const visitWithMed = (visitsJson.visits || []).find((v: any) => v.medicineCode);

    if (visitWithTracker) {
      await page.goto(`/t/${visitWithTracker.trackerCode}`, { waitUntil: 'networkidle' });
      await expect(page.getByText(visitWithTracker.shortToken)).toBeVisible();
    }

    if (visitWithMed) {
      await page.goto(`/m/${visitWithMed.medicineCode}`, { waitUntil: 'networkidle' });
      const birthYear = visitWithMed.patientId?.birthYear ? String(visitWithMed.patientId.birthYear) : null;
      if (birthYear && /^\d{4}$/.test(birthYear)) {
        const pinInput = page.locator('input[inputmode="numeric"], input[type="number"], input[placeholder*="YYYY"], input[placeholder*="PIN"]').first();
        if (await pinInput.isVisible()) {
          await pinInput.fill(birthYear);
          await page.getByRole('button', { name: /unlock|view|open/i }).first().click();
          await page.waitForTimeout(500);
        }
      }
      await assertNoBrokenImages(page, `/m/${visitWithMed.medicineCode}`);
    }

    // Non-admin RBAC boundary check: sign out cleanly via UI button (with CSRF), then log in as reception
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.locator('input[type="email"]').fill('reception@demo.vaidyavani');
    await page.locator('input[type="password"]').fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/admin/settings', { waitUntil: 'networkidle' });
    await expect(page.getByText(/access denied|403|not permitted|forbidden/i).first()).toBeVisible();

    expect(pageErrors, 'Uncaught JS pageerrors on protected/RBAC routes').toEqual([]);
    expect(consoleErrors, 'Console errors on protected/RBAC routes').toEqual([]);
    expect(httpErrors, 'Unexpected >=400 HTTP responses on protected/RBAC routes').toEqual([]);
  });

  test('3. Interactive Web booking, simulation, and Mobile HTML (Vite proxy + API :4000 + specific errors)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));

    // A) Vite /mobile proxy MUST serve mobile HTML (NOT 404!) and load clinic roster without 404s
    const viteMobileRes = await page.goto('http://localhost:5173/mobile', { waitUntil: 'networkidle' });
    expect(viteMobileRes?.status()).toBe(200);
    await expect(page.locator('#connStatus')).toContainText('Server: http://localhost:4000');
    await expect(page.locator('#apiConnBanner')).toBeHidden();
    await expect(page.locator('#clinicTitle')).not.toHaveText('VaidyaVani Mobile');
    await assertNoBrokenImages(page, 'http://localhost:5173/mobile');

    // Verify specific non-generic errors on mobile HTML (NOT bare "HTTP 404")
    // 1) Updates tab: unknown code shows specific message explaining booking/tracker codes
    await page.locator('nav.bottom-nav button[data-tab="track"]').click();
    await page.locator('#trackInput').fill('BADCODE9');
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.locator('#trackOutput')).toContainText(/not found|Booking\/Tracker/i);
    await expect(page.locator('#trackOutput')).not.toHaveText('HTTP 404');

    // 2) Medicines tab: invalid PIN / code shows clear inline error (not alert or bare 404)
    await page.locator('nav.bottom-nav button[data-tab="meds"]').click();
    await page.locator('#medCode').fill('BADMED99');
    await page.locator('#medPin').fill('1990');
    await page.getByRole('button', { name: 'Unlock Visual Medicine Card' }).click();
    await expect(page.locator('#medOutput')).toContainText(/404|NOT_FOUND|not found|Invalid/i);
    await expect(page.locator('#medOutput')).not.toHaveText('HTTP 404');

    // 3) API Config Ping succeeds
    await page.locator('#cfgBtn').click();
    await page.getByRole('button', { name: 'Test Connection' }).click();
    await expect(page.locator('#pingResult')).toContainText(/Connected in \d+ms/);
    await page.locator('#cfgBtn').click();

    // 4) Book OP tab: quick symptom -> specialist recommendation -> book -> OTP verify
    await page.locator('nav.bottom-nav button[data-tab="book"]').click();
    await page.locator('#bName').fill('E2E Full Audit Patient');
    await page.locator('#bPhone').fill('9876543210');
    await page.locator('#bAge').fill('34');
    await page.getByRole('button', { name: /Fever/ }).click();
    await expect(page.locator('#recBanner')).toBeVisible();
    await page.locator('#bookSubmitBtn').click();
    await expect(page.locator('#bookPassArea')).toContainText('OP BOOKING PASS');
    await page.locator('#bookPassArea').getByRole('button', { name: 'Verify OTP' }).click();
    await expect(page.locator('#bookPassArea')).toContainText('OP BOOKING PASS · BOOKED');

    // 4b) Voice tab: verify APK WebView fallback when SpeechRecognition & getUserMedia are absent (no swallowed alert!)
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await page.locator('nav.bottom-nav button[data-tab="voice"]').click();
    await page.evaluate(() => {
      try { delete (window as any).SpeechRecognition; } catch { /* ignore */ }
      try { delete (window as any).webkitSpeechRecognition; } catch { /* ignore */ }
      try {
        Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
      } catch { /* ignore */ }
    });
    await page.locator('#micBtn').click();
    await expect(page.locator('#voiceDiagBanner')).toBeVisible();
    await expect(page.locator('#voiceDiagBanner')).toContainText(/Android APK \/ WebView Voice Tip|Gboard|SpeechRecognition/i);
    await expect(page.locator('#voiceInput')).toBeFocused();
    expect(dialogs, 'WebView fallback must never depend on native window.alert').toEqual([]);
    await page.getByRole('button', { name: 'Sample EN Booking' }).click();
    await expect(page.locator('#voicePassArea')).toContainText('OP BOOKING PASS');

    // 5) Staff tab: bearer mobile-login + scan booking + approve check-in + doctor availability controls
    await page.locator('nav.bottom-nav button[data-tab="staff"]').click();
    await page.locator('#sEmail').fill('doctor@demo.vaidyavani');
    await page.locator('#sPass').fill('Demo@1234');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.locator('#doctorControls')).toBeVisible();
    await page.getByRole('button', { name: 'Break 15m' }).click();
    await expect(page.locator('#staffResult')).toContainText('ON_BREAK');
    await page.getByRole('button', { name: 'Available' }).click();
    await expect(page.locator('#staffResult')).toContainText('AVAILABLE');

    // 6) Verify simulated static HTML server port (e.g. :5500 host simulation via file URL) shows friendly diagnostic if pointed at wrong static server
    const mobileFileUrl = pathToFileURL(path.resolve(process.cwd(), 'apps/mobile/vaidyavani-mobile.html')).href;
    await page.goto(mobileFileUrl, { waitUntil: 'load' });
    await page.evaluate(() => localStorage.removeItem('vv_mobile_api_url'));
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#connStatus')).toContainText('Server: http://localhost:4000');
    await assertNoBrokenImages(page, 'file://vaidyavani-mobile.html');

    // B) Live Simulation page: run Step 1 and Stop/Clean cleanly
    await page.goto('/simulation', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: '4x Rapid' }).click();
    await page.getByRole('button', { name: 'Execute next step' }).click();
    await expect(page.getByText(/Booking: /i)).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Stop and reset simulation' }).click();
    await expect(page.getByText('Stopped')).toBeVisible();

    expect(pageErrors, 'Uncaught JS pageerrors in interactive audit').toEqual([]);
  });
});
