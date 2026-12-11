import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createYearArchiveHarness, TEST_PASSWORD } from '../../backend/tests/helpers/yearArchiveHarness.mjs';

// Jahresabschluss in the real admin app: Chromium (default) or WebKit (--webkit).
// The backend runs on a local PGlite database with synthetic data only; every
// request to a host other than 127.0.0.1/localhost is aborted.
const XLSX = createRequire(import.meta.url)('xlsx-js-style');
const { chromium, webkit } = createRequire(import.meta.url)('/Users/kiliansternath/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const engine = process.argv.includes('--webkit') ? 'webkit' : 'chromium';
const root = fileURLToPath(new URL('../', import.meta.url));
const output = root + 'outputs/year-archive-2026-12-11/' + engine;
await mkdir(output, { recursive: true });
const h = await createYearArchiveHarness();
const fingerprintBefore = await h.fingerprint();
const port = engine === 'webkit' ? 5242 : 5241, origin = 'http://127.0.0.1:' + port;
const vite = spawn(process.execPath, [root + 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { cwd: root, env: { ...process.env, VITE_API_URL: h.base } });
let log = '';
vite.stdout.on('data', c => log += c); vite.stderr.on('data', c => log += c);
const errors = [], blocked = [], checks = [], requests = [];
let browser;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const VORVERKAUF_DATASET = 'Vorverkauf Einträge';
const check = (name, ok) => { assert.ok(ok, name); checks.push(name); };
const shot = (page, name) => page.screenshot({ path: `${output}/${name}.png`, fullPage: false });

const newPage = async (viewport = { width: 1440, height: 1000 }) => {
  const context = await browser.newContext({ viewport, timezoneId: 'Europe/Vienna', locale: 'de-AT', acceptDownloads: true });
  await context.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
    if (['http:', 'https:'].includes(u.protocol) && !['127.0.0.1', 'localhost'].includes(u.hostname)) { blocked.push(u.origin); return r.abort(); }
    // Archive loads are slowed down so the loading state is visible and checkable.
    if (u.searchParams.has('archive')) await sleep(900);
    return r.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => requests.push({ url: req.url(), method: req.method(), body: req.postData() }));
  return page;
};
const login = async (page, email) => {
  await page.goto(origin);
  await page.getByPlaceholder('ihre.email@beispiel.com').fill(email);
  await page.getByPlaceholder('Ihr Passwort').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await page.locator('aside').waitFor();
};
const openPage = async (page, label) => {
  await page.locator(`aside button[title="${label}"]`).click();
  await page.getByRole('heading', { level: 1, name: label, exact: true }).first().waitFor();
};
const archiveRequests = () => requests.filter(r => new URL(r.url).searchParams.has('archive'));
const viennaDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(d);
const today = viennaDay(new Date());
const yesterday = viennaDay(new Date(new Date(`${today}T12:00:00Z`).getTime() - 864e5));
const toDE = day => day.split('-').reverse().join('.');
const yearRow = page => page.locator('section[data-archive-year="2026"]').first();
// True when the elements appear in this order on the page.
async function inOrder(page, locators) {
  const handles = await Promise.all(locators.map(l => l.first().elementHandle()));
  return page.evaluate(els => els.every((el, i) => i === 0
    || Boolean(els[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)), handles);
}

// Opens the year row of the current page and checks: collapsed first, nothing
// loaded before the click, loading animation, then the content.
async function expandYear(page, name, contentCheck) {
  const row = page.locator('section[data-archive-year="2026"]').first();
  await row.waitFor();
  const header = row.locator('button[aria-expanded]').first();
  check(`${name}: year row starts collapsed`, await header.getAttribute('aria-expanded') === 'false');
  const before = archiveRequests().length;
  await row.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await sleep(300);
  check(`${name}: nothing of 2026 is loaded before expanding`, archiveRequests().length === before);
  await shot(page, `${name}-1-collapsed`);
  await header.click();
  const loading = row.getByRole('status');
  await loading.waitFor();
  check(`${name}: loading animation is shown`, (await loading.innerText()).includes('Archiv 2026 wird geladen'));
  check(`${name}: progress bar and skeleton rows render`, await row.locator('[aria-busy="true"] [aria-hidden="true"]').count() > 0);
  await shot(page, `${name}-2-loading`);
  await loading.waitFor({ state: 'detached' });
  check(`${name}: no load error`, await row.getByRole('alert').count() === 0);
  check(`${name}: the year was requested on expand`, archiveRequests().length > before);
  await contentCheck(row);
  await shot(page, `${name}-3-open`);
  return row;
}

try {
  for (let i = 0; i < 150; i++) { try { if ((await fetch(origin)).ok) break; } catch {} if (i === 149) throw Error(log); await sleep(100); }
  browser = await (engine === 'webkit' ? webkit : chromium).launch({ headless: true });
  const admin = await newPage();
  await login(admin, 'admin@example.test');

  // Before closing: no archive rows anywhere.
  await openPage(admin, 'Vorverkauf');
  await admin.getByText('Platzierung').first().waitFor();
  check('no year row before the year is closed', await admin.locator('section[data-archive-year]').count() === 0);

  // Close 2026 up to 30.11. on the admin-only Archiv page.
  await openPage(admin, 'Archiv');
  await admin.getByRole('heading', { name: 'Jahr abschließen' }).waitFor();
  check('Archiv: no browser select, date input or details element', await admin.locator('select, input[type="date"], details').count() === 0);
  // Year: the app's custom dropdown with listbox keyboard handling.
  const yearButton = admin.getByRole('button', { name: 'Jahr 2026', exact: true });
  await yearButton.click();
  const listbox = admin.getByRole('listbox');
  await listbox.waitFor();
  check('Archiv: year dropdown shows 2026 as chosen', await listbox.getByRole('option', { name: '2026' }).getAttribute('aria-selected') === 'true');
  await sleep(350); // let the menu finish fading in before the screenshot
  await shot(admin, 'archiv-0-year-dropdown');
  await admin.keyboard.press('Escape');
  await listbox.waitFor({ state: 'detached' });
  check('Archiv: Escape closes the dropdown and focus returns to it', await yearButton.evaluate(el => el === document.activeElement));
  await yearButton.press('ArrowDown');
  await listbox.waitFor();
  await admin.keyboard.press('Enter');
  await listbox.waitFor({ state: 'detached' });
  check('Archiv: keyboard opens and chooses in the dropdown', await yearButton.innerText() === '2026');
  // End date: the app's custom calendar, limited to 01.01. – yesterday.
  const endInput = admin.getByRole('textbox', { name: 'Bis einschließlich' });
  check('Archiv: end date defaults to yesterday', await endInput.inputValue() === toDE(yesterday));
  await endInput.click();
  const calendar = admin.getByRole('dialog', { name: 'Bis einschließlich – Kalender' });
  await calendar.waitFor();
  check('Archiv: calendar opens on the chosen month', (await calendar.innerText()).includes('Dezember 2026'));
  check('Archiv: today and later cannot be chosen', await calendar.locator(`[data-date="${today}"]`).isDisabled());
  check('Archiv: no month after December 2026', await calendar.getByRole('button', { name: 'Nächster Monat' }).isDisabled());
  await sleep(350);
  await shot(admin, 'archiv-0-calendar');
  let back = 0;
  while (await calendar.getByRole('button', { name: 'Vorheriger Monat' }).isEnabled() && back < 24) {
    await calendar.getByRole('button', { name: 'Vorheriger Monat' }).click();
    back++;
  }
  check('Archiv: calendar stops at January of the year', back === 11 && (await calendar.innerText()).includes('Januar 2026'));
  for (let i = 0; i < 10; i++) await calendar.getByRole('button', { name: 'Nächster Monat' }).click();
  await calendar.locator('[data-date="2026-11-30"]').click();
  await calendar.waitFor({ state: 'detached' });
  check('Archiv: clicking a day sets the end date', await endInput.inputValue() === '30.11.2026');
  await endInput.focus();
  await admin.keyboard.press('Enter');
  await calendar.waitFor();
  check('Archiv: keyboard opens the calendar on the chosen day', await admin.evaluate(() => document.activeElement?.getAttribute('data-date')) === '2026-11-30');
  await admin.keyboard.press('ArrowRight');
  check('Archiv: arrow keys move through the days', await admin.evaluate(() => document.activeElement?.getAttribute('data-date')) === '2026-12-01');
  await admin.keyboard.press('ArrowLeft');
  await admin.keyboard.press('Enter');
  await calendar.waitFor({ state: 'detached' });
  check('Archiv: Enter chooses the day and focus returns to the field', await endInput.inputValue() === '30.11.2026'
    && await endInput.evaluate(el => el === document.activeElement));
  await admin.getByRole('button', { name: 'Vorschau laden' }).click();
  await admin.getByText('Vorschau 01.01.2026 – 30.11.2026').waitFor();
  const previewText = await admin.locator('dl').innerText();
  // de-AT groups thousands with a (narrow) space.
  check('preview shows the archived working days', previewText.replace(/[\s.]/g, '').includes('Arbeitstage1336'));
  const closeButton = admin.getByRole('button', { name: 'Jahr 2026 abschließen' });
  check('close button is disabled without confirmation', await closeButton.isDisabled());
  await admin.getByPlaceholder('2026').fill('2025');
  check('close button stays disabled for a wrong year', await closeButton.isDisabled());
  await admin.getByPlaceholder('2026').fill('2026');
  check('close button enables with the typed year', await closeButton.isEnabled());
  await shot(admin, 'archiv-1-preview');
  await closeButton.click();
  await admin.getByText('2026 ist abgeschlossen').waitFor();
  await admin.getByText('Archiv 2026', { exact: true }).waitFor();
  await shot(admin, 'archiv-2-closed');
  check('business tables unchanged after closing', JSON.stringify(await h.fingerprint()) === JSON.stringify(fingerprintBefore));

  // Every admin page: current data stays, 2026 collapses into a year row.
  await openPage(admin, 'Vorverkauf');
  await admin.locator('section[data-archive-year="2026"]').waitFor();
  check('Vorverkauf: archived entries left the main list', await admin.getByText('Platzierung').count() === 0);
  check('Vorverkauf: December 2026 above the year, 31.12.2025 below it',
    await inOrder(admin, [admin.getByText(/01\.12\.2026/), yearRow(admin), admin.getByText(/31\.12\.2025/)]));
  await expandYear(admin, 'vorverkauf', async row => check('Vorverkauf: archived entries inside the year', await row.getByText('Platzierung').count() > 0));

  await openPage(admin, 'Produktersatz');
  await expandYear(admin, 'produktersatz', async row => {
    await row.getByText('Produkttausch').first().waitFor();
    check('Produktersatz: archived exchange inside the year', (await row.innerText()).includes('10.03.2026'));
    check('Produktersatz: the year is not reloaded after it opened', archiveRequests().filter(r => r.url.includes('/vorverkauf?')).length === 2);
  });

  await openPage(admin, 'NaRa Incentive');
  await expandYear(admin, 'nara', async row => check('NaRa: year content rendered', (await row.innerText()).trim().length > 40));

  await openPage(admin, 'Vorbesteller');
  await yearRow(admin).waitFor();
  check('Vorbesteller: archived wave not in the main view', await admin.getByText('Welle Q1 2026').count() === 0);
  check('Vorbesteller: the year sits under Vergangene Wellen between December 2026 and the 2025 wave',
    await inOrder(admin, [admin.getByRole('heading', { name: 'Vergangene Wellen' }), admin.getByText('Welle Anfang Dezember'), yearRow(admin), admin.getByText('Welle Dezember 2025')]));
  await expandYear(admin, 'vorbesteller', async row => {
    await row.getByText('Welle Q1 2026').first().waitFor();
    check('Vorbesteller: archived waves inside the year', await row.getByText('Welle bis Stichtag').count() > 0);
  });

  await openPage(admin, 'Dashboard');
  await yearRow(admin).waitFor();
  check('Dashboard: the year follows the waves, before the activity feed',
    await inOrder(admin, [admin.getByRole('heading', { name: 'Aktive Wellen' }), yearRow(admin), admin.getByText('Live Aktivitäten')]));
  await expandYear(admin, 'dashboard', async row => check('Dashboard: wave cards of 2026', (await row.innerText()).includes('Wellen 2026')));

  await openPage(admin, 'Zeiterfassung');
  await yearRow(admin).waitFor();
  check('Zeiterfassung: the year sits between 1 December 2026 and 31 December 2025',
    await inOrder(admin, [admin.getByText('Dienstag, 1. Dezember 2026', { exact: true }), yearRow(admin), admin.getByText('Mittwoch, 31. Dezember 2025', { exact: true })]));
  await expandYear(admin, 'zeiterfassung', async row => {
    const text = await row.innerText();
    check('Zeiterfassung: the year opens in the usual view', text.includes('Tages') || text.includes('Robin'));
    check('Zeiterfassung: export button for the year', await row.getByRole('button', { name: 'Export 2026' }).count() === 1);
  });

  // Diäten for a month inside the closed year load that month explicitly.
  const [diaeten] = await Promise.all([
    admin.waitForEvent('download'),
    admin.evaluate(() => window.dispatchEvent(new CustomEvent('zeiterfassung:export-diaeten', { detail: { month: 10, year: 2026 } }))),
  ]);
  check('Diäten of an archived month download', /Di.+ten/.test(diaeten.suggestedFilename()) && /11_2026|2026/.test(diaeten.suggestedFilename()));
  check('Diäten load the archived month by explicit dates', ['/zeiterfassung/admin?', '/zusatz-zeiterfassung-all?', '/day-tracking-all?']
    .every(path => requests.some(r => r.url.includes(path) && r.url.includes('start_date=2026-10-31') && r.url.includes('end_date=2026-12-02'))));
  // The header export covers current data only: one file, not one per year row.
  let exportDownloads = 0;
  const countDownload = () => { exportDownloads++; };
  admin.on('download', countDownload);
  await admin.evaluate(() => window.dispatchEvent(new CustomEvent('zeiterfassung:export')));
  await sleep(2000);
  admin.off('download', countDownload);
  check('Zeiterfassung header export creates exactly one file', exportDownloads === 1);

  // Header export with month and year (like Diäten): only the chosen month.
  const exportedDays = async download => {
    const workbook = XLSX.read(await readFile(await download.path()), { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 }).slice(1);
    const day = cell => typeof cell === 'number' ? new Date(Math.round((cell - 25569) * 864e5)).toISOString().slice(0, 10) : String(cell);
    return [...new Set(rows.map(row => day(row[0])))].sort().join(',');
  };
  const exportMonth = async (year, monthLabel) => {
    await admin.locator('header').getByRole('button', { name: 'Export', exact: true }).click();
    await admin.getByRole('button', { name: /^Zeiterfassung Arbeitszeiten/ }).click();
    const dialog = admin.getByRole('dialog', { name: 'Zeiterfassung Export' });
    check(`Zeiterfassung export ${monthLabel}: 12 months to choose`, await dialog.getByRole('radio').count() === 12);
    await dialog.getByLabel('Jahr').selectOption(String(year));
    await dialog.getByRole('radio', { name: monthLabel, exact: true }).check();
    await dialog.getByText(`${monthLabel} ${year}`, { exact: true }).waitFor();
    if (monthLabel === 'November') await shot(admin, 'zeiterfassung-month-export-dialog');
    const [download] = await Promise.all([
      admin.waitForEvent('download'),
      dialog.getByRole('button', { name: 'Exportieren', exact: true }).click(),
    ]);
    return download;
  };
  const rangeLoads = from => requests.slice(from).filter(r => /\/(zeiterfassung\/admin|zusatz-zeiterfassung-all|day-tracking-all)\?/.test(r.url));
  let requestMark = requests.length;
  const december = await exportMonth(2026, 'Dezember');
  check('Zeiterfassung December: file named after the month', december.suggestedFilename() === 'Zeiterfassung_12_2026.xlsx');
  check('Zeiterfassung December: only its days (01.12. 00:15 Vienna counts as December)', await exportedDays(december) === '2026-12-01,2026-12-10');
  check('Zeiterfassung December: an open month loads nothing extra', rangeLoads(requestMark).length === 0);
  requestMark = requests.length;
  const november = await exportMonth(2026, 'November');
  check('Zeiterfassung November (closed): file named after the month', november.suggestedFilename() === 'Zeiterfassung_11_2026.xlsx');
  check('Zeiterfassung November (closed): only its days (30.11. 23:15 Vienna counts as November)', await exportedDays(november) === '2026-11-30');
  check('Zeiterfassung November (closed): loaded by explicit dates, all three sources',
    ['/zeiterfassung/admin?', '/zusatz-zeiterfassung-all?', '/day-tracking-all?'].every(path => rangeLoads(requestMark)
      .some(r => r.url.includes(path) && r.url.includes('start_date=2026-10-31') && r.url.includes('end_date=2026-12-02'))));
  check('Zeiterfassung November (closed): no archive request', !requests.slice(requestMark).some(r => new URL(r.url).searchParams.has('archive')));
  const june = await exportMonth(2026, 'Juni');
  check('Zeiterfassung June (closed): only its days', await exportedDays(june) === '2026-06-01');

  // Dashboard export: choosing "Archiv 2026" sends the archive id.
  await openPage(admin, 'Dashboard');
  await admin.locator('header').getByRole('button', { name: /Export/ }).first().click();
  await admin.getByRole('heading', { name: 'Daten Exportieren' }).waitFor();
  await admin.locator('label').filter({ hasText: VORVERKAUF_DATASET }).locator('input[type="checkbox"]').check();
  await admin.getByRole('button', { name: 'Archiv 2026', exact: true, pressed: false }).click();
  await admin.getByText('Exportiert nur die Daten aus dem abgeschlossenen Jahr 2026.').waitFor();
  await shot(admin, 'export-1-archive-choice');
  const [download] = await Promise.all([
    admin.waitForEvent('download'),
    admin.getByRole('button', { name: 'Export starten' }).click(),
  ]);
  check('export file downloads', Boolean(await download.suggestedFilename()));
  const exportRequest = requests.filter(r => r.url.endsWith('/export/custom')).at(-1);
  const archives = (await (await fetch(h.base + '/data-archives', { headers: { Authorization: 'Bearer ' + h.tokenFor('a0000000-0000-4000-8000-000000000001') } })).json()).archives;
  check('export request carries the chosen archive', JSON.parse(exportRequest.body).filters.archiveId === archives[0].id);

  // Customer: sees the year read-only, never the Archiv page.
  const customer = await newPage();
  await login(customer, 'customer@example.test');
  check('customer has no Archiv page', await customer.locator('aside button[title="Archiv"]').count() === 0);
  await openPage(customer, 'Vorverkauf');
  await expandYear(customer, 'customer-vorverkauf', async row => check('customer: archived entries readable', await row.getByText('Platzierung').count() > 0));
  await customer.context().close();

  // Undo on the Archiv page brings everything back into the normal lists.
  await openPage(admin, 'Archiv');
  await admin.getByRole('button', { name: 'Rückgängig', exact: true }).click();
  const undo = admin.getByRole('button', { name: 'Rückgängig machen' });
  check('undo needs the typed year', await undo.isDisabled());
  await admin.getByPlaceholder('2026').fill('2026');
  await shot(admin, 'archiv-3-undo');
  await undo.click();
  await admin.getByText('Archiv 2026 ist rückgängig gemacht').waitFor();
  const restoredToggle = admin.getByRole('button', { name: 'Rückgängig gemachte Abschlüsse (1)' });
  await restoredToggle.waitFor();
  check('undone archives are folded away', await restoredToggle.getAttribute('aria-expanded') === 'false');
  await restoredToggle.click();
  check('undone archive listed after unfolding', await restoredToggle.getAttribute('aria-expanded') === 'true'
    && (await admin.locator('#archive-restored-list').innerText()).includes('Rückgängig am'));
  await openPage(admin, 'Vorverkauf');
  await admin.getByText('Platzierung').first().waitFor();
  check('after undo the year row is gone', await admin.locator('section[data-archive-year]').count() === 0);
  check('business tables unchanged after undo', JSON.stringify(await h.fingerprint()) === JSON.stringify(fingerprintBefore));

  check('no page errors', errors.length === 0);
  check('no request left the machine', blocked.length === 0);
  await writeFile(`${output}/result.json`, JSON.stringify({ engine, checks, errors, blocked }, null, 2));
  console.log(`${engine}: ${checks.length} checks passed`);
} catch (error) {
  await writeFile(`${output}/result.json`, JSON.stringify({ engine, checks, errors, blocked, failure: String(error?.stack || error) }, null, 2));
  console.error(`${engine}: FAILED after ${checks.length} checks\n`, error, '\npage errors:', errors, '\nblocked:', blocked);
  process.exitCode = 1;
} finally {
  await browser?.close();
  vite.kill();
  await h.close();
}
