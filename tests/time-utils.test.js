const assert = require('node:assert');
const test = require('node:test');

const {
  normalizeTimeInput,
  timeToMinutes,
  minutesBetween,
  minsToHrs,
  to12h,
  computeDay,
  breakDeductions,
  hoursToHHMM,
  overlapDetails,
} = require('../time-utils');

test('normalizes friendly time input to HH:MM', () => {
  assert.strictEqual(normalizeTimeInput('8 AM'), '08:00');
  assert.strictEqual(normalizeTimeInput('8:30 pm'), '20:30');
  assert.strictEqual(normalizeTimeInput('830am'), '08:30');
  assert.strictEqual(normalizeTimeInput('13:15'), '13:15');
  assert.strictEqual(normalizeTimeInput('12 AM'), '00:00');
  assert.strictEqual(normalizeTimeInput('12 PM'), '12:00');
});

test('rejects invalid times without throwing', () => {
  assert.strictEqual(normalizeTimeInput(''), '');
  assert.strictEqual(normalizeTimeInput('25:00'), null);
  assert.strictEqual(normalizeTimeInput('9:60'), null);
  assert.strictEqual(normalizeTimeInput('13pm'), null);
  assert.strictEqual(timeToMinutes('not a time'), null);
  assert.strictEqual(minutesBetween('bad', '10:00'), 0);
  assert.strictEqual(to12h('nope'), 'Invalid time');
});

test('formats time and hour values', () => {
  assert.strictEqual(timeToMinutes('1:15 PM'), 13 * 60 + 15);
  assert.strictEqual(minsToHrs(135), '2.25');
  assert.strictEqual(to12h('00:05'), '12:05 AM');
  assert.strictEqual(to12h('13:05'), '1:05 PM');
  assert.strictEqual(hoursToHHMM(2.5), '02:30');
  assert.strictEqual(hoursToHHMM(1.999), '02:00');
});

test('computes overnight duration', () => {
  assert.strictEqual(minutesBetween('10:00 PM', '1:30 AM'), 210);

  const day = computeDay([{ customer: 'Night job', start: '22:00', end: '01:30' }], 0);
  assert.strictEqual(day.rawWorkedMin, 210);
  assert.strictEqual(day.workedMin, 210);
  assert.strictEqual(day.spanMin, 210);
  assert.strictEqual(day.startStr, '22:00');
  assert.strictEqual(day.endStr, '01:30');
});

test('deducts lunch from continuous job time', () => {
  const jobs = [{ customer: 'Single job', start: '08:00', end: '16:00' }];
  const day = computeDay(jobs, 30);

  assert.strictEqual(day.rawWorkedMin, 480);
  assert.strictEqual(day.deductedBreakMin, 30);
  assert.strictEqual(day.workedMin, 450);
  assert.deepStrictEqual(breakDeductions({ jobs, breakMinutes: 30 }), [30]);
});

test('does not double deduct lunch already represented by a gap', () => {
  const jobs = [
    { customer: 'Morning', start: '08:00', end: '12:00' },
    { customer: 'Afternoon', start: '12:30', end: '16:00' },
  ];
  const day = computeDay(jobs, 30);

  assert.strictEqual(day.rawWorkedMin, 450);
  assert.strictEqual(day.spanMin, 480);
  assert.strictEqual(day.deductedBreakMin, 0);
  assert.strictEqual(day.workedMin, 450);
  assert.deepStrictEqual(breakDeductions({ jobs, breakMinutes: 30 }), [0, 0]);
});

test('reports overlapping job rows', () => {
  const jobs = [
    { customer: 'First', start: '08:00', end: '11:00' },
    { customer: 'Second', start: '10:30', end: '12:00' },
  ];

  assert.deepStrictEqual(overlapDetails(jobs), [{ firstIndex: 0, secondIndex: 1, overlapMin: 30 }]);
  assert.deepStrictEqual(computeDay(jobs, 0).overlaps, [{ firstIndex: 0, secondIndex: 1, overlapMin: 30 }]);
});
