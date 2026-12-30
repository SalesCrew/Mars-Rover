import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kwSellStatus, kwSellDates, isKwSellDay, viennaDate } from '../src/utils/waveKwSchedule.ts';

// Synthetic waves shaped like the ones the wave editor creates (ISO weeks, no year).
const workweek = ['MO', 'DI', 'MI', 'DO', 'FR'];
const weeks = (from, to, last = workweek) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    kw: `KW${String(from + i).padStart(2, '0')}`,
    days: from + i === to ? last : workweek,
  }));
// Vienna noon on that day, unless a full timestamp is given.
const at = value => new Date(value.length === 10 ? `${value}T11:00:00Z` : value);

const jan2027 = { kwDays: weeks(1, 4, ['MO', 'DI', 'MI']), start: '2027-01-04', end: '2027-01-27' };
const q1_2027 = { kwDays: weeks(1, 13, ['MO', 'DI', 'MI', 'DO']), start: '2027-01-04', end: '2027-04-01' };
const jan2026 = { kwDays: [{ kw: 'KW2', days: ['FR'] }, ...weeks(3, 5)], start: '2026-01-09', end: '2026-01-29' };
const status = (wave, day) => kwSellStatus(wave.kwDays, wave.start, wave.end, at(day));

test('a January 2027 wave is upcoming in December 2026 and sells exactly its own days', () => {
  assert.equal(status(jan2027, '2026-12-28'), 'before');
  assert.equal(status(jan2027, '2026-12-30'), 'before');
  assert.equal(status(jan2027, '2027-01-01'), 'before', '1 Jan 2027 is still ISO week 53 of 2026');
  assert.equal(status(jan2027, '2027-01-03'), 'before');
  assert.equal(status(jan2027, '2027-01-04'), 'active');
  assert.equal(status(jan2027, '2027-01-25'), 'active', 'real KW4 still sells');
  assert.equal(status(jan2027, '2027-01-27'), 'active');
  assert.equal(status(jan2027, '2027-01-28'), 'after');
  const dates = kwSellDates(jan2027.kwDays, jan2027.start, jan2027.end, at('2026-12-30'));
  assert.equal(dates.length, 18);
  assert.equal(dates[0], '2027-01-04');
  assert.equal(dates.at(-1), '2027-01-27');
});

test('a Q1 2027 wave keeps its last week (KW13 = 29 Mar to 1 Apr)', () => {
  assert.equal(status(q1_2027, '2027-03-29'), 'active');
  assert.equal(status(q1_2027, '2027-04-01'), 'active');
  assert.equal(status(q1_2027, '2027-04-02'), 'after');
});

test('a 2026 wave with the same week numbers stays finished in 2027', () => {
  assert.equal(status(jan2026, '2026-01-08'), 'before');
  assert.equal(status(jan2026, '2026-01-09'), 'active');
  assert.equal(status(jan2026, '2026-01-30'), 'active', 'KW5 Friday is a selling day, as before');
  assert.equal(status(jan2026, '2026-01-31'), 'after');
  for (const day of ['2027-01-04', '2027-01-15', '2027-01-29']) {
    assert.equal(status(jan2026, day), 'after', day);
    assert.equal(isKwSellDay(jan2026.kwDays, jan2026.start, jan2026.end, at(day)), false, day);
  }
});

test('a whole-year 2026 wave ends with ISO week 53 and does not come back in 2027', () => {
  const year = { kwDays: weeks(2, 53), start: '2026-01-07', end: '2026-12-31' };
  assert.equal(status(year, '2026-12-30'), 'active');
  assert.equal(status(year, '2027-01-01'), 'active', 'ISO week 53 of 2026 runs until Fri 1 Jan');
  assert.equal(status(year, '2027-01-04'), 'after');
  assert.equal(status(year, '2027-06-15'), 'after');
});

test('a wave across the turn of the year resolves each week into its own year', () => {
  const turn = { kwDays: [{ kw: 'KW52', days: ['MO'] }, { kw: 'KW53', days: ['MI'] }, { kw: 'KW01', days: ['FR'] }], start: '2026-12-21', end: '2027-01-08' };
  assert.deepEqual(kwSellDates(turn.kwDays, turn.start, turn.end, at('2026-12-30')), ['2026-12-21', '2026-12-30', '2027-01-08']);
  assert.equal(isKwSellDay(turn.kwDays, turn.start, turn.end, at('2026-12-30')), true);
  assert.equal(isKwSellDay(turn.kwDays, turn.start, turn.end, at('2027-01-06')), false);
  assert.equal(status(turn, '2027-01-07'), 'active');
  assert.equal(status(turn, '2027-01-09'), 'after');
});

test('selling days are checked on the Vienna calendar day', () => {
  // 23:30 UTC on 3 Jan is already Monday 4 Jan in Vienna.
  assert.equal(viennaDate(at('2027-01-03T23:30:00Z')), '2027-01-04');
  assert.equal(status(jan2027, '2027-01-03T22:59:00Z'), 'before');
  assert.equal(status(jan2027, '2027-01-03T23:30:00Z'), 'active');
  assert.equal(status(jan2027, '2027-01-27T23:30:00Z'), 'after');
  assert.equal(isKwSellDay(jan2027.kwDays, jan2027.start, jan2027.end, at('2027-01-03T23:30:00Z')), true);
  // Summer time: 22:30 UTC on 30 Jun is already 1 Jul in Vienna.
  assert.equal(viennaDate(at('2027-06-30T22:30:00Z')), '2027-07-01');
});

test('only the wave year counts: the same KW one year later is not a selling day', () => {
  assert.equal(isKwSellDay(jan2027.kwDays, jan2027.start, jan2027.end, at('2027-01-05')), true);
  assert.equal(isKwSellDay(jan2027.kwDays, jan2027.start, jan2027.end, at('2027-01-09')), false, 'Saturday');
  assert.equal(isKwSellDay(jan2027.kwDays, jan2027.start, jan2027.end, at('2028-01-04')), false);
});

test('stored KW spellings and missing values are handled like before', () => {
  const messy = [{ kw: 'KW 02', days: ['mo'] }, { kw: 'KW3 ', days: [' DI '] }, { kw: '', days: ['MI'] }, { kw: 'KW04', days: [] }, { kw: null, days: null }];
  assert.deepEqual(kwSellDates(messy, '2027-01-11', '2027-01-19', at('2026-12-30')), ['2027-01-11', '2027-01-19']);
  assert.equal(kwSellStatus([], '2027-01-04', '2027-01-27', at('2026-12-30')), 'active', 'no KW days: stored status applies');
  assert.equal(kwSellStatus(null, '2027-01-04', '2027-01-27', at('2026-12-30')), 'active');
  assert.equal(kwSellStatus([{ kw: '', days: ['MO'] }], '2027-01-04', '2027-01-27', at('2026-12-30')), 'active');
  assert.equal(isKwSellDay(undefined, '2027-01-04', '2027-01-27', at('2027-01-04')), false);
});
