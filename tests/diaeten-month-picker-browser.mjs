import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import XLSX from 'xlsx-js-style';

const { chromium, webkit } = await import(process.env.MARS_PLAYWRIGHT_MODULE || 'playwright');
const scratch = await mkdtemp(join(tmpdir(), 'rover-diaeten-test-'));
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  envDir: false,
  cacheDir: join(scratch, 'vite'),
  plugins: [react()],
  define: { 'import.meta.env.VITE_API_URL': JSON.stringify('/api') },
  server: { host: '127.0.0.1', port: 0 },
});

const gl = { id: 'fixture-gl', first_name: 'Test', last_name: 'GL' };
const sampleMonths = [
  { year: 2026, month: 11, label: 'November', lastDay: 30, location: 'Musterfiliale November' },
  { year: 2026, month: 12, label: 'Dezember', lastDay: 31, location: 'Musterfiliale Dezember' },
  { year: 2027, month: 1, label: 'Januar', lastDay: 31, location: 'Musterfiliale Januar' },
];
const entries = sampleMonths.map(({ year, month, location }) => {
  const date = `${year}-${String(month).padStart(2, '0')}-03`;
  return {
    id: date,
    created_at: `${date}T09:00:00Z`,
    gebietsleiter_id: gl.id,
    gebietsleiter: gl,
    market_id: date,
    market: { id: date, name: location, chain: 'SPAR', city: 'Wien' },
    fahrzeit_von: '08:00:00',
    fahrzeit_bis: '08:30:00',
    besuchszeit_von: '08:30:00',
    besuchszeit_bis: '15:00:00',
    besuchszeit_diff: '06:30:00',
  };
});

function assertWorkbook(filename, bytes, period) {
  const { year, month, lastDay, location } = period;
  assert.equal(filename.normalize('NFC'), `${String(month).padStart(2, '0')}_${year}_Diäten_Test GL.xlsx`);
  const workbook = XLSX.read(bytes, { type: 'buffer' });
  const sheet = workbook.Sheets['Diätendokumentation'];
  assert.ok(sheet, 'the downloaded workbook contains the expenses sheet');
  const excelDay = (day) => Date.UTC(year, month - 1, day) / 86400000 + 25569;
  assert.equal(sheet.C5.v, excelDay(1));
  assert.equal(sheet.A14.v, excelDay(1));
  assert.equal(sheet[`A${13 + lastDay}`].v, excelDay(lastDay));
  assert.equal(sheet.F16.v, `${location}, Wien`);
}

try {
  await server.listen();
  const address = server.httpServer.address();
  const origin = `http://127.0.0.1:${address.port}`;
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({
        viewport: { width: 320, height: 568 }, timezoneId: 'Europe/Vienna', locale: 'de-AT',
      });
      const unexpected = [];
      await context.route('**/*', (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (request.method() !== 'GET') {
          unexpected.push(`${request.method()} ${url.pathname}`);
          return route.abort();
        }
        if (url.pathname === '/api/fragebogen/zeiterfassung/admin') return route.fulfill({ json: entries });
        if (url.pathname === '/api/data-archives') return route.fulfill({ json: { archives: [] } });
        if (/^\/api\/fragebogen\/day-tracking\/fixture-gl\/\d{4}-\d{2}-\d{2}\/summary$/.test(url.pathname)) {
          return route.fulfill({ json: { dayTracking: null } });
        }
        if (['/api/markets', '/api/gebietsleiter', '/api/fragebogen/zusatz-zeiterfassung-all',
          '/api/fragebogen/day-tracking-all'].includes(url.pathname)) return route.fulfill({ json: [] });
        unexpected.push(url.pathname);
        return route.abort();
      });
      await context.addInitScript(() => {
        localStorage.setItem('mars_rover_user', JSON.stringify({
          id: 'fixture-admin', role: 'admin', firstName: 'Test', lastName: 'Admin',
          username: 'test-admin', email: 'admin@example.invalid',
        }));
        localStorage.setItem('mars_rover_access_token', 'fixture-session');
        localStorage.setItem('mars_rover_refresh_token', 'fixture-session');
        localStorage.setItem('admin-selected-page', 'zeiterfassung');
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', error => unexpected.push(error.message));
      await page.clock.setFixedTime(new Date('2027-01-03T11:00:00Z'));
      const loadEntries = page.waitForResponse(response => response.url().includes('/api/fragebogen/zeiterfassung/admin'));
      await page.goto(origin);
      await loadEntries;
      for (const month of sampleMonths) {
        await page.getByRole('button', { name: 'Export', exact: true }).click();
        await page.getByRole('button', { name: /^Diäten Reisekostenabrechnung/ }).click();
        const dialog = page.getByRole('dialog', { name: 'Diäten Export' });
        const monthOptions = dialog.getByRole('radio');
        assert.equal(await monthOptions.count(), 12);
        if (month.month === 11) {
          for (const option of await monthOptions.all()) await option.check();
        }
        await dialog.getByLabel('Jahr').selectOption(String(month.year));
        if (month.month === 12) {
          // Native radios must support keyboard navigation as well as taps.
          const november = dialog.getByRole('radio', { name: 'November', exact: true });
          await november.focus();
          await november.press('ArrowRight');
        } else {
          await dialog.getByRole('radio', { name: month.label, exact: true }).check();
        }
        assert.ok(await dialog.getByRole('radio', { name: month.label, exact: true }).isChecked());
        assert.ok(await dialog.getByText(`${month.label} ${month.year}`, { exact: true }).isVisible());
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          dialog.getByRole('button', { name: 'Exportieren', exact: true }).click(),
        ]);
        assertWorkbook(download.suggestedFilename(), await readFile(await download.path()), month);
      }
      // Zeiterfassung uses the same picker and exports only the chosen month.
      for (const month of sampleMonths) {
        await page.getByRole('button', { name: 'Export', exact: true }).click();
        await page.getByRole('button', { name: /^Zeiterfassung Arbeitszeiten/ }).click();
        const dialog = page.getByRole('dialog', { name: 'Zeiterfassung Export' });
        assert.equal(await dialog.getByRole('radio').count(), 12);
        await dialog.getByLabel('Jahr').selectOption(String(month.year));
        await dialog.getByRole('radio', { name: month.label, exact: true }).check();
        assert.ok(await dialog.getByText(`${month.label} ${month.year}`, { exact: true }).isVisible());
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          dialog.getByRole('button', { name: 'Exportieren', exact: true }).click(),
        ]);
        const mm = String(month.month).padStart(2, '0');
        assert.equal(download.suggestedFilename(), `Zeiterfassung_${mm}_${month.year}.xlsx`);
        const sheet = XLSX.read(await readFile(await download.path()), { type: 'buffer' }).Sheets.Zeiterfassung;
        const days = XLSX.utils.sheet_to_json(sheet, { header: 1 }).slice(1).map(row => row[0]);
        const excelDay = Date.UTC(month.year, month.month - 1, 3) / 86400000 + 25569;
        assert.ok(days.length > 0 && days.every(day => day === excelDay), `only ${month.label} ${month.year} is exported`);
        assert.ok(days.length > 0 && XLSX.utils.sheet_to_json(sheet, { header: 1 }).slice(1).every(row => row[2] === month.location));
      }
      assert.deepEqual(unexpected, []);
      console.log(`${engine.name()}: all 12 months selectable, keyboard navigation, 3 Diäten and 3 Zeiterfassung XLSX downloads verified.`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
  await rm(scratch, { recursive: true, force: true });
}
