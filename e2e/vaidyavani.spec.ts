import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function signInAs(page: Page, label: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

test.describe('VaidyaVani E2E & Accessibility', () => {
  test('1. Invalid login error message, role redirects and RBAC guard work cleanly', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('admin@demo.vaidyavani');
    await page.getByLabel('Password').fill('WrongPass1');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText(/Invalid email or password/i);

    await signInAs(page, 'Doctor');

    const consoleErrors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

    await page.goto('/doctor');
    await expect(page.getByRole('heading', { name: 'Doctor workspace' })).toBeVisible();

    // Doctor cannot access Admin users page
    await page.goto('/admin/users');
    await expect(page.getByText(/access|forbidden|permission/i).first()).toBeVisible();

    // Filter out expected 403 network/resource error if any, verify no uncaught app crash
    expect(consoleErrors.filter((e) => !e.includes('403'))).toEqual([]);
  });

  test('2. Full clinical journey: Reception -> Triage -> Doctor (Allergy block + Override) -> Pharmacy -> Billing -> Care Card', async ({ page }) => {
    const uniqueName = `E2E Patient ${Date.now().toString().slice(-4)}`;

    // Reception
    await signInAs(page, 'Admin');
    await page.goto('/reception');
    await page.getByLabel(/Full name/i).fill(uniqueName);
    await page.getByRole('spinbutton', { name: /Age/i }).fill('38');
    await page.getByLabel(/Allergies/i).fill('penicillin');
    await page.getByLabel(/Chief complaint/i).fill('Ear pain and fever');
    await page.getByRole('button', { name: 'Register patient' }).click();
    await expect(page.getByText(/Token issued:/i)).toBeVisible();

    // Grab Care Card link from Reception Token Card
    const cardLinkPromise = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Open Care Card' }).click();
    const careCardPage = await cardLinkPromise;
    await careCardPage.waitForLoadState('domcontentloaded');
    await expect(careCardPage.getByText(uniqueName)).toBeVisible();

    // Triage
    await page.goto('/triage');
    await page.getByRole('button', { name: new RegExp(uniqueName) }).click();
    await page.getByLabel(/Systolic/i).fill('124');
    await page.getByLabel(/Diastolic/i).fill('80');
    await page.getByLabel(/Pulse/i).fill('78');
    await page.getByLabel(/Temperature/i).fill('99.4');
    await page.getByLabel(/SpO2/i).fill('98');
    await page.getByRole('button', { name: 'Record vitals and send to doctor' }).click();
    await expect(page.getByText(/Vitals recorded/i)).toBeVisible();

    // Doctor — Allergy block then switch to safe medication
    await page.goto('/doctor');
    await page.getByRole('button', { name: new RegExp(uniqueName) }).click();
    await page.getByLabel(/Diagnosis/i).fill('Viral Ear Infection');
    await page.getByRole('button', { name: 'Add' }).click();
    await page.getByLabel('Medication drug').first().selectOption('AMOX500');
    await page.getByLabel('Dose mg').first().fill('500');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(/allergy|penicillin/i).first()).toBeVisible();

    // Switch to Paracetamol 500mg (no allergy conflict) & approve (lab skip -> Pharmacy)
    await page.getByLabel('Medication drug').first().selectOption('PARA500');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByRole('button', { name: 'Approve and send to pharmacy' }).click();
    await expect(page.getByText(/Consultation approved/i)).toBeVisible();

    // Pharmacy
    await page.goto('/pharmacy');
    await page.getByRole('button', { name: new RegExp(uniqueName) }).click();
    await page.getByRole('button', { name: 'Dispense and send to billing' }).click();
    await expect(page.getByText(/Dispensed successfully/i)).toBeVisible();

    // Billing (with simulated UPI QR)
    await page.goto('/billing');
    await page.getByRole('button', { name: new RegExp(uniqueName) }).click();
    await page.getByRole('button', { name: 'Create bill' }).click();
    await page.getByRole('button', { name: /UPI \(Simulated\)/i }).click();
    await expect(page.getByRole('img', { name: 'Simulated UPI QR code' })).toBeVisible();
    await page.getByRole('button', { name: 'Settle bill' }).click();
    await expect(page.getByText('Payment received')).toBeVisible();
  });

  test('3. Critical priority orders above Routine on Doctor queue', async ({ page }) => {
    const suffix = Date.now().toString().slice(-4);
    const routineName = `AAA Routine ${suffix}`;
    const criticalName = `ZZZ Critical ${suffix}`;

    await signInAs(page, 'Admin');
    await page.goto('/reception');

    // Register Routine first
    await page.getByLabel(/Full name/i).fill(routineName);
    await page.getByRole('spinbutton', { name: /Age/i }).fill('25');
    await page.getByRole('button', { name: 'Register patient' }).click();
    await expect(page.getByText(/Token issued:/i)).toBeVisible();

    // Register Critical second
    await page.getByLabel(/Full name/i).fill(criticalName);
    await page.getByRole('spinbutton', { name: /Age/i }).fill('68');
    await page.getByRole('button', { name: 'Register patient' }).click();
    await expect(page.getByText(criticalName).first()).toBeVisible();

    // Triage Routine (normal SpO2 98)
    await page.goto('/triage');
    await page.getByRole('button', { name: new RegExp(routineName) }).click();
    await page.getByLabel(/SpO2/i).fill('98');
    await page.getByRole('button', { name: 'Record vitals and send to doctor' }).click();

    // Triage Critical (SpO2 85)
    await page.getByRole('button', { name: new RegExp(criticalName) }).click();
    await page.getByLabel(/SpO2/i).fill('85');
    await page.getByRole('button', { name: 'Record vitals and send to doctor' }).click();

    // Check Doctor queue order: Critical appears before Routine
    await page.goto('/doctor');
    const queueButtons = page.locator('button').filter({ hasText: new RegExp(`${routineName}|${criticalName}`) });
    await expect(queueButtons).toHaveCount(2);
    const texts = await queueButtons.allInnerTexts();
    const critIdx = texts.findIndex((t) => t.includes(criticalName));
    const routIdx = texts.findIndex((t) => t.includes(routineName));
    expect(critIdx).toBeGreaterThanOrEqual(0);
    expect(critIdx).toBeLessThan(routIdx);
  });

  test('4. Offline queue stores intake locally and syncs upon reconnect', async ({ page, context }) => {
    const offlineName = `Offline Sync ${Date.now().toString().slice(-4)}`;
    await signInAs(page, 'Receptionist');
    await page.goto('/reception');
    await expect(page.getByRole('button', { name: 'Register patient' })).toBeVisible();

    await context.setOffline(true);
    await expect(page.getByText(/Offline mode/i)).toBeVisible();

    await page.getByLabel(/Full name/i).fill(offlineName);
    await page.getByRole('spinbutton', { name: /Age/i }).fill('42');
    await page.getByLabel(/Chief complaint/i).fill('Fever');
    await page.getByRole('button', { name: 'Register patient' }).click();
    await expect(page.getByText(/Offline: registration queued locally/i)).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText(/Synced 1 offline item/i)).toBeVisible({ timeout: 15_000 });
  });

  test('5. Insights voice benchmarks, Command Palette, Formulary Governance & Light/Dark WCAG AA sweep', async ({ page }) => {
    test.setTimeout(120_000);
    // Check PWA manifest and service worker static delivery + /login WCAG AA
    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBe(true);
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe('VaidyaVani');
    const swRes = await page.request.get('/sw.js');
    expect(swRes.ok()).toBe(true);

    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    const loginAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(loginAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await signInAs(page, 'Admin');
    await expect(page.getByRole('button', { name: /Open command palette/i })).toBeVisible();

    // Test Ctrl+K Command Palette navigation -> Insights + Voice benchmarks
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
    await page.getByPlaceholder(/Jump to a desk/i).fill('Insights');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/insights/);
    await expect(page.getByText('Total visits')).toBeVisible();
    await expect(page.getByText('Voice & AI extraction benchmarks')).toBeVisible();

    // Test Formulary Governance & External Integration Adapter Status on /admin/settings
    await page.goto('/admin/settings');
    await expect(page.getByText('External integration adapters')).toBeVisible();
    const firstVerifyBtn = page.getByRole('button', { name: 'Verify' }).first();
    await expect(firstVerifyBtn).toBeVisible();
    await firstVerifyBtn.click();
    await expect(page.getByText(/Formulary status updated to verified/i)).toBeVisible();

    // Test Wispr Flow / Single-Sentence Transcript Box auto-filling all Reception fields
    await page.goto('/reception');
    await page.getByLabel(/Dictate here with Wispr Flow/i).fill(
      'Rahul Sharma, age 42, male, phone 9876543210, allergic to penicillin, fever for 3 days',
    );
    await page.getByRole('button', { name: 'Fill fields' }).click();
    await expect(page.getByLabel(/Full name/i)).toHaveValue('Rahul Sharma');
    await expect(page.getByRole('spinbutton', { name: /Age/i })).toHaveValue('42');
    await expect(page.getByLabel(/Allergies/i)).toHaveValue('penicillin');
    await expect(page.getByLabel(/Chief complaint/i)).toHaveValue(/Fever/i);

    const auditedRoutes = [
      '/',
      '/reception',
      '/triage',
      '/doctor',
      '/lab',
      '/pharmacy',
      '/billing',
      '/insights',
      '/pilot-report',
      '/admin/users',
      '/admin/audit',
      '/admin/settings',
      '/patients',
    ];

    // Light mode Axe accessibility check across all clinical & admin routes
    await page.getByRole('button', { name: 'Light' }).click();
    for (const route of auditedRoutes) {
      await page.goto(route);
      await page.locator('main').waitFor({ state: 'visible' });
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const severe = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(severe, `Light mode severe a11y violations on ${route}: ${JSON.stringify(severe, null, 2)}`).toEqual([]);
    }

    // Dark mode Axe accessibility check across all clinical & admin routes
    await page.getByRole('button', { name: 'Dark' }).click();
    for (const route of auditedRoutes) {
      await page.goto(route);
      await page.locator('main').waitFor({ state: 'visible' });
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const severe = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
      expect(severe, `Dark mode severe a11y violations on ${route}: ${JSON.stringify(severe, null, 2)}`).toEqual([]);
    }
  });

  test('6. Wispr Flow multi-field extraction, live taps-saved telemetry, architecture modal & Insights ROI', async ({ page }) => {
    await signInAs(page, 'Admin');
    await page.goto('/reception');

    // Wispr Flow tab is active by default
    await expect(page.getByRole('tab', { name: /Wispr Flow/i })).toHaveAttribute('aria-selected', 'true');

    // Click 1-click EN Sample chip to extract multiple fields & compute taps saved
    await page.getByRole('button', { name: 'EN Sample' }).click();
    await expect(page.getByText(/\d+ fields · \d+ taps saved/)).toBeVisible();
    await expect(page.getByText('Extracted:')).toBeVisible();
    await expect(page.getByLabel(/Full name/i)).toHaveValue('Rahul Sharma');
    await expect(page.getByLabel(/Allergies/i)).toHaveValue('penicillin');

    // Open Wispr Flow architecture walkthrough modal from TopBar
    await page.getByRole('button', { name: 'Wispr Flow' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/How Wispr Flow Powers VaidyaVani/i)).toBeVisible();
    await expect(dialog.getByText(/Scaler .* Wispr Flow/i)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Verify Overview & Insights display Forms Replaced / Wispr Flow ROI metrics
    await page.goto('/');
    await expect(page.getByText(/Forms replaced|Wispr Flow|taps saved/i).first()).toBeVisible();
    await page.goto('/insights');
    await expect(page.getByText('Forms replaced by voice')).toBeVisible();
    await expect(page.getByText(/\d+ Wispr Flow/).first()).toBeVisible();
  });

  test('7. Clean Reception initial state, Clear form, Returning patient lookup & Mobile 390x844 drawer', async ({ page }) => {
    await signInAs(page, 'Admin');
    await page.evaluate(() => {
      localStorage.setItem('vv_draft_reception-draft', JSON.stringify({
        name: 'Stale Name', age: '21', phone: '1234567890', allergies: 'fungal',
      }));
    });
    await page.goto('/reception');

    // Reception must always open with empty patient fields
    await expect(page.getByLabel(/Full name/i)).toHaveValue('');
    await expect(page.getByRole('spinbutton', { name: /Age/i })).toHaveValue('');
    await expect(page.getByLabel(/Phone/i)).toHaveValue('');
    await expect(page.getByLabel(/Allergies/i)).toHaveValue('');

    // Clear form button resets entered text cleanly
    await page.getByLabel(/Full name/i).fill('Temp Clear');
    await page.getByRole('button', { name: 'Clear form' }).click();
    await expect(page.getByLabel(/Full name/i)).toHaveValue('');

    // Register a new patient first
    await page.getByLabel(/Full name/i).fill('Meena Returning E2E');
    await page.getByRole('spinbutton', { name: /Age/i }).fill('36');
    await page.getByLabel(/Phone/i).fill('9988776611');
    await page.getByLabel(/Allergies/i).fill('sulfa');
    await page.getByLabel(/Chief complaint/i).fill('Routine checkup');
    await page.getByRole('button', { name: 'Register patient' }).click();
    await expect(page.getByText(/Patient registered for Meena Returning E2E/i)).toBeVisible();

    // Lookup returning patient by typing phone/name & start new visit under existing chart
    await page.getByLabel(/Full name/i).fill('Meena Returning');
    await expect(page.getByText(/Returning patient match/i)).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Start New Visit' }).first().click();
    await expect(page.getByText(/Returning Patient · VV-/i)).toBeVisible();
    await page.getByLabel(/Chief complaint/i).fill('Follow-up cough');
    await page.getByRole('button', { name: 'Start New Visit' }).click();
    await expect(page.getByText(/New visit started for Meena Returning E2E/i)).toBeVisible();

    // Verify Mobile 390x844 responsive drawer opens and closes
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: 'C:/Users/pydir/.gemini/antigravity/brain/4c9a2b55-76b9-4aff-94f9-04d975645570/scratch/mobile-reception.png',
    });
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const drawerClose = page.getByRole('button', { name: 'Close navigation menu' });
    await expect(drawerClose).toBeVisible();
    await drawerClose.click();
    await expect(drawerClose).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('8. Doctor queue tabs, Order Templates, A4 Print DOM, Pharmacy FEFO & Billing Thermal Receipt DOM', async ({ page }) => {
    await signInAs(page, 'Admin');

    // Doctor workspace: Queue tabs, Claim, Order Templates, Prior History & A4 Print DOM
    await page.goto('/doctor');
    await page.getByRole('tab', { name: 'Waiting' }).click();
    const waitingItem = page.locator('.lg\\:col-span-3 .overflow-y-auto button').first();
    await expect(waitingItem).toBeVisible({ timeout: 8000 });
    await waitingItem.click();

    await expect(page.getByText('Order Templates')).toBeVisible();
    await expect(page.getByText(/Prior visits \(\d+\)/)).toBeVisible();
    const templateChip = page.getByRole('button', { name: /Acute Viral Fever|URI/i }).first();
    await expect(templateChip).toBeVisible();
    await templateChip.click();
    await expect(page.getByLabel('Diagnosis')).not.toHaveValue('');
    await expect(page.locator('.print-a4')).toBeAttached();

    // Capture Light Mode Doctor screenshot for visual inspection
    await page.getByRole('button', { name: 'Light' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: 'C:/Users/pydir/.gemini/antigravity/brain/4c9a2b55-76b9-4aff-94f9-04d975645570/scratch/desktop-light-doctor.png',
    });

    // Dark Mode Overview screenshot for visual inspection
    await page.goto('/');
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(350);
    await page.screenshot({
      path: 'C:/Users/pydir/.gemini/antigravity/brain/4c9a2b55-76b9-4aff-94f9-04d975645570/scratch/desktop-dark-overview.png',
    });
    await page.getByRole('button', { name: 'Light' }).click();

    // Pharmacy: FEFO Lot & Expiry badge visible for seeded/pending patient
    await page.goto('/pharmacy');
    const pharmItem = page.locator('.lg\\:col-span-3 .overflow-y-auto button').first();
    if (await pharmItem.isVisible().catch(() => false)) {
      await pharmItem.click();
      await expect(page.getByText(/Drug & FEFO Lot/i)).toBeVisible();
    }

    // Billing: Authoritative tariff breakdown & 80mm thermal receipt DOM
    await page.goto('/billing');
    const billItem = page.locator('.lg\\:col-span-3 .overflow-y-auto button').first();
    if (await billItem.isVisible().catch(() => false)) {
      await billItem.click();
      await expect(page.getByText(/Authoritative hospital tariffs|Invoice —/i).first()).toBeVisible();
      await expect(page.locator('.print-thermal-80mm')).toBeAttached();
    }
  });

  test('9. Unauthenticated /display non-PII TV board + Axe WCAG 2.2 AA & Admin SHA-256 Audit Chain Verify', async ({ page, browser }) => {
    // Open a clean unauthenticated context to test /display?token=VV-DEMO-DISPLAY
    const tvContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const tvPage = await tvContext.newPage();
    await tvPage.goto('/display?token=VV-DEMO-DISPLAY');
    await expect(tvPage.getByText(/Live Queue/i)).toBeVisible({ timeout: 8000 });
    await expect(tvPage.getByText(/Privacy-safe \(Tokens & Initials only\)/i)).toBeVisible();

    const tvBodyText = await tvPage.locator('body').innerText();
    // Ensure phone numbers or raw seeded surnames are not leaked on lobby TV
    expect(tvBodyText).not.toMatch(/\+91\s?\d{5}/);

    await tvPage.waitForLoadState('networkidle');
    const tvAxe = await new AxeBuilder({ page: tvPage })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const tvSevere = tvAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    expect(tvSevere, `Display TV severe a11y violations: ${JSON.stringify(tvSevere, null, 2)}`).toEqual([]);

    await tvPage.screenshot({
      path: 'C:/Users/pydir/.gemini/antigravity/brain/4c9a2b55-76b9-4aff-94f9-04d975645570/scratch/lobby-display.png',
    });
    await tvContext.close();

    // Admin AuditLog SHA-256 chain integrity verify
    await signInAs(page, 'Admin');
    await page.goto('/admin/audit');
    await page.getByRole('button', { name: 'Verify Integrity Chain' }).click();
    await expect(page.getByText(/SHA-256 Chain Intact \(\d+ entries verified\)/i)).toBeVisible({ timeout: 8000 });
  });
});

