const assert = require('node:assert');
const test = require('node:test');

const { buildCsv, parseEntriesCsv } = require('../csv-utils');

test('keeps detail rows and adds job and overall hour totals', () => {
  const csv = buildCsv([
    {
      date: '2026-06-01',
      breakMinutes: 30,
      jobs: [
        { customer: 'Job A', start: '08:00', end: '12:00', notes: 'Morning work' },
        { customer: 'Job B', start: '12:30', end: '16:00', notes: 'Afternoon work' },
      ],
    },
    {
      date: '2026-06-02',
      breakMinutes: 30,
      jobs: [
        { customer: 'Job A', start: '08:00', end: '12:00', notes: 'More work' },
      ],
    },
  ]);

  assert.match(csv, /06\/01\/2026,Job A,,04:00,4\.00,Morning work,Y,08:00,12:00,30/);
  assert.match(csv, /06\/01\/2026,Job B,,03:30,3\.50,Afternoon work,Y,12:30,16:00,30/);
  assert.match(csv, /06\/02\/2026,Job A,,03:30,3\.50,More work,Y,08:00,12:00,30/);
  assert.match(csv, /\r\n\r\nJob Summary\r\nJob,Duration,Hours\r\n/);
  assert.match(csv, /Job A,07:30,7\.50/);
  assert.match(csv, /Job B,03:30,3\.50/);
  assert.match(csv, /Total Hours,11:00,11\.00$/);
});

test('escapes job names in both detail and summary rows', () => {
  const csv = buildCsv([
    {
      date: '2026-06-01',
      breakMinutes: 0,
      jobs: [{ customer: 'Smith, Inc.', start: '08:00', end: '09:00' }],
    },
  ]);

  assert.match(csv, /06\/01\/2026,"Smith, Inc\.",,01:00,1\.00,,Y,08:00,09:00,0/);
  assert.match(csv, /"Smith, Inc\.",01:00,1\.00/);
});

test('imports newly exported detail rows with original start, end, and break data', () => {
  const csv = buildCsv([
    {
      date: '2026-06-01',
      breakMinutes: 30,
      jobs: [
        { customer: 'Smith, Inc.', start: '08:00', end: '12:00', notes: 'Morning' },
        { customer: 'Job B', start: '12:30', end: '16:00', notes: 'Afternoon' },
      ],
    },
  ]);

  assert.deepEqual(parseEntriesCsv(csv, { defaultStartTime: '07:30' }), [
    {
      date: '2026-06-01',
      breakMinutes: 30,
      jobs: [
        { customer: 'Smith, Inc.', start: '08:00', end: '12:00', notes: 'Morning' },
        { customer: 'Job B', start: '12:30', end: '16:00', notes: 'Afternoon' },
      ],
    },
  ]);
});

test('imports old exports as consecutive editable jobs when clock times are unavailable', () => {
  const oldCsv = [
    'Date,Customer,Service,Duration,Hours,Description,Billable',
    '06/01/2026,Job A,,04:00,4.00,Morning,Y',
    '06/01/2026,Job B,,03:30,3.50,Afternoon,Y',
    '',
    'Job Summary',
  ].join('\r\n');

  assert.deepEqual(parseEntriesCsv(oldCsv, { defaultStartTime: '07:30' }), [
    {
      date: '2026-06-01',
      breakMinutes: 0,
      jobs: [
        { customer: 'Job A', start: '07:30', end: '11:30', notes: 'Morning' },
        { customer: 'Job B', start: '11:30', end: '15:00', notes: 'Afternoon' },
      ],
    },
  ]);
});

test('rejects CSV files that do not have exported entry columns', () => {
  assert.throws(() => parseEntriesCsv('name,hours\nJob A,4'), /missing the date column/);
});

test('ignores impossible dates in otherwise valid entry CSV files', () => {
  assert.throws(
    () => parseEntriesCsv('Date,Customer,Duration\n02/31/2026,Job A,04:00'),
    /No importable time-entry rows/,
  );
});
