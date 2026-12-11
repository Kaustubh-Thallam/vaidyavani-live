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

  test('7. Clean Reception initial state, Clear form, Returning patient lookup & Mobile 390x844 drawer', async ({ page }, testInfo) => {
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
      path: testInfo.outputPath('mobile-reception.png'),
    });
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const drawerClose = page.getByRole('button', { name: 'Close navigation menu' });
    await expect(drawerClose).toBeVisible();
    await drawerClose.click();
    await expect(drawerClose).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('8. Doctor queue tabs, Order Templates, A4 Print DOM, Pharmacy FEFO & Billing Thermal Receipt DOM', async ({ page }, testInfo) => {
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
      path: testInfo.outputPath('desktop-light-doctor.png'),
    });

    // Dark Mode Overview screenshot for visual inspection
    await page.goto('/');
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(350);
    await page.screenshot({
      path: testInfo.outputPath('desktop-dark-overview.png'),
    });
    await page.getByRole('button', { name: 'Light' }).click();

    // Pharmacy: FEFO Lot & Expiry badge visible for seeded/pending patient
    await page.goto('/pharmacy');
    const pharmItem = page.locator('.lg\\:col-span-3 .overflow-y-auto button').first();
    if (await pharmItem.isVisible().catch(() => false)) {
      await pharmItem.click();
      await expect(page.getByText(/Drug(?:, Look)? & FEFO Lot/i)).toBeVisible();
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

  test('9. Unauthenticated /display non-PII TV board + Axe WCAG 2.2 AA & Admin SHA-256 Audit Chain Verify', async ({ page, browser }, testInfo) => {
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
      path: testInfo.outputPath('lobby-display.png'),
    });
    await tvContext.close();

    // Admin AuditLog SHA-256 chain integrity verify
    await signInAs(page, 'Admin');
    await page.goto('/admin/audit');
    await page.getByRole('button', { name: 'Verify Integrity Chain' }).click();
    await expect(page.getByText(/SHA-256 Chain Intact \(\d+ entries verified\)/i)).toBeVisible({ timeout: 8000 });
  });

  test('10. Phase 1 V2: Reception fee estimate & reading help, Triage P1-P5 confirm, Pharmacy verify formulary, Insights Live vs Demo toggle', async ({ page }) => {
    await signInAs(page, 'Admin');
    await page.goto('/reception');

    // Upfront fee estimate card visible
    await expect(page.getByText(/Estimated OPD fee today: ₹/i)).toBeVisible({ timeout: 8000 });

    // Fill V2 demographics including readingHelp & caregiver, submit, check OP token & pre-consult Care Card honesty
    await page.getByLabel(/Full name/i).fill('Sita Devi Phase1');
    await page.getByRole('spinbutton', { name: /Age/i }).fill('62');
    await page.getByLabel(/Reading & schedule help/i).selectOption('yes');
    await page.getByLabel(/Caregiver name/i).fill('Ramu Devi');
    await page.getByRole('button', { name: 'Register patient' }).click();

    await expect(page.getByText(/Token issued: OP \d+/i)).toBeVisible({ timeout: 8000 });
    const ccLink = page.getByRole('button', { name: 'Open Care Card' });
    await expect(ccLink).toBeVisible();

    const [ccTab] = await Promise.all([
      page.waitForEvent('popup'),
      ccLink.click(),
    ]);
    await ccTab.waitForLoadState('domcontentloaded');
    await expect(ccTab.getByText(/Pre-consultation status/i)).toBeVisible({ timeout: 8000 });
    await expect(ccTab.getByText('Attending Doctor')).toHaveCount(0);
    await ccTab.close();

    // Triage priority P1-P5 confirm with reason
    await page.context().clearCookies();
    await signInAs(page, 'Nurse');
    await page.goto('/triage');
    await page.getByText('Sita Devi Phase1').first().click();
    await page.getByLabel(/Systolic/i).fill('138');
    await page.getByLabel(/Diastolic/i).fill('86');
    await page.locator('#triage-priority-override').selectOption('P2');
    await page.getByLabel(/Confirm\/override reason/i).fill('Elderly caregiver-assisted chest tightness');
    await page.getByRole('button', { name: 'Record vitals and send to doctor' }).click();
    await expect(page.getByText(/Vitals recorded\. Priority: P2/i)).toBeVisible({ timeout: 8000 });

    // Pharmacist: Unverified rules badge & inline Verify action on /pharmacy
    await page.context().clearCookies();
    await signInAs(page, 'Pharmacist');
    await page.goto('/pharmacy');
    const firstRxPatient = page.locator('.lg\\:col-span-3 .overflow-y-auto button').first();
    await firstRxPatient.click();
    const unverifiedBadge = page.getByText('Unverified rules').first();
    await expect(unverifiedBadge).toBeVisible({ timeout: 8000 });
    const verifyBtn = page.getByRole('button', { name: 'Verify', exact: true }).first();
    if (await verifyBtn.isVisible().catch(() => false)) {
      await verifyBtn.click();
      await expect(page.getByText(/Verified formulary rules/i)).toBeVisible({ timeout: 8000 });
    }

    // Insights Live vs Demo Seed telemetry toggle
    await page.context().clearCookies();
    await signInAs(page, 'Admin');
    await page.goto('/insights');
    await expect(page.getByRole('button', { name: 'Live clinic only' })).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Include demo seed' }).click();
    await expect(page.getByText(/Voice & AI extraction benchmarks/i)).toBeVisible({ timeout: 8000 });
  });

  test('11. Phase 2 Turn Tracker: public /t/:code step-out & rejoin, Chaos Day live update, Call Next, Attendant Marshal & Outbox/IVR Lab + Axe WCAG AA', async ({ page, browser }, testInfo) => {
    const ptName = `Tracker E2E ${Date.now().toString().slice(-4)}`;
    await signInAs(page, 'Admin');

    // 1. Register patient with notification consent -> extract Turn Tracker code
    await page.goto('/reception');
    await page.getByLabel(/Full name/i).fill(ptName);
    await page.getByRole('spinbutton', { name: /Age/i }).fill('44');
    await page.getByLabel(/Phone/i).fill('9876541234');
    await page.getByLabel(/Opt-in: queue & follow-up SMS\/WhatsApp reminders/i).check();
    await page.getByLabel(/Chief complaint/i).fill('Persistent cough and fever');
    await page.getByRole('button', { name: 'Register patient' }).click();

    const trackerBtn = page.getByRole('button', { name: /Turn Tracker \([0-9A-Z]{8}\)/i });
    await expect(trackerBtn).toBeVisible({ timeout: 8000 });
    const btnText = await trackerBtn.innerText();
    const codeMatch = btnText.match(/\(([0-9A-Z]{8})\)/);
    expect(codeMatch).toBeTruthy();
    const code = codeMatch![1];

    // Nurse triages patient into Doctor waiting queue so Tracker reflects consultation cabin timing
    await page.goto('/triage');
    await page.getByText(ptName).first().click();
    await page.getByLabel(/Systolic/i).fill('126');
    await page.getByLabel(/Diastolic/i).fill('82');
    await page.getByRole('button', { name: 'Record vitals and send to doctor' }).click();
    await expect(page.getByText(/Vitals recorded/i)).toBeVisible({ timeout: 8000 });

    // 2. Open unauthenticated public mobile Turn Tracker (/t/:code) in 390x844 mobile viewport
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    await mobPage.goto(`/t/${code}`);
    await expect(mobPage.getByText('Live Turn Tracker')).toBeVisible({ timeout: 8000 });
    await expect(mobPage.getByText(new RegExp(`Code: ${code}`))).toBeVisible();
    // Ensure zero patient full name leaks onto public tracker URL
    expect(await mobPage.locator('body').innerText()).not.toContain(ptName);

    // Toggle HI / TE / Large text & open Explainer Modal
    await mobPage.getByRole('button', { name: 'HI', exact: true }).click();
    await expect(mobPage.getByText('लाइव नंबर ट्रैकर')).toBeVisible();
    await mobPage.getByRole('button', { name: 'EN', exact: true }).click();
    await mobPage.getByRole('button', { name: 'How we decide order' }).click();
    await expect(mobPage.getByRole('dialog')).toBeVisible();
    await mobPage.getByRole('button', { name: 'Close' }).click();

    // Step out for 20m -> then I'm back / I'm here
    await mobPage.getByRole('button', { name: /stepping out for 20 min/i }).click();
    await expect(mobPage.getByText(/Stepped out mode active/i)).toBeVisible({ timeout: 8000 });
    await mobPage.getByRole('button', { name: /I'm back \/ I'm here/i }).click();
    await expect(mobPage.getByText(/Welcome back! You are active/i)).toBeVisible({ timeout: 8000 });

    // Axe WCAG 2.2 AA sweep on mobile public Turn Tracker (Light mode)
    await mobPage.waitForLoadState('networkidle');
    const mobAxe = await new AxeBuilder({ page: mobPage }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(mobAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await mobPage.screenshot({ path: testInfo.outputPath('mobile-tracker.png') });

    // 3. Admin triggers Chaos Day -> check live Overview Queue Health & Lobby Display emergency + delay banners
    await page.goto('/');
    await expect(page.getByText('Queue Health & Turn Tracker Pulse')).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Chaos Day Demo' }).click();
    await expect(page.getByText(/Chaos Day injected:/i)).toBeVisible({ timeout: 8000 });

    await mobPage.reload();
    await expect(mobPage.getByText(/Schedule update:/i)).toBeVisible({ timeout: 8000 });
    await mobCtx.close();

    // Check Lobby Display TV emergency + 10ft layout + QR
    await page.goto('/display?token=VV-DEMO-DISPLAY');
    await expect(page.getByText(/Emergency priority patient being attended/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(/Track Live on Your Phone/i)).toBeVisible();

    // 4. Doctor Call Next + Attendant Marshal + Admin Outbox/IVR + Axe Sweep (Light + Dark)
    await page.goto('/doctor');
    await page.getByRole('button', { name: 'Call next' }).click();
    await expect(page.getByText(/Called OP \d+ into cabin|No waiting triaged/i)).toBeVisible({ timeout: 8000 });

    await page.goto('/attendant');
    await expect(page.getByRole('heading', { name: 'Floor Queue Marshal' })).toBeVisible({ timeout: 8000 });
    await page.waitForLoadState('networkidle');
    const attAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(attAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await page.goto('/admin/outbox');
    await expect(page.getByRole('heading', { name: 'Notification Outbox & IVR Lab' })).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Send Dry-Run Message' }).click();
    await expect(page.getByText(/Dry-run WHATSAPP payload logged/i)).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Simulate Missed Call Readout' }).click();
    await expect(page.getByText(/MATCHED TOKEN|NO MATCH/i)).toBeVisible({ timeout: 8000 });

    // Verify Dark Mode WCAG 2.2 AA contrast on Outbox page
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(300);
    const outboxDarkAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(outboxDarkAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light' }).click();
  });

  test('12. Phase 3 Dawa Saathi: Fractional/Food Rx -> Receive Stock Batch -> Pack Plan & Kit C Teach-Back -> Slot Print -> Public /m/:code Unlock, Pill Finder, Dose Ack & Axe Light/Dark', async ({ page, browser }, testInfo) => {
    const ptName = `Dawa Elder ${Date.now().toString().slice(-4)}`;
    const fontResponses: Array<{ url: string; status: number }> = [];
    page.on('response', (res) => {
      if (res.url().includes('/fonts/') && res.url().endsWith('.woff2')) {
        fontResponses.push({ url: res.url(), status: res.status() });
      }
    });

    // 1. Register elder Kit C patient with phone ending in 7889 + birthYear 1958 + readingHelp yes
    await signInAs(page, 'Admin');
    await page.goto('/reception');
    await page.getByLabel(/Full name/i).fill(ptName);
    await page.getByRole('spinbutton', { name: /Age/i }).fill('68');
    await page.getByLabel(/Birth year/i).fill('1958');
    await page.getByLabel(/Phone/i).fill('+919848077889');
    await page.getByLabel(/Reading & schedule help/i).selectOption('yes');
    await page.getByLabel(/Chief complaint/i).fill('Diabetes review and joint pain');
    await page.getByRole('button', { name: 'Register patient' }).click();

    const hubBtn = page.getByRole('button', { name: /Medicine Hub \([0-9A-Z]{8}\)/i });
    await expect(hubBtn).toBeVisible({ timeout: 8000 });
    const medCodeMatch = (await hubBtn.innerText()).match(/\(([0-9A-Z]{8})\)/);
    expect(medCodeMatch).toBeTruthy();
    const medCode = medCodeMatch![1];

    // 2. Nurse triage
    await page.goto('/triage');
    await page.getByRole('button', { name: new RegExp(ptName) }).click();
    await page.getByLabel(/Systolic/i).fill('134');
    await page.getByLabel(/Diastolic/i).fill('84');
    await page.getByRole('button', { name: 'Record vitals and send to doctor' }).click();
    await expect(page.getByText(/Vitals recorded/i)).toBeVisible({ timeout: 8000 });

    // 3. Doctor prescribes half-tablet Paracetamol 500mg (0.5 after food) + Glimepiride 1mg (1 before food)
    await page.goto('/doctor');
    await page.getByRole('button', { name: new RegExp(ptName) }).click();
    await page.getByLabel('Diagnosis').fill('Type 2 DM + knee pain');
    await page.getByRole('button', { name: 'Add' }).click();
    await page.getByLabel('Medication drug').first().selectOption('PARA500');
    await page.getByLabel('Dose mg').first().fill('250');
    await page.getByLabel('Quantity per dose').first().fill('0.5');
    await page.getByLabel('Food timing').first().selectOption('after_food');

    await page.getByRole('button', { name: 'Add' }).click();
    await page.getByLabel('Medication drug').nth(1).selectOption('GLIM1');
    await page.getByLabel('Dose mg').nth(1).fill('1');
    await page.getByLabel('Frequency').nth(1).selectOption('OD');
    await page.getByLabel('Food timing').nth(1).selectOption('before_food');

    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('Consultation saved.')).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Approve and send to pharmacy' }).click();
    await expect(page.getByText(/Consultation approved/i)).toBeVisible({ timeout: 8000 });

    // 4. Pharmacy: Receive batch (appearance), check Kit C + Pack Plan, Pass Teach-Back, Print Slot Bags & Dispense
    await page.goto('/pharmacy');
    await page.getByRole('button', { name: 'Receive batch' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Batch number').fill(`E2E-LOT-${Date.now().toString().slice(-4)}`);
    await page.getByLabel('Colour').selectOption('green');
    await page.getByRole('button', { name: /Save batch & update stock/i }).click();
    await expect(page.getByText(/Received 50 units/i)).toBeVisible({ timeout: 8000 });

    await page.getByRole('button', { name: new RegExp(ptName) }).click();
    await expect(page.getByText(/Kit C · Score/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('heading', { name: 'Slot-Bag Pack Plan' })).toBeVisible({ timeout: 8000 });

    // Verify any unverified prescribed drug before printing slot bags
    while (await page.getByRole('button', { name: 'Verify', exact: true }).first().isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Verify', exact: true }).first().click();
      await page.waitForTimeout(250);
    }

    // Axe WCAG 2.2 AA sweep on /pharmacy in Light & Dark mode
    await page.waitForLoadState('networkidle');
    const pharmLightAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(pharmLightAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(250);
    const pharmDarkAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(pharmDarkAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light' }).click();

    // Stub window.print so Print Slot Bags DOM mounts without blocking dialog
    await page.evaluate(() => { window.print = () => {}; });
    await page.getByRole('button', { name: 'Print Slot Bags' }).click();
    await expect(page.locator('[data-testid="slot-bag-print-view"]')).toBeAttached({ timeout: 8000 });

    // Check Packed slot & complete mandatory Kit C Counter Teach-Back
    await page.getByRole('checkbox', { name: /Packed/i }).first().check();
    await page.getByRole('button', { name: 'Teach-Back Passed (Voice)' }).click();
    await expect(page.getByText(/Counter teach-back recorded/i)).toBeVisible({ timeout: 8000 });

    await page.getByRole('button', { name: 'Dispense and send to billing' }).click();
    await expect(page.getByText(/Dispensed successfully/i)).toBeVisible({ timeout: 8000 });

    // 5. Insights shows Dawa Saathi KPIs cleanly + WCAG AA check
    await page.goto('/insights');
    await expect(page.getByText('Dawa Saathi Medication Kits & Follow-Through')).toBeVisible({ timeout: 8000 });
    const insAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(insAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    // 6. Unauthenticated mobile /m/:code -> Zero PII -> Wrong PIN -> Unlock -> Pill Finder -> Dose Ack -> Axe
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    await mobPage.goto(`/m/${medCode}`);
    await expect(mobPage.getByText(/Unlock Your Personal Medicine Plan/i)).toBeVisible({ timeout: 8000 });
    expect(await mobPage.locator('body').innerText()).not.toContain(ptName);

    // Wrong PIN rejected
    await mobPage.getByLabel('4-digit PIN').fill('0000');
    await mobPage.getByRole('button', { name: 'Unlock Medicine Schedule' }).click();
    await expect(mobPage.getByRole('alert')).toContainText(/Incorrect 4-digit PIN/i);

    // Unlock with phone last 4 digits (7889)
    await mobPage.getByLabel('4-digit PIN').fill('7889');
    await mobPage.getByRole('button', { name: 'Unlock Medicine Schedule' }).click();
    await expect(mobPage.getByText(ptName)).toBeVisible({ timeout: 8000 });

    // Acknowledge morning dose
    await mobPage.getByRole('button', { name: 'Mark taken' }).first().click();
    await expect(mobPage.getByText('Taken (patient)')).toBeVisible({ timeout: 8000 });

    // Test Pill Finder: match round white Paracetamol vs unknown brown square refusal
    await mobPage.getByRole('button', { name: 'Pill Finder' }).click();
    await mobPage.getByRole('button', { name: 'round', exact: true }).click();
    await mobPage.getByRole('button', { name: 'white', exact: true }).click();
    await mobPage.getByRole('button', { name: 'Check against my active prescription' }).click();
    await expect(mobPage.getByText(/Matched in your prescription: Paracetamol 500mg/i)).toBeVisible({ timeout: 8000 });

    await mobPage.getByRole('button', { name: 'square', exact: true }).click();
    await mobPage.getByRole('button', { name: 'brown', exact: true }).click();
    await mobPage.getByRole('button', { name: 'Check against my active prescription' }).click();
    await expect(mobPage.getByText('Not in your prescription — Do NOT take')).toBeVisible({ timeout: 8000 });

    await mobPage.waitForLoadState('networkidle');
    const hubAxe = await new AxeBuilder({ page: mobPage }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(hubAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await mobPage.screenshot({ path: testInfo.outputPath('mobile-medicine-hub.png') });
    await mobCtx.close();

    // Check offline Noto fonts loaded cleanly with 200 status (zero broken external font requests)
    expect(fontResponses.every((f) => f.status === 200 || f.status === 304)).toBe(true);
  });

  test('13. Phase 4 motion kit, 3D lobby fallback, 4-page BookFlip, reduced-motion, 404 physics jar & Light/Dark WCAG AA', async ({ page, browser }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Non-admin role cannot access /dev/motion gallery (403 Access denied)
    await signInAs(page, 'Receptionist');
    await page.goto('/dev/motion');
    await expect(page.getByText('403')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Access denied')).toBeVisible();

    // 2. Reception desk renders LobbyScene cleanly and NEVER blocks intake form entry
    await page.goto('/reception');
    const lobbySection = page.locator('[aria-label="Live clinic lobby stream"]');
    await expect(lobbySection).toBeVisible({ timeout: 10_000 });
    const initialRenderer = await lobbySection.getAttribute('data-lobby-renderer');
    expect(['webgl-three', 'stage-parallax', 'fallback-25d']).toContain(initialRenderer);

    // Registration inputs must work immediately without waiting for any intro curtain
    await page.getByLabel(/Full name/i).fill('Motion Test Patient');
    await expect(page.getByLabel(/Full name/i)).toHaveValue('Motion Test Patient');

    // Collapse / Expand lobby control + persistent Calm mode toggle on Reception
    await page.getByRole('button', { name: 'Collapse' }).click();
    await expect(lobbySection).toHaveAttribute('data-lobby-renderer', 'collapsed');
    await page.getByRole('button', { name: 'Show lobby' }).click();
    await expect(lobbySection).not.toHaveAttribute('data-lobby-renderer', 'collapsed');

    await lobbySection.getByRole('button', { name: /^Calm mode$/i }).click();
    await expect(lobbySection).toHaveAttribute('data-lobby-renderer', 'fallback-25d');
    await page.reload();
    await expect(page.locator('[aria-label="Live clinic lobby stream"]')).toHaveAttribute('data-lobby-renderer', 'fallback-25d');
    await page.locator('[aria-label="Live clinic lobby stream"]').getByRole('button', { name: /Calm mode: ON/i }).click();

    // Light + Dark Axe WCAG 2.2 AA check on /reception with LobbyScene
    await page.waitForLoadState('networkidle');
    let axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(200);
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light' }).click();

    // 3. Sign out Receptionist, sign in as Admin and exercise /dev/motion gallery + Light/Dark Axe
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signInAs(page, 'Admin');
    await page.goto('/dev/motion');
    await expect(page.getByText('Motion Lab (/dev/motion)')).toBeVisible({ timeout: 8000 });

    await page.getByRole('button', { name: /Replay Silk Sweep/i }).click();
    await page.getByLabel('Pour fill percentage').fill('80');
    await page.getByRole('button', { name: /Trigger Block Shatter/i }).click();

    const galleryBook = page.locator('[data-book-mode]').first();
    await expect(galleryBook).toHaveAttribute('data-book-mode', 'flip');
    await page.getByRole('button', { name: 'Next page' }).first().click();
    await expect(page.getByText(/Page 2 of 4/i)).toBeVisible();
    await page.getByRole('button', { name: 'Scroll all pages' }).first().click();
    await expect(galleryBook).toHaveAttribute('data-book-mode', 'vertical');
    await page.getByRole('button', { name: 'Flip book view' }).first().click();
    await expect(galleryBook).toHaveAttribute('data-book-mode', 'flip');

    await page.waitForLoadState('networkidle');
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(200);
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light' }).click();

    // 4. Desktop Care Card & Medicine Hub 4-page BookFlip verification
    const ptName = `Flipbook Care ${Date.now().toString().slice(-4)}`;
    await page.goto('/reception');
    await page.getByLabel(/Full name/i).fill(ptName);
    await page.getByRole('spinbutton', { name: /Age/i }).fill('52');
    await page.getByLabel(/Phone/i).fill('+919848055123');
    await page.getByLabel(/Chief complaint/i).fill('Cough and mild fever');
    await page.getByRole('button', { name: 'Register patient' }).click();
    await expect(page.getByText(/Token issued:/i)).toBeVisible({ timeout: 8000 });

    const cardLinkPromise = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Open Care Card' }).click();
    const careCardPage = await cardLinkPromise;
    await careCardPage.waitForLoadState('domcontentloaded');
    await expect(careCardPage.getByText(ptName)).toBeVisible({ timeout: 8000 });
    const careBook = careCardPage.locator('[data-book-mode]');
    await expect(careBook).toHaveAttribute('data-book-mode', 'flip');
    await careCardPage.getByRole('button', { name: 'Next page' }).click();
    await expect(careCardPage.getByText(/Page 2 of 4/i)).toBeVisible();
    await careCardPage.waitForTimeout(450);
    await careCardPage.waitForLoadState('networkidle');
    const careAxe = await new AxeBuilder({ page: careCardPage }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(careAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await careCardPage.close();

    const medBtnText = await page.getByRole('button', { name: /Medicine Hub \([0-9A-Z]{8}\)/i }).innerText();
    const medCode = medBtnText.match(/\(([0-9A-Z]{8})\)/)![1];

    // Check desktop 4-page BookFlip on Medicine Hub (/m/:code)
    await page.goto(`/m/${medCode}`);
    await page.getByLabel('4-digit PIN').fill('5123');
    await page.getByRole('button', { name: 'Unlock Medicine Schedule' }).click();
    await expect(page.getByText(ptName)).toBeVisible({ timeout: 8000 });
    const hubBook = page.locator('[data-book-mode]');
    await expect(hubBook).toHaveAttribute('data-book-mode', 'flip');
    await page.getByRole('tab', { name: /Pill Finder/i }).click();
    await expect(page.getByText(/Which tablet is this/i)).toBeVisible();
    await page.waitForLoadState('networkidle');
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    // 5. 404 NotFoundPage physics pill jar + Axe
    await page.goto('/nonexistent-route-404');
    await expect(page.locator('[data-motion-pilljar]')).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('button', { name: 'Go to overview' })).toBeVisible();
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    // 6. OS prefers-reduced-motion: reduce forces 2.5D lobby, vertical BookFlip, and static SVG pill jar
    const reducedCtx = await browser.newContext({ reducedMotion: 'reduce' });
    const reducedPage = await reducedCtx.newPage();
    await signInAs(reducedPage, 'Admin');
    await reducedPage.goto('/dev/motion');
    await expect(reducedPage.locator('[aria-label="Live clinic lobby stream"]')).toHaveAttribute('data-lobby-renderer', 'fallback-25d');
    await expect(reducedPage.locator('[data-book-mode]').first()).toHaveAttribute('data-book-mode', 'vertical');
    await expect(reducedPage.locator('[data-motion-pilljar]')).toHaveAttribute('data-motion-pilljar', 'static-svg');
    await reducedCtx.close();

    expect(pageErrors).toEqual([]);
    // Filter out expected Chromium network resource logs for unauthenticated /auth/me & intentional 403 RBAC checks
    const unexpectedErrors = consoleErrors.filter((e) => !e.includes('403') && !e.includes('401'));
    expect(unexpectedErrors).toEqual([]);
  });

  test('14. Phase 5 hardening UI: feature flags, observability metrics, health probe, encrypted search & Light/Dark WCAG AA', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const healthRes = await page.request.get('/api/v1/health');
    expect(healthRes.ok()).toBe(true);
    expect(healthRes.headers()['x-request-id']).toBeTruthy();
    const healthJson = await healthRes.json();
    expect(healthJson.encryption?.enabled).toBe(true);
    expect(['replica_transaction', 'optimistic_fallback']).toContain(healthJson.transactionMode);
    expect(['redis', 'in-memory']).toContain(healthJson.socketAdapter);

    await signInAs(page, 'Admin');

    // Verify Admin Settings feature flags & hardening status card
    await page.goto('/admin/settings');
    await expect(page.getByText('Hardening, Scale & Encryption Status')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(/AES-256-GCM/i)).toBeVisible();

    const lobbyFlag = page.getByLabel('3D Reception Lobby View');
    await expect(lobbyFlag).toBeChecked();
    await lobbyFlag.uncheck();
    await page.getByRole('button', { name: /Save settings/i }).click();
    await expect(page.getByText(/Hospital settings & tariff schedule saved/i)).toBeVisible({ timeout: 8000 });
    await page.reload();
    await expect(page.getByLabel('3D Reception Lobby View')).not.toBeChecked();
    await page.getByLabel('3D Reception Lobby View').check();
    await page.getByRole('button', { name: /Save settings/i }).click();
    await expect(page.getByText(/Hospital settings & tariff schedule saved/i)).toBeVisible({ timeout: 8000 });

    await page.waitForLoadState('networkidle');
    let axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(200);
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light' }).click();

    // Verify Insights observability & priority-gaming security monitor card
    await page.goto('/insights');
    await expect(page.getByText('System Observability & Priority-Gaming Monitor')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(/Security Alert\(s\)/i)).toBeVisible();

    await page.waitForLoadState('networkidle');
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(200);
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light' }).click();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((e) => !e.includes('403') && !e.includes('401'))).toEqual([]);
  });

  test('15. Phase 6 product & business layer: /known-limits, <30m Onboarding Wizard CSV import, Branch Filter, Impact Economics & Measured ROI + WCAG AA', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Public Known Limits accessible from /login without auth + Light/Dark WCAG AA
    await page.goto('/login');
    await page.getByRole('link', { name: /Known Limits/i }).click();
    await page.waitForURL('**/known-limits');
    await expect(page.getByText(/VaidyaVani · Known Limits/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(/Zero certification claim statement/i)).toBeVisible();
    await page.waitForLoadState('networkidle');
    let axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Dark theme' }).click();
    await page.waitForTimeout(200);
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light theme' }).click();

    // 2. Non-admin RBAC guard blocks /admin/onboarding
    await signInAs(page, 'Doctor');
    await page.goto('/admin/onboarding');
    await expect(page.getByText(/access restricted|403|forbidden/i)).toBeVisible({ timeout: 6000 });

    // 3. Admin completes Onboarding Wizard steps including Formulary CSV import + Light/Dark WCAG AA
    await page.context().clearCookies();
    await signInAs(page, 'Admin');
    await page.goto('/admin/onboarding');
    await expect(page.getByText(/Clinic Onboarding Wizard/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(/Target < 30m/i)).toBeVisible();

    await page.getByRole('tab', { name: /5\. Formulary CSV/i }).click();
    await page.getByRole('button', { name: /Import Formulary CSV/i }).click();
    await expect(page.getByText(/Processed: 3 imported/i)).toBeVisible({ timeout: 8000 });

    await page.getByRole('tab', { name: /6\. Lobby TV/i }).click();
    await page.getByRole('button', { name: /Complete Clinic Onboarding/i }).click();
    await expect(page.getByText(/Completed/i).first()).toBeVisible({ timeout: 8000 });

    await page.waitForLoadState('networkidle');
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(200);
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light' }).click();

    // 4. Multi-branch filter + Impact Economics on /insights (with Include demo seed)
    await page.goto('/insights');
    await page.getByRole('button', { name: 'Include demo seed' }).click();
    await expect(page.getByText(/Impact Economics · Turn Recovery & Notification Unit Cost/i)).toBeVisible({ timeout: 8000 });
    const branchSel = page.getByLabel('Filter insights by branch');
    await branchSel.selectOption('EAST');
    await expect(branchSel).toHaveValue('EAST');
    await branchSel.selectOption('');

    // 5. Measured-ROI Calculator & Branch filter on /pilot-report + Light/Dark WCAG AA
    await page.goto('/pilot-report');
    await page.getByRole('button', { name: 'Include demo seed' }).click();
    await expect(page.getByText(/Measured-ROI & Clinic Unit-Economics Calculator/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(/Net Monthly Value \(Est\.\)/i)).toBeVisible({ timeout: 8000 });

    await page.waitForLoadState('networkidle');
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Dark' }).click();
    await page.waitForTimeout(200);
    axeRes = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.getByRole('button', { name: 'Light' }).click();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((e) => !e.includes('403') && !e.includes('401'))).toEqual([]);
  });
});

