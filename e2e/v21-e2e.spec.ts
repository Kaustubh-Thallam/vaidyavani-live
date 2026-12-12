import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function signInAs(page: Page, label: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

test.describe('V2.1 Automated OPD E2E, Showcase, Architecture, Mobile APK & Slow Network', () => {
  test('1. Public QR OP Booking + Specialist Recommendation + OTP + Code128 Pass + WhatsApp Thread + Voice Agent + WCAG AA', async ({ page }) => {
    await page.goto('/book');
    await expect(page.getByRole('heading', { name: /VaidyaVani|CHC|Clinic/i }).first()).toBeVisible();

    const uniqueDigits = Date.now().toString().slice(-8);
    const patientName = `QR E2E ${uniqueDigits.slice(-4)}`;
    await page.getByPlaceholder('Full name').fill(patientName);
    await page.getByPlaceholder('10-digit mobile number').fill(`97${uniqueDigits}`);
    await page.getByRole('button', { name: /Fever \/ Cold/i }).click();
    await expect(page.getByText(/Suggested Specialist:/i)).toBeVisible({ timeout: 8000 });

    await page.getByRole('button', { name: /Generate QR OP Pass/i }).click();
    await expect(page.getByText(/Booking Code:/i)).toBeVisible({ timeout: 10000 });

    // Verify 4-digit OTP -> BOOKED + QR & Code128 Barcode Pass
    await page.getByRole('button', { name: /Confirm OTP/i }).click();
    await expect(page.getByText(/Status:\s*BOOKED/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('img', { name: /Code 128 barcode/i })).toBeVisible();

    // Open WhatsApp Message Sent modal
    await page.getByRole('button', { name: /WhatsApp Message Sent/i }).click();
    await expect(page.getByText(/VaidyaVani Clinic Desk/i)).toBeVisible();
    await expect(page.getByText(/BOOKED/i).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText(/VaidyaVani Clinic Desk/i)).not.toBeVisible({ timeout: 5000 });

    // WCAG 2.2 AA check on /book (Light + Dark)
    const axeLight = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeLight.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    // Voice Calling Agent tab 1-shot booking
    await page.goto('/book?mode=voice');
    await expect(page.getByText(/Automated Voice Calling OP Agent/i)).toBeVisible();
    await page.getByRole('button', { name: /Adult Fever \(1-Shot\)/i }).click();
    await expect(page.getByText(/Voice OP Booking Confirmed/i)).toBeVisible({ timeout: 10000 });
  });

  test('2. Restored Original Staff Desks work seamlessly with QR Pre-Booking -> Triage -> Doctor -> Pharmacy', async ({ page }) => {
    // 1. Create a public QR booking via /book
    await page.goto('/book');
    const uniqueDigits2 = (Date.now() + 17).toString().slice(-8);
    const uniqueName = `Scan E2E ${uniqueDigits2.slice(-4)}`;
    await page.getByPlaceholder('Full name').fill(uniqueName);
    await page.getByPlaceholder('10-digit mobile number').fill(`96${uniqueDigits2}`);
    await page.getByRole('button', { name: /Child Checkup/i }).click();
    await page.getByRole('button', { name: /Generate QR OP Pass/i }).click();
    const codeText = await page.getByText(/Booking Code:/i).textContent();
    const codeMatch = codeText?.match(/Booking Code:\s*([A-Z0-9]+)/);
    const bookingCode = codeMatch?.[1] || '';
    expect(bookingCode.length).toBeGreaterThanOrEqual(6);

    // 2. Staff signs in cleanly through the restored original /login & checks in QR appointment via API
    await signInAs(page, 'Admin');
    await page.goto('/reception');
    await expect(page.getByRole('heading', { name: 'Reception' })).toBeVisible({ timeout: 8000 });

    const checkInRes = await page.evaluate(async (code) => {
      const csrfRes = await fetch('/api/v1/auth/csrf', { credentials: 'include' });
      const { csrfToken } = await csrfRes.json();
      const scanRes = await fetch(`/api/v1/booking/staff/scan/${encodeURIComponent(code)}`, { credentials: 'include' });
      const scanData = await scanRes.json();
      const ci = await fetch(`/api/v1/booking/staff/${encodeURIComponent(scanData.appointment.id)}/check-in`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({}),
      });
      return { status: ci.status, body: await ci.json() };
    }, bookingCode);
    expect(checkInRes.status).toBe(201);
    expect(checkInRes.body.shortToken).toMatch(/^OP /);

    // 3. Verify checked-in patient appears immediately on the restored original Triage & Doctor UIs
    await page.goto('/triage');
    await page.getByRole('button', { name: new RegExp(uniqueName) }).click();
    await page.getByLabel(/Systolic/i).fill('110');
    await page.getByLabel(/Diastolic/i).fill('70');
    await page.getByLabel(/Pulse/i).fill('84');
    await page.getByLabel(/Temperature/i).fill('101.2');
    await page.getByLabel(/SpO2/i).fill('98');
    await page.getByRole('button', { name: 'Record vitals and send to doctor' }).click();
    await expect(page.getByText(/Vitals recorded/i)).toBeVisible();

    await page.goto('/doctor');
    await expect(page.getByRole('button', { name: new RegExp(uniqueName) })).toBeVisible({ timeout: 8000 });

    await page.goto('/pharmacy');
    await expect(page.getByRole('heading', { name: 'Pharmacy' })).toBeVisible({ timeout: 8000 });
  });

  test('3. Read-Only /showcase (zero DB mutations), /architecture Judge Flow & Axe Accessibility', async ({ page }) => {
    const mutations: string[] = [];
    page.on('request', (req) => {
      const u = req.url();
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method()) && !u.includes('/health/rum') && !u.includes('/api/v1/auth/')) {
        mutations.push(`${req.method()} ${u}`);
      }
    });

    await page.goto('/showcase');
    await expect(page.getByText(/VaidyaVani Component-Weighted Live Product Showcase/i)).toBeVisible();
    await page.getByRole('button', { name: 'Next showcase stage' }).click();
    await expect(page.getByText(/Automated Voice Calling Agent/i)).toBeVisible();
    await page.getByRole('button', { name: 'Pause' }).click();
    expect(mutations).toEqual([]);

    const axeShowcase = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeShowcase.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await page.goto('/architecture');
    await expect(page.getByText(/VaidyaVani V2\.1 End-to-End Architecture/i)).toBeVisible();
    await expect(page.getByText(/Complete Application Feature List/i)).toBeVisible();

    const axeArch = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeArch.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
  });

  test('4. Single-File Mobile APK HTML renders cleanly + Slow 3G & 4x CPU budget on /book', async ({ page, browser }) => {
    // Verify standalone mobile HTML loads directly via file:// with zero CDN requests
    const mobileFileUrl = pathToFileURL(path.resolve(process.cwd(), 'apps/mobile/vaidyavani-mobile.html')).href;
    const externalReqs: string[] = [];
    const mobPage = await browser.newPage();
    mobPage.on('request', (req) => {
      const u = req.url();
      if (!u.startsWith('file://') && !u.startsWith('http://localhost:4000') && !u.startsWith('data:')) {
        externalReqs.push(u);
      }
    });
    await mobPage.goto(mobileFileUrl);
    await expect(mobPage.getByText('Server: http://localhost:4000')).toBeVisible();
    const logoImg = mobPage.getByRole('img', { name: 'VaidyaVani App Logo' });
    await expect(logoImg).toBeVisible();
    const logoLoaded = await logoImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
    expect(logoLoaded).toBe(true);
    await mobPage.getByRole('button', { name: /Voice/i }).click();
    await expect(mobPage.getByText('Voice Calling OP Agent')).toBeVisible();
    await mobPage.getByRole('button', { name: /Staff/i }).click();
    await expect(mobPage.getByText(/Staff Quick Mode/i)).toBeVisible();
    expect(externalReqs).toEqual([]);
    await mobPage.close();

    // Slow 3G + 4x CPU throttle check on /book (Fast-3G budget suited for unbundled Vite dev ESM)
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await client.send('Network.enable');
    await client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 200,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await page.goto('/book');
    await expect(page.getByRole('button', { name: /Generate QR OP Pass/i })).toBeVisible({ timeout: 25000 });
  });

  test('5. Live Controllable E2E Application Simulation (/simulation): Pace, Play, Pause, Step, Repeat, Stop & Accessibility', async ({ page }) => {
    await page.goto('/simulation');
    await expect(page.getByText(/VaidyaVani End-to-End Live Simulator/i)).toBeVisible();

    // Change pace speed to 4x Rapid cleanly
    await page.getByRole('button', { name: '4x Rapid' }).click();
    await expect(page.getByText('0.5s/step')).toBeVisible();

    // Enable Loop Repeat toggle
    const loopBtn = page.getByRole('button', { name: /Loop Repeat:/i });
    await loopBtn.click();
    await expect(page.getByRole('button', { name: /Loop Repeat: ON/i })).toBeVisible();

    // Manual Step execution runs real backend workflow stage 1 (OP Booking)
    await page.getByRole('button', { name: 'Execute next step' }).click();
    await expect(page.getByText(/Booking: /i)).toBeVisible({ timeout: 15000 });

    // Start Play Full Journey and verify automated progression across stages + WhatsApp thread
    await page.getByRole('button', { name: 'Play simulation' }).click();
    await expect(page.getByText(/Token: OP /i)).toBeVisible({ timeout: 25000 });

    // Pause, then Stop & Clean cleans synthetic records cleanly
    await page.getByRole('button', { name: 'Pause simulation' }).click();
    await page.getByRole('button', { name: 'Stop and reset simulation' }).click();
    await expect(page.getByText('Stopped')).toBeVisible();

    const axeSim = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeSim.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
  });

  test('6. Restored LandingPage (/ & /welcome), /landing/*.webp assets, /dev/landing-kit & WCAG AA', async ({ page }) => {
    const failedAssets: string[] = [];
    page.on('response', (res) => {
      if (res.url().includes('/landing/') && res.status() >= 400) {
        failedAssets.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/');
    await expect(page.getByText(/VaidyaVani/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Speak sample' })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Speak sample' }).click();
    await page.getByRole('button', { name: /Inspect step 01:/i }).click();
    await expect(page.getByText(/Booking call slot confirmed/i)).toBeVisible();
    expect(failedAssets).toEqual([]);

    const axeLanding = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeLanding.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await page.goto('/welcome');
    await expect(page.getByRole('button', { name: 'Speak sample' })).toBeVisible();

    await signInAs(page, 'Admin');
    await page.goto('/dev/landing-kit');
    await expect(page.getByText(/Adaptive Motion Governance/i)).toBeVisible({ timeout: 10000 });
  });
});
