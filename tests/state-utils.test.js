const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  createBackup,
  createDefaultState,
  formatTimestamp,
  normalizeState,
  saveJsonAtomic,
  validateImportedState,
} = require('../state-utils');

test('migrates old array state into the legacy version 2 shape', () => {
  const state = normalizeState(
    [{ id: 'day-1', date: '2026-06-01', jobs: [{ customer: 'Client' }] }],
    { version: 2 }
  );

  assert.equal(state.version, 2);
  assert.deepEqual(state.users, [{ id: 'user-1', name: 'User 1' }]);
  assert.equal(state.activeUserId, 'user-1');
  assert.equal(state.days[0].userId, 'user-1');
  assert.equal(state.days[0].date, '2026-06-01');
  assert.equal(Object.hasOwn(state, 'submissions'), false);
});

test('normalizes version 2 state using current active-user fallback behavior', () => {
  const state = normalizeState(
    {
      version: 2,
      users: [{ id: 'user-a', name: 'A' }],
      activeUserId: 'missing-user',
      days: [{ id: 'day-1', date: '2026-06-01' }],
    },
    { version: 2 }
  );

  assert.equal(state.version, 2);
  assert.equal(state.activeUserId, 'user-a');
  assert.equal(state.days[0].userId, 'user-a');
  assert.deepEqual(state.days[0].jobs, []);
});

test('creates version 3 defaults for future state fields', () => {
  const state = createDefaultState();

  assert.equal(state.version, 3);
  assert.deepEqual(state.submissions, []);
  assert.deepEqual(state.preferences, {
    defaultBreakMinutes: 30,
    defaultStartTime: '',
    defaultBillable: true,
    clearNotesWhenCopyingDay: true,
  });
  assert.deepEqual(state.favoriteJobs, []);
  assert.deepEqual(state.jobs, []);
});

test('rejects obviously invalid imported state', () => {
  assert.throws(
    () => validateImportedState({ version: 3, users: [{ id: 'user-1' }], days: [{ date: 'bad-date' }] }),
    /YYYY-MM-DD/
  );

  assert.throws(
    () => validateImportedState({ version: 99, users: [{ id: 'user-1' }], days: [] }),
    /unsupported version/
  );

  assert.throws(
    () => validateImportedState({ version: 3, users: [{ id: 'user-1' }], days: 'not-days' }),
    /days array/
  );

  assert.throws(
    () => validateImportedState({ version: 3, users: [{ id: 'user-1' }], days: [], jobs: [{ name: '' }] }),
    /saved job needs a name/
  );
});

test('atomic save writes formatted JSON to the target file', () => {
  const dir = makeTempDir();
  const filePath = path.join(dir, 'entries.json');
  const state = createDefaultState([{ id: 'day-1', date: '2026-06-01' }]);

  saveJsonAtomic(filePath, state);

  assert.deepEqual(JSON.parse(fs.readFileSync(filePath, 'utf8')), state);
  assert.match(fs.readFileSync(filePath, 'utf8'), /\n$/);
  assert.deepEqual(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp')), []);
});

test('backup creation prunes older backups beyond the retention limit', () => {
  const dir = makeTempDir();
  const filePath = path.join(dir, 'entries.json');
  fs.writeFileSync(filePath, '{"ok":true}\n', 'utf8');

  for (let i = 0; i < 5; i += 1) {
    createBackup(filePath, {
      retain: 3,
      date: new Date(Date.UTC(2026, 5, 1, 12, 0, i)),
    });
  }

  const backups = fs.readdirSync(path.join(dir, 'backups')).sort();
  assert.deepEqual(backups, [
    `entries-${formatTimestamp(new Date(Date.UTC(2026, 5, 1, 12, 0, 2)))}.json`,
    `entries-${formatTimestamp(new Date(Date.UTC(2026, 5, 1, 12, 0, 3)))}.json`,
    `entries-${formatTimestamp(new Date(Date.UTC(2026, 5, 1, 12, 0, 4)))}.json`,
  ]);
});

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'time-tracker-state-utils-'));
}
