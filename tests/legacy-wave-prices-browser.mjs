import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import {
  createQuarterPricingHarness,
  actor,
  testId,
} from './helpers/quarter-pricing-harness.mjs';
const { chromium } = createRequire(import.meta.url)(
  '/Users/kiliansternath/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
);
const root = fileURLToPath(new URL('../', import.meta.url));
const output = root + 'outputs/legacy-wave-prices-e2e';
await mkdir(output, { recursive: true });
// Sales days must be in the current calendar week, or GLs no longer see the wave.
const currentKw = (() => {
  const now = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(new Date()) + 'T12:00:00Z');
  now.setUTCDate(now.getUTCDate() + 4 - (now.getUTCDay() || 7));
  return String(Math.ceil(((now - Date.UTC(now.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7));
})();
const wave = testId(971),
  single = testId(972),
  missing = testId(973),
  wrongVe = testId(974);
const otherWave = testId(980),
  otherDisplay = testId(981),
  otherCarton = testId(982),
  ambiguous = testId(983);
const h = await createQuarterPricingHarness({
  prepareData: async (db) => {
    await db.exec(
      'CREATE TABLE users(id uuid PRIMARY KEY,role text,email text,gebietsleiter_id uuid,first_name text,last_name text)'
    );
    await db.query(
      "INSERT INTO users VALUES($1,'gl','synthetic@example.invalid',$1,'Synthetic','GL')",
      [actor]
    );
    await db.query(
      "INSERT INTO wellen(id,name,start_date,end_date,status,types,goal_type,goal_percentage) VALUES($1,'Synthetic Legacy Distribution',current_date,current_date,'active',ARRAY['einzelprodukt'],'percentage',100)",
      [wave]
    );
    for (const [id, article, name, units] of [
      [single, '900003', 'Synthetic dated action 01.10.', 6],
      [missing, '900099', 'Synthetic missing source', 6],
      [wrongVe, '900003', 'Synthetic incompatible VE', 12],
      [testId(975), '900098', 'Synthetic different catalog type', 1],
    ]) {
      await db.query(
        'INSERT INTO wellen_einzelprodukte(id,welle_id,name,target_number,artikel_nr,ve,einzelprodukt_order) VALUES($1,$2,$3,60,$4,$5,$6)',
        [
          id,
          wave,
          name,
          article,
          units,
          id === single ? 0 : id === missing ? 1 : 2,
        ]
      );
      await db.query(
        "INSERT INTO wellen_submissions(welle_id,item_type,item_id,quantity,gebietsleiter_id,market_id) VALUES($1,'einzelprodukt',$2,$3,$4,'test-market-0')",
        [wave, id, units, actor]
      );
    }
    const period = (
      await db.query('SELECT year,quarter FROM quarter_price_catalog LIMIT 1')
    ).rows[0];
    await db.query('SELECT import_quarter_prices($1,$2,$3,$4,$5,$6)', [
      period.year,
      period.quarter,
      'synthetic-carton.xlsx',
      'd'.repeat(64),
      JSON.stringify([
        {
          department: 'food',
          item_type: 'kartonware',
          artikel_nr: '900098',
          name: 'Synthetic carton-only catalog article',
          units_per_ve: 1,
          price_per_order: 36,
          source_cell: 'Synthetic!H10:K10',
        },
      ]),
      actor,
    ]);
    for (let i = 0; i < 2; i++)
      await db.query(
        'INSERT INTO wellen_markets(welle_id,market_id) VALUES($1,$2)',
        [wave, 'test-market-' + i]
      );
    await db.query(
      "INSERT INTO wellen_kw_days(welle_id,kw,days,kw_order) VALUES($1,$2,ARRAY['MO','DI','MI','DO','FR'],0)",
      [wave, currentKw]
    );
    await db.query(
      "UPDATE markets SET name='Synthetic Ordering Market' WHERE id='test-market-1'"
    );
    await db.query(
      "UPDATE wellen_submissions SET delivery_photo_url='data:image/png;base64,aA=='"
    );
    await db.query(
      "INSERT INTO wellen(id,name,start_date,end_date,status,types,goal_type,goal_value) VALUES($1,'Synthetic Value Wave',current_date,current_date,'active',ARRAY['display','kartonware','einzelprodukt'],'value',1000)",
      [otherWave]
    );
    for (const [table, id, type, article] of [
      ['wellen_displays', otherDisplay, 'display', '900001'],
      ['wellen_kartonware', otherCarton, 'kartonware', '900002'],
      ['wellen_einzelprodukte', ambiguous, 'einzelprodukt', '900003'],
    ]) {
      await db.query(
        `INSERT INTO ${table}(id,welle_id,name,target_number,artikel_nr,ve,item_value) VALUES($1,$2,$3,60,$4,$5,7)`,
        [
          id,
          otherWave,
          'Synthetic dated ' + type,
          article,
          type === 'einzelprodukt' ? 6 : 1,
        ]
      );
      await db.query(
        "INSERT INTO wellen_submissions(welle_id,item_type,item_id,quantity,value_per_unit,gebietsleiter_id,market_id) VALUES($1,$2,$3,$4,5,$5,'test-market-0')",
        [otherWave, type, id, type === 'einzelprodukt' ? 6 : 1, actor]
      );
    }
  },
});
const api = (path, body, role = 'admin', method = 'GET') =>
  fetch(h.origin + '/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'test-role': role },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const readWave = async () => (await api('/wellen/' + wave)).json();
const bookings = async () =>
  (await h.db.query('SELECT * FROM wellen_submissions ORDER BY id')).rows;
const definitions = async () =>
  Promise.all(
    ['wellen_displays', 'wellen_kartonware', 'wellen_einzelprodukte'].map(
      async (table) =>
        // Saving renumbers the display order; everything else must stay.
        (await h.db.query(`SELECT * FROM ${table} ORDER BY id`)).rows.map(
          ({ display_order, kartonware_order, einzelprodukt_order, ...row }) => row
        )
    )
  );
const auditRows = async () =>
  (await h.db.query('SELECT * FROM wave_quarter_price_audit ORDER BY created_at'))
    .rows;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const origin = 'http://127.0.0.1:5196',
  config = output + '/vite.config.mjs';
await writeFile(
  config,
  'export default ' +
    JSON.stringify({
      root,
      envDir: false,
      define: {
        'import.meta.env.VITE_API_URL': JSON.stringify(h.origin + '/api'),
      },
      server: { host: '127.0.0.1', port: 5196, strictPort: true },
    }) +
    ';'
);
const vite = spawn(
  process.execPath,
  [root + 'node_modules/vite/bin/vite.js', '--config', config],
  { cwd: root, stdio: 'pipe' }
);
let log = '',
  browser,
  page;
vite.stdout.on('data', (v) => (log += v));
vite.stderr.on('data', (v) => (log += v));
const checks = [],
  errors = [],
  blocked = [];
try {
  const oldBookings = await bookings(),
    oldDefinitions = await definitions();
  for (const [id, key, reason] of [
    [single, 'food:display:900001', /weder im aktuellen Quartal/],
    [single, 'food:einzelprodukt:UNKNOWN', /weder im aktuellen Quartal/],
    [wrongVe, 'food:einzelprodukt:900003', /VE 12, der Katalogartikel VE 6/],
  ]) {
    const body = await readWave();
    body.einzelproduktItems = body.einzelproduktItems.map((i) =>
      i.id === id ? { ...i, catalogKey: key, ve: 6, artikelNr: '900003' } : i
    );
    const response = await api('/wellen/' + wave, body, 'admin', 'PUT');
    const text = await response.text();
    assert.equal(response.status, 200, text);
    const { catalog } = JSON.parse(text);
    assert.deepEqual(catalog.linked, []);
    assert.equal(catalog.pricing, null);
    assert.deepEqual(catalog.skipped.map((s) => s.id), [id]);
    assert.match(catalog.skipped[0].reason, reason);
    assert.deepEqual(
      await definitions(),
      oldDefinitions,
      'a refused link must keep every position definition'
    );
    assert.deepEqual(await bookings(), oldBookings);
    assert.deepEqual(await auditRows(), []);
  }
  const before = await h.snapshot();
  const body = await readWave();
  body.einzelproduktItems[0].catalogKey = 'food:einzelprodukt:900003';
  for (const role of ['gl', 'none'])
    assert.equal(
      (await api('/wellen/' + wave, body, role, 'PUT')).status,
      role === 'none' ? 401 : 403
    );
  checks.push(
    'real API keeps booked rows with a wrong article type, missing source or incompatible VE unchanged and names them with the reason; non-admin writes are refused'
  );
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(origin + '/tests/quarter-pricing-preview.html')).ok)
        break;
    } catch {}
    if (i === 99) throw Error(log);
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1360, height: 1000 },
    timezoneId: 'Europe/Vienna',
  });
  await context.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === 'fonts.googleapis.com')
      return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
    if (
      ['http:', 'https:'].includes(u.protocol) &&
      !['127.0.0.1', 'localhost'].includes(u.hostname)
    ) {
      blocked.push(u.origin);
      return r.abort();
    }
    return r.continue();
  });
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  const dialogs = [];
  page.on('dialog', (d) => {
    dialogs.push({ type: d.type(), message: d.message() });
    if (
      d.type() === 'confirm' &&
      d.message().startsWith('Diese Positionen bekommen erstmals eine Artikelnummer')
    )
      return d.accept();
    if (d.type() === 'alert' && d.message().startsWith('Welle gespeichert.'))
      return d.accept();
    errors.push(d.message());
    return d.dismiss();
  });
  const summary = async () => {
    for (let i = 0; i < 100 && !dialogs.some((d) => d.type === 'alert'); i++)
      await sleep(50);
    const alert = dialogs.find((d) => d.type === 'alert');
    assert.ok(alert, 'save summary must be shown');
    return alert.message;
  };
  const openEditor = async () => {
    await page.goto(
      origin + '/tests/quarter-pricing-preview.html?edit=' + wave
    );
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await page
      .getByText('Wert pro Stück (€)', { exact: true })
      .first()
      .waitFor();
  };
  await openEditor();
  const link = page.getByRole('button', {
    name: 'Quartalspreis für Art.-Nr. 900003 zuordnen',
    exact: true,
  });
  assert.equal(await link.count(), 1);
  assert.ok(
    (await page.locator('body').innerText()).includes(
      'Für Art.-Nr. 900099 ist kein eindeutiger Quartalspreis'
    )
  );
  assert.ok(
    (await page.locator('body').innerText()).includes(
      'Art.-Nr. 900098 ist im Quartalskatalog als Kartonware geführt, in dieser Welle als Einzelprodukt.'
    )
  );
  const price = page.getByPlaceholder('z.B. 2.50').first();
  assert.equal(await price.inputValue(), '');
  assert.deepEqual(await h.snapshot(), before, 'opening editor must not write');
  const aliasSql = await readFile(
    new URL(
      '../backend/scripts/legacy-single-catalog-alias.sql',
      import.meta.url
    ),
    'utf8'
  );
  const source = (
    await h.db.query(
      "SELECT * FROM quarter_price_catalog WHERE artikel_nr='900098'"
    )
  ).rows[0];
  const aliasArgs = [source.year, source.quarter, wave, '900098'];
  await h.db.query('UPDATE wellen_einzelprodukte SET ve=2 WHERE id=$1', [
    testId(975),
  ]);
  assert.equal(
    (await h.db.query(aliasSql, aliasArgs)).rows.length,
    0,
    'incompatible legacy VE must never acquire an alias'
  );
  await h.db.query('UPDATE wellen_einzelprodukte SET ve=1 WHERE id=$1', [
    testId(975),
  ]);
  assert.equal(
    (
      await h.db.query(aliasSql, [
        source.year,
        source.quarter,
        testId(9999),
        '900098',
      ])
    ).rows.length,
    0
  );
  const alias = (await h.db.query(aliasSql, aliasArgs)).rows[0];
  assert.equal(alias.catalog_key, 'food:einzelprodukt:900098');
  for (const field of [
    'year',
    'quarter',
    'units_per_ve',
    'price_per_order',
    'import_id',
    'source_cell',
    'source_valid_from',
    'source_note',
  ])
    assert.deepEqual(
      alias[field],
      source[field],
      field + ' must retain supplier evidence'
    );
  assert.equal(
    (await h.db.query(aliasSql, aliasArgs)).rows.length,
    0,
    'alias repair must be idempotent'
  );
  assert.deepEqual(await bookings(), oldBookings);
  checks.push(
    'scoped one-unit catalog alias retains exact source price/import/cell/approval; incompatible units and wrong waves cannot create it; retries do not duplicate it'
  );
  await openEditor();
  await link.click();
  await page
    .getByRole('button', {
      name: 'Quartalspreis für Art.-Nr. 900098 zuordnen',
      exact: true,
    })
    .click();
  assert.equal(await price.inputValue(), '3.00');
  assert.equal(await price.getAttribute('readonly'), '');
  await page.screenshot({
    path: output + '/legacy-catalog-link.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const [save] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === h.origin + '/api/wellen/' + wave &&
        r.request().method() === 'PUT'
    ),
    page
      .getByRole('button', { name: 'Welle aktualisieren', exact: true })
      .click(),
  ]);
  assert.equal(save.status(), 200, await save.text());
  const confirmText = dialogs.find((d) => d.type === 'confirm')?.message || '';
  assert.ok(confirmText.includes('• Synthetic dated action 01.10. (Art.-Nr. 900003)'), confirmText);
  assert.ok(confirmText.includes('• Synthetic different catalog type (Art.-Nr. 900098)'), confirmText);
  const saved = await save.json();
  assert.deepEqual(saved.catalog.linked.map((l) => l.id).sort(), [single, testId(975)].sort());
  assert.deepEqual(saved.catalog.pricing, { priced: 2, kept: 0, unresolved: [] });
  assert.ok(
    (await summary()).includes(
      '2 bisherige Buchungen haben jetzt den Preis aus der Quartalsliste ihres Buchungsquartals.'
    )
  );
  dialogs.length = 0;
  const stored = (
    await h.db.query('SELECT * FROM wellen_einzelprodukte WHERE id=$1', [
      single,
    ])
  ).rows[0];
  assert.equal(stored.catalog_key, 'food:einzelprodukt:900003');
  assert.equal(stored.item_value, null);
  assert.equal(stored.name, 'Synthetic dated action 01.10.');
  assert.equal(stored.ve, 6);
  assert.equal(Number(stored.catalog_order_price), 18);
  // The two linked positions' bookings get the quarterly price of their booking
  // quarter; quantity, market, GL and date stay. Every other booking is unchanged.
  const linkedBookings = await bookings();
  const singleSource = (
    await h.db.query(
      "SELECT id FROM quarter_price_catalog WHERE catalog_key='food:einzelprodukt:900003'"
    )
  ).rows[0].id;
  for (const [id, source, price, unitPrice, article] of [
    [single, singleSource, 3, 18, '900003'],
    [testId(975), null, 36, 36, '900098'],
  ]) {
    const before = oldBookings.find((b) => b.item_id === id);
    const after = linkedBookings.find((b) => b.id === before.id);
    assert.equal(Number(after.value_per_unit), price);
    assert.equal(Number(after.order_unit_price), unitPrice);
    assert.equal(Number(after.order_quantity), 1);
    assert.equal(after.order_unit, 'VE');
    assert.equal(after.artikel_nr, article);
    if (source) assert.equal(after.price_source_id, source);
    else assert.ok(after.price_source_id);
    for (const field of ['quantity', 'market_id', 'gebietsleiter_id', 'created_at', 'welle_id', 'item_id'])
      assert.deepEqual(after[field], before[field], field);
  }
  assert.deepEqual(
    linkedBookings.filter((b) => ![single, testId(975)].includes(b.item_id)),
    oldBookings.filter((b) => ![single, testId(975)].includes(b.item_id)),
    'link must not touch bookings of other positions'
  );
  const audit = await auditRows();
  assert.equal(audit.length, 1);
  assert.equal(audit[0].changes.length, 2);
  assert.ok(audit[0].changes.every((c) => c.oldPrice === null && c.matchMethod === 'Artikelzuordnung in der Welle'));
  const unchanged = (
    await h.db.query(
      'SELECT id,item_value,catalog_key FROM wellen_einzelprodukte WHERE id=ANY($1) ORDER BY id',
      [[missing, wrongVe]]
    )
  ).rows;
  assert.ok(
    unchanged.every((i) => i.catalog_key === null && i.item_value === null)
  );
  await openEditor();
  assert.equal(await price.inputValue(), '3.00');
  checks.push(
    'actual admin browser confirms and links two booked legacy articles by exact SKU and VE, retains their dated names/IDs, prices their unpriced bookings from the booking quarter with one audit row, shows the summary, and shows the sourced price after reload; unresolved rows stay blank'
  );
  const tamper = await readWave();
  tamper.einzelproduktItems[0].itemValue = 0.01;
  tamper.einzelproduktItems[0].catalogOrderPrice = 0.01;
  assert.equal(
    (await api('/wellen/' + wave, tamper, 'admin', 'PUT')).status,
    200
  );
  assert.equal(
    (
      await h.db.query(
        'SELECT item_value FROM wellen_einzelprodukte WHERE id=$1',
        [single]
      )
    ).rows[0].item_value,
    null
  );
  assert.deepEqual(await bookings(), linkedBookings);
  await page.goto(
    origin + '/tests/quarter-pricing-preview.html?mode=gl&wave=' + wave
  );
  await page.getByText('Synthetic Ordering Market', { exact: true }).click();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const card = page.locator('[class*=itemCard]').filter({
    has: page.getByText('Synthetic dated action 01.10.', { exact: true }),
  });
  await card.getByRole('textbox').fill('2');
  await page
    .locator('[class*=itemCard]')
    .filter({
      has: page.getByText('Synthetic different catalog type', { exact: true }),
    })
    .getByRole('textbox')
    .fill('1');
  assert.ok((await card.innerText()).includes('1 VE = 6 Stück'));
  assert.ok(
    !(await page.locator('body').innerText()).includes('€'),
    'percentage GL flow must not show revenue'
  );
  const [order] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith('/progress/batch') && r.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'Fertig', exact: true }).click(),
  ]);
  assert.equal(order.status(), 200, await order.text());
  const fresh = (await bookings()).filter(
    (b) => !oldBookings.some((o) => o.id === b.id)
  );
  assert.equal(fresh.length, 2);
  const normal = fresh.find((b) => b.item_id === single),
    compatible = fresh.find((b) => b.item_id === testId(975));
  assert.equal(normal.quantity, 12);
  assert.equal(Number(normal.order_quantity), 2);
  assert.equal(Number(normal.order_unit_price), 18);
  assert.equal(normal.artikel_nr, '900003');
  assert.ok(normal.price_source_id);
  assert.equal(compatible.quantity, 1);
  assert.equal(Number(compatible.order_quantity), 1);
  assert.equal(Number(compatible.order_unit_price), 36);
  assert.equal(compatible.price_source_id, alias.id);
  assert.deepEqual(
    (await bookings()).filter((b) => oldBookings.some((o) => o.id === b.id)),
    linkedBookings
  );
  checks.push(
    'GL browser still orders whole VEs without euro UI; server freezes authoritative current-quarter price while all historical booking fields stay unchanged'
  );
  const response = await api(
    '/export/custom',
    {
      datasets: ['wellen_submissions'],
      columns: {
        wellen_submissions: [
          'artikel_nr',
          'item_name',
          'order_quantity',
          'order_unit',
          'order_unit_price',
          'price_quarter',
          'price_status',
          'total_value',
        ],
      },
      filters: { welleIds: [wave] },
      options: { singleWaveExport: true, singleWaveId: wave },
    },
    'admin',
    'POST'
  );
  assert.equal(response.status, 200);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(output + '/synthetic-export.xlsx', bytes);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const details = wb.getWorksheet('Buchungsdetails');
  assert.ok(details);
  assert.equal(
    details
      .getColumn('H')
      .values.slice(2)
      .reduce((sum, v) => sum + Number(v || 0), 0),
    126
  );
  assert.deepEqual(
    await bookings(),
    [...linkedBookings, ...fresh].sort((a, b) => a.id.localeCompare(b.id))
  );
  checks.push(
    'real XLSX export shows EUR 126: the two new orders (72) plus the two old bookings priced by the link (18 + 36); rows without a link stay unpriced'
  );
  const beforeOther = await bookings(),
    otherBody = await (await api('/wellen/' + otherWave)).json();
  otherBody.displays[0].catalogKey = 'food:display:900001';
  otherBody.kartonwareItems[0].catalogKey = 'food:kartonware:900002';
  otherBody.displays[0].itemValue = 0.01;
  otherBody.kartonwareItems[0].itemValue = 0.01;
  const otherSave = await api('/wellen/' + otherWave, otherBody, 'admin', 'PUT');
  assert.equal(otherSave.status, 200);
  assert.deepEqual((await otherSave.json()).catalog.pricing, { priced: 0, kept: 2, unresolved: [] });
  for (const [table, id, key, orderPrice] of [
    ['wellen_displays', otherDisplay, 'food:display:900001', 120],
    ['wellen_kartonware', otherCarton, 'food:kartonware:900002', 24],
  ]) {
    const row = (await h.db.query(`SELECT * FROM ${table} WHERE id=$1`, [id]))
      .rows[0];
    assert.equal(row.catalog_key, key);
    assert.equal(Number(row.item_value), 7);
    assert.equal(Number(row.catalog_order_price), orderPrice);
    assert.ok(row.name.startsWith('Synthetic dated'));
  }
  assert.deepEqual(await bookings(), beforeOther);
  const period = (
    await h.db.query(
      "SELECT extract(year FROM now() AT TIME ZONE 'Europe/Vienna')::int AS year,extract(quarter FROM now() AT TIME ZONE 'Europe/Vienna')::int AS quarter"
    )
  ).rows[0];
  await h.db.query('SELECT import_quarter_prices($1,$2,$3,$4,$5,$6)', [
    period.year,
    period.quarter,
    'synthetic-ambiguous.xlsx',
    'c'.repeat(64),
    JSON.stringify([
      {
        department: 'pets',
        item_type: 'einzelprodukt',
        artikel_nr: '900003',
        name: 'Synthetic conflicting department',
        units_per_ve: 6,
        price_per_order: 60,
        source_cell: 'Synthetic!H9:K9',
      },
    ]),
    actor,
  ]);
  const ambiguousBody = await (await api('/wellen/' + otherWave)).json();
  ambiguousBody.einzelproduktItems[0].catalogKey = 'food:einzelprodukt:900003';
  const beforeAmbiguity = { definitions: await definitions(), bookings: await bookings(), audit: await auditRows() };
  const ambiguousSave = await api('/wellen/' + otherWave, ambiguousBody, 'admin', 'PUT');
  assert.equal(ambiguousSave.status, 200);
  const ambiguousResult = (await ambiguousSave.json()).catalog;
  assert.deepEqual(ambiguousResult.skipped.map((s) => s.id), [ambiguous]);
  assert.match(ambiguousResult.skipped[0].reason, /900003 steht im Quartalskatalog in mehreren Bereichen/);
  assert.deepEqual({ definitions: await definitions(), bookings: await bookings(), audit: await auditRows() }, beforeAmbiguity);
  checks.push(
    'display/carton linking preserves nonzero legacy prices and all booked values; a booked row whose article number is in two departments stays unlinked and is named, without any write'
  );
  const precisionRows = [
    {
      item_type: 'display',
      artikel_nr: '900010',
      name: 'Synthetic precision display',
      units_per_ve: 1,
      price_per_order: 10.005,
    },
    {
      item_type: 'kartonware',
      artikel_nr: '900011',
      name: 'Synthetic zero-price carton',
      units_per_ve: 1,
      price_per_order: 0,
    },
    {
      item_type: 'einzelprodukt',
      artikel_nr: '900012',
      name: 'Synthetic 13-piece pack',
      units_per_ve: 13,
      price_per_order: 43.55,
    },
    {
      item_type: 'einzelprodukt',
      artikel_nr: '900013',
      name: 'Synthetic fractional pack',
      units_per_ve: 6,
      price_per_order: 17.23,
    },
  ].map((row) => ({
    ...row,
    department: 'food',
    source_cell: 'Synthetic!H11:K14',
  }));
  assert.equal(
    (
      await api(
        '/wellen/catalog/import',
        {
          year: period.year,
          quarter: period.quarter,
          filename: 'synthetic-precision.xlsx',
          sha256: 'e'.repeat(64),
          rows: precisionRows,
        },
        'admin',
        'POST'
      )
    ).status,
    200
  );
  const item = (row) => ({
    name: row.name,
    catalogKey: `food:${row.item_type}:${row.artikel_nr}`,
    targetNumber: 10,
  });
  const precisionCreate = await api(
    '/wellen',
    {
      name: 'Synthetic precision price wave',
      startDate: '2026-11-01',
      endDate: '2026-12-31',
      types: ['display', 'kartonware', 'einzelprodukt'],
      goalType: 'percentage',
      goalPercentage: 80,
      displays: [item(precisionRows[0])],
      kartonwareItems: [item(precisionRows[1])],
      einzelproduktItems: precisionRows.slice(2).map(item),
      paletteItems: [],
      schutteItems: [],
      assignedMarketIds: ['test-market-2'],
      kwDays: [{ kw: currentKw, days: ['MO', 'DI', 'MI', 'DO', 'FR'] }],
      fotoEnabled: false,
      fotoOnly: false,
      noLimitWelle: false,
    },
    'admin',
    'POST'
  );
  assert.equal(precisionCreate.status, 201, await precisionCreate.text());
  const precisionWave = (
    await h.db.query(
      "SELECT id FROM wellen WHERE name='Synthetic precision price wave'"
    )
  ).rows[0].id;
  const rawPrices = async () =>
    Promise.all(
      ['wellen_displays', 'wellen_kartonware', 'wellen_einzelprodukte'].map(
        async (table) =>
          (
            await h.db.query(
              `SELECT id,item_value,catalog_key,catalog_order_price,catalog_ve_size,artikel_nr,ve FROM ${table} WHERE welle_id=$1 ORDER BY id`,
              [precisionWave]
            )
          ).rows
      )
    );
  const beforePrecision = await rawPrices(),
    beforePrecisionBookings = await bookings();
  await page.goto(
    origin + '/tests/quarter-pricing-preview.html?edit=' + precisionWave
  );
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const displayPrice = await page.getByPlaceholder('z.B. 300').inputValue();
  const displayText = await page.locator('body').innerText();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const zeroPrice = await page.getByPlaceholder('z.B. 300').inputValue();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  assert.equal(
    await page.getByPlaceholder('z.B. 2.50').nth(0).inputValue(),
    '3.35'
  );
  assert.equal(
    await page.getByPlaceholder('z.B. 2.50').nth(1).inputValue(),
    '2.87'
  );
  assert.equal(
    await page.getByPlaceholder('z.B. 2.50').nth(0).getAttribute('readonly'),
    ''
  );
  assert.equal(displayPrice, '10.01');
  assert.equal(zeroPrice, '0.00');
  assert.ok(
    displayText.includes('Gesamtwert: €100,05'),
    'totals must multiply the raw price, not the rounded input text'
  );
  await page.screenshot({
    path: output + '/rounded-price-input.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const [precisionSave] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === h.origin + '/api/wellen/' + precisionWave &&
        r.request().method() === 'PUT'
    ),
    page
      .getByRole('button', { name: 'Welle aktualisieren', exact: true })
      .click(),
  ]);
  assert.equal(precisionSave.status(), 200);
  const sent = precisionSave.request().postDataJSON();
  assert.equal(
    sent.einzelproduktItems.find((i) => i.artikelNr === '900012').itemValue,
    43.55 / 13
  );
  assert.equal(
    sent.einzelproduktItems.find((i) => i.artikelNr === '900013').itemValue,
    17.23 / 6
  );
  assert.deepEqual(await rawPrices(), beforePrecision);
  assert.deepEqual(await bookings(), beforePrecisionBookings);
  await page.goto(
    origin + '/tests/quarter-pricing-preview.html?mode=gl&wave=' + precisionWave
  );
  await page.getByText('Synthetic Market', { exact: true }).click();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  for (const name of ['Synthetic 13-piece pack', 'Synthetic fractional pack'])
    await page
      .locator('[class*=itemCard]')
      .filter({ has: page.getByText(name, { exact: true }) })
      .getByRole('textbox')
      .fill('1');
  const [precisionOrder] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith('/progress/batch') && r.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'Fertig', exact: true }).click(),
  ]);
  assert.equal(precisionOrder.status(), 200);
  const precisionBookings = (
    await h.db.query(
      'SELECT * FROM wellen_submissions WHERE welle_id=$1 ORDER BY artikel_nr',
      [precisionWave]
    )
  ).rows;
  assert.equal(precisionBookings.length, 2);
  assert.deepEqual(
    precisionBookings.map((b) => b.quantity),
    [13, 6]
  );
  assert.deepEqual(
    precisionBookings.map((b) => Number(b.order_unit_price)),
    [43.55, 17.23]
  );
  const precisionExport = await api(
    '/export/custom',
    {
      datasets: ['wellen_submissions'],
      columns: {
        wellen_submissions: [
          'artikel_nr',
          'item_name',
          'order_quantity',
          'order_unit',
          'order_unit_price',
          'price_quarter',
          'price_status',
          'total_value',
        ],
      },
      filters: { welleIds: [precisionWave] },
      options: { singleWaveExport: true, singleWaveId: precisionWave },
    },
    'admin',
    'POST'
  );
  assert.equal(precisionExport.status, 200);
  const precisionBytes = Buffer.from(await precisionExport.arrayBuffer());
  await writeFile(output + '/precision-export.xlsx', precisionBytes);
  const precisionWorkbook = new ExcelJS.Workbook();
  await precisionWorkbook.xlsx.load(precisionBytes);
  assert.equal(
    precisionWorkbook
      .getWorksheet('Buchungsdetails')
      .getColumn('H')
      .values.slice(2)
      .reduce((sum, v) => sum + Number(v || 0), 0),
    60.78
  );
  assert.deepEqual(
    (await bookings()).filter((b) =>
      beforePrecisionBookings.some((old) => old.id === b.id)
    ),
    beforePrecisionBookings
  );
  checks.push(
    'admin price inputs show 3.35 and 2.87, half cents round correctly and zero/missing prices stay distinct; raw form payloads, stored prices and raw-price totals are unchanged'
  );
  checks.push(
    'whole-VE bookings and real Excel export retain EUR 60.78 rather than multiplying rounded per-piece display values'
  );
  // An old wave: its display has no article number and one booking from February.
  // The admin picks the article from the wave's own quarter list in the real editor.
  const q1Wave = testId(990), q1Display = testId(991), q1Booking = testId(992);
  await h.db.query(
    "INSERT INTO wellen(id,name,start_date,end_date,status,types,goal_type,goal_percentage) VALUES($1,'Synthetic Q1 Display Wave','2026-02-02','2026-03-27','past',ARRAY['display'],'percentage',100)",
    [q1Wave]
  );
  await h.db.query(
    "INSERT INTO wellen_displays(id,welle_id,name,target_number,display_order) VALUES($1,$2,'KW6 Synthetic Testdisplay',5,0)",
    [q1Display, q1Wave]
  );
  await h.db.query("INSERT INTO wellen_markets(welle_id,market_id) VALUES($1,'test-market-3')", [q1Wave]);
  await h.db.query(
    "INSERT INTO wellen_kw_days(welle_id,kw,days,kw_order) VALUES($1,'06',ARRAY['MO','DI'],0)",
    [q1Wave]
  );
  await h.db.query(
    "INSERT INTO wellen_submissions(id,welle_id,item_type,item_id,quantity,gebietsleiter_id,market_id,created_at) VALUES($1,$2,'display',$3,2,$4,'test-market-3','2026-02-10T09:00:00Z')",
    [q1Booking, q1Wave, q1Display, actor]
  );
  await h.db.query('SELECT import_quarter_prices($1,$2,$3,$4,$5,$6)', [
    2026, 1, 'synthetic-q1.xlsx', 'f'.repeat(64),
    JSON.stringify([{ department: 'food', item_type: 'display', artikel_nr: '900020', name: 'Synthetic Q1 Display', units_per_ve: 1, price_per_order: 250, source_cell: 'Synthetic!E20:H20' }]),
    actor,
  ]);
  const q1Before = (await h.db.query('SELECT * FROM wellen_submissions WHERE id=$1', [q1Booking])).rows[0];
  const otherBeforeQ1 = (await bookings()).filter((b) => b.id !== q1Booking);
  await page.goto(origin + '/tests/quarter-pricing-preview.html?edit=' + q1Wave);
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByText('Art.-Nr. noch nicht zugeordnet').first().waitFor();
  await page.getByRole('button', { name: 'Katalogartikel auswählen', exact: true }).first().click();
  const picker = page.getByRole('dialog', { name: 'Display aus Katalog auswählen' });
  const q1Entry = picker.getByRole('button', { name: /900020 · Synthetic Q1 Display/ });
  await q1Entry.waitFor();
  assert.equal(await picker.getByRole('spinbutton', { name: 'Jahr' }).inputValue(), '2026');
  assert.equal(await picker.getByRole('spinbutton', { name: 'Jahr' }).isDisabled(), false);
  assert.equal(await picker.getByRole('combobox').inputValue(), '1');
  assert.equal(await picker.getByRole('combobox').isDisabled(), false);
  assert.ok((await picker.innerText()).includes('Für bestehende Positionen kannst du die Quartalsliste wählen'));
  await page.screenshot({ path: output + '/old-wave-quarter-picker.png', fullPage: false, animations: 'disabled' });
  await q1Entry.click();
  assert.equal(await page.getByLabel('Beschreibung / Datum Display 1').inputValue(), 'KW6 Synthetic Testdisplay');
  assert.ok((await page.locator('body').innerText()).includes('Art.-Nr. 900020 · €250.00 / Display'));
  await page.screenshot({ path: output + '/old-wave-linked-row.png', fullPage: true, animations: 'disabled' });
  for (let i = 0; i < 4 && !(await page.getByRole('button', { name: 'Welle aktualisieren', exact: true }).count()); i++)
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const [q1Save] = await Promise.all([
    page.waitForResponse((r) => r.url() === h.origin + '/api/wellen/' + q1Wave && r.request().method() === 'PUT'),
    page.getByRole('button', { name: 'Welle aktualisieren', exact: true }).click(),
  ]);
  assert.equal(q1Save.status(), 200, await q1Save.text());
  assert.ok(dialogs.find((d) => d.type === 'confirm')?.message.includes('• KW6 Synthetic Testdisplay (Art.-Nr. 900020)'));
  assert.ok((await summary()).includes('1 bisherige Buchung hat jetzt den Preis aus der Quartalsliste ihres Buchungsquartals.'));
  const q1Stored = (await h.db.query('SELECT * FROM wellen_displays WHERE id=$1', [q1Display])).rows[0];
  assert.deepEqual([q1Stored.name, q1Stored.catalog_key, q1Stored.artikel_nr, q1Stored.item_value], ['KW6 Synthetic Testdisplay', 'food:display:900020', '900020', null]);
  const q1After = (await h.db.query('SELECT * FROM wellen_submissions WHERE id=$1', [q1Booking])).rows[0];
  assert.deepEqual(
    [Number(q1After.value_per_unit), q1After.price_year, q1After.price_quarter, q1After.order_unit, Number(q1After.order_quantity), Number(q1After.order_unit_price), q1After.artikel_nr],
    [250, 2026, 1, 'Display', 2, 250, '900020']
  );
  for (const field of ['quantity', 'market_id', 'gebietsleiter_id', 'created_at']) assert.deepEqual(q1After[field], q1Before[field], field);
  assert.deepEqual((await bookings()).filter((b) => b.id !== q1Booking), otherBeforeQ1);
  checks.push(
    'actual admin browser opens the catalog picker of an old Q1 wave on Q1 2026 (selectable), keeps the dated row name, confirms the first link and prices the February booking at the Q1 price; no other booking changes'
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(blocked, []);
  assert.deepEqual(h.errors, []);
  await writeFile(
    output + '/result.json',
    JSON.stringify(
      {
        ok: true,
        checks,
        isolated: true,
        syntheticOnly: true,
        productionConnections: false,
        errors,
        blocked,
      },
      null,
      2
    )
  );
  console.log(JSON.stringify({ ok: true, checks, output }, null, 2));
} catch (error) {
  await page
    ?.screenshot({
      path: output + '/failure.png',
      fullPage: true,
      animations: 'disabled',
    })
    .catch(() => {});
  console.error({ errors, blocked, fixtureErrors: h.errors });
  throw error;
} finally {
  await browser?.close();
  vite.kill('SIGTERM');
  await h.close();
}
