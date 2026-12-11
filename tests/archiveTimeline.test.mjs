import assert from 'node:assert/strict';
import { test } from 'node:test';
import { archiveDayOf, splitByArchives } from '../src/utils/archiveTimeline.ts';

const y2026 = { id: 'a2026', label: '2026', period_start: '2026-01-01', period_end: '2026-11-30' };
const y2027 = { id: 'a2027', label: '2027', period_start: '2027-01-01', period_end: '2027-12-31' };
const shape = segments => segments.map(s => (s.kind === 'archive' ? `[${s.archive.label}]` : s.items.map(i => i.id).join(',')));

test('Vienna calendar day of timestamps and plain dates', () => {
  assert.equal(archiveDayOf('2025-12-31T22:30:00Z'), '2025-12-31'); // 23:30 Vienna
  assert.equal(archiveDayOf('2025-12-31T23:30:00Z'), '2026-01-01'); // 00:30 Vienna
  assert.equal(archiveDayOf('2026-06-30T22:30:00Z'), '2026-07-01'); // summer time
  assert.equal(archiveDayOf('2026-03-10'), '2026-03-10');
  assert.equal(archiveDayOf(''), null);
  assert.equal(archiveDayOf('kein Datum'), null);
});

test('newer entries stay above the closed year, older ones go below it', () => {
  const items = [
    { id: 'dec2026', at: '2026-12-05T09:00:00Z' },
    { id: 'dec01', at: '2026-11-30T23:00:00Z' }, // 01.12.2026 00:00 Vienna
    { id: 'nye2025', at: '2025-12-31T22:30:00Z' }, // 31.12.2025 23:30 Vienna
    { id: 'jun2025', at: '2025-06-01T10:00:00Z' },
  ];
  assert.deepEqual(shape(splitByArchives(items, i => i.at, [y2026])), ['dec2026,dec01', '[2026]', 'nye2025,jun2025']);
});

test('order inside each part is kept, even if the input is not sorted', () => {
  const items = [{ id: 'b', d: '2025-03-01' }, { id: 'x', d: '2026-12-02' }, { id: 'a', d: '2025-09-01' }];
  assert.deepEqual(shape(splitByArchives(items, i => i.d, [y2026])), ['x', '[2026]', 'b,a']);
});

test('several closed years sit newest first between their neighbours', () => {
  const items = [{ id: 'n2028', d: '2028-01-05' }, { id: 'd2026', d: '2026-12-10' }, { id: 'o2025', d: '2025-11-11' }];
  assert.deepEqual(shape(splitByArchives(items, i => i.d, [y2026, y2027])), ['n2028', '[2027]', 'd2026', '[2026]', 'o2025']);
  assert.deepEqual(shape(splitByArchives(items, i => i.d, [y2027, y2026])), ['n2028', '[2027]', 'd2026', '[2026]', 'o2025']);
});

test('only rows when there are no entries, and entries only when nothing is closed', () => {
  assert.deepEqual(shape(splitByArchives([], () => null, [y2026, y2027])), ['[2027]', '[2026]']);
  const items = [{ id: 'a', d: '2026-05-01' }];
  assert.deepEqual(shape(splitByArchives(items, i => i.d, [])), ['a']);
});

test('entries without a usable date stay at the top', () => {
  const items = [{ id: 'none', d: null }, { id: 'old', d: '2025-01-01' }];
  assert.deepEqual(shape(splitByArchives(items, i => i.d, [y2026])), ['none', '[2026]', 'old']);
});
