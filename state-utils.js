const fs = require('fs');
const path = require('path');

const CURRENT_VERSION = 3;
const LEGACY_VERSION = 2;
const DEFAULT_USER_ID = 'user-1';
const DEFAULT_BACKUP_LIMIT = 20;

const DEFAULT_PREFERENCES = {
  defaultBreakMinutes: 30,
  defaultStartTime: '',
  defaultBillable: true,
  clearNotesWhenCopyingDay: true,
};

function createDefaultState(days = [], options = {}) {
  const version = options.version || CURRENT_VERSION;
  const userId = DEFAULT_USER_ID;
  const state = {
    version,
    users: [{ id: userId, name: 'User 1' }],
    activeUserId: userId,
    days: normalizeDays(days, userId),
  };

  return version >= CURRENT_VERSION ? withVersion3Defaults(state) : state;
}

function normalizeState(input, options = {}) {
  const targetVersion = options.version || options.targetVersion || CURRENT_VERSION;

  if (Array.isArray(input)) {
    return createDefaultState(input, { version: targetVersion });
  }

  if (!input || typeof input !== 'object') {
    return createDefaultState([], { version: targetVersion });
  }

  const users = normalizeUsers(input.users);
  const activeUserId = users.some((user) => user.id === input.activeUserId)
    ? input.activeUserId
    : users[0].id;

  const normalized = {
    version: targetVersion,
    users,
    activeUserId,
    days: normalizeDays(input.days, activeUserId),
  };

  if (targetVersion >= CURRENT_VERSION) {
    normalized.submissions = Array.isArray(input.submissions) ? input.submissions.slice() : [];
    normalized.preferences = normalizePreferences(input.preferences);
    normalized.favoriteJobs = normalizeFavoriteJobs(input.favoriteJobs);
    normalized.jobs = normalizeJobList(input.jobs);
  }

  return normalized;
}

function validateImportedState(input) {
  if (Array.isArray(input)) {
    input.forEach(validateDay);
    return true;
  }

  if (!input || typeof input !== 'object') {
    throw new Error('Imported state must be an object or an array of days.');
  }

  if (input.version != null && (!Number.isInteger(input.version) || input.version < 1 || input.version > CURRENT_VERSION)) {
    throw new Error('Imported state has an unsupported version.');
  }

  if (!Array.isArray(input.days)) {
    throw new Error('Imported state must include a days array.');
  }

  if (input.users != null) {
    if (!Array.isArray(input.users) || input.users.some((user) => !user || typeof user !== 'object' || !isNonEmptyString(user.id))) {
      throw new Error('Imported state users must be an array of user objects with ids.');
    }
  }

  input.days.forEach(validateDay);

  if (input.submissions != null && !Array.isArray(input.submissions)) {
    throw new Error('Imported state submissions must be an array.');
  }

  if (input.favoriteJobs != null && !Array.isArray(input.favoriteJobs)) {
    throw new Error('Imported state favoriteJobs must be an array.');
  }

  if (input.jobs != null) {
    if (!Array.isArray(input.jobs)) throw new Error('Imported state jobs must be an array.');
    input.jobs.forEach(validateSavedJob);
  }

  if (input.preferences != null && (!input.preferences || typeof input.preferences !== 'object' || Array.isArray(input.preferences))) {
    throw new Error('Imported state preferences must be an object.');
  }

  return true;
}

function saveJsonAtomic(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempFile = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`
  );
  fs.writeFileSync(tempFile, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(tempFile, filePath);
}

function createBackup(filePath, options = {}) {
  if (!fs.existsSync(filePath)) return null;

  const backupDir = options.backupDir || path.join(path.dirname(filePath), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);
  const backupPath = path.join(backupDir, `${base}-${formatTimestamp(options.date || new Date())}${ext || '.json'}`);

  fs.copyFileSync(filePath, backupPath);
  pruneBackups(filePath, { ...options, backupDir });
  return backupPath;
}

function pruneBackups(filePath, options = {}) {
  const retain = Number.isInteger(options.retain) ? options.retain : DEFAULT_BACKUP_LIMIT;
  const backupDir = options.backupDir || path.join(path.dirname(filePath), 'backups');
  if (retain < 0 || !fs.existsSync(backupDir)) return [];

  const ext = path.extname(filePath) || '.json';
  const base = path.basename(filePath, path.extname(filePath));
  const prefix = `${base}-`;
  const backups = fs.readdirSync(backupDir)
    .filter((name) => name.startsWith(prefix) && name.endsWith(ext))
    .map((name) => {
      const fullPath = path.join(backupDir, name);
      return { name, fullPath, mtimeMs: fs.statSync(fullPath).mtimeMs };
    })
    .sort((a, b) => b.name.localeCompare(a.name) || b.mtimeMs - a.mtimeMs);

  const removed = backups.slice(retain);
  removed.forEach((backup) => fs.unlinkSync(backup.fullPath));
  return removed.map((backup) => backup.fullPath);
}

function formatTimestamp(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) {
    throw new Error('Invalid date for timestamp.');
  }

  return [
    value.getFullYear(),
    pad2(value.getMonth() + 1),
    pad2(value.getDate()),
    pad2(value.getHours()),
    pad2(value.getMinutes()),
    pad2(value.getSeconds()),
    String(value.getMilliseconds()).padStart(3, '0'),
  ].join('');
}

function withVersion3Defaults(state) {
  return {
    ...state,
    version: CURRENT_VERSION,
    submissions: Array.isArray(state.submissions) ? state.submissions : [],
    preferences: normalizePreferences(state.preferences),
    favoriteJobs: normalizeFavoriteJobs(state.favoriteJobs),
    jobs: normalizeJobList(state.jobs),
  };
}

function normalizeUsers(users) {
  if (!Array.isArray(users) || !users.length) {
    return [{ id: DEFAULT_USER_ID, name: 'User 1' }];
  }

  const normalized = users
    .filter((user) => user && typeof user === 'object' && isNonEmptyString(user.id))
    .map((user) => ({
      ...user,
      id: String(user.id),
      name: isNonEmptyString(user.name) ? String(user.name) : String(user.id),
    }));

  return normalized.length ? normalized : [{ id: DEFAULT_USER_ID, name: 'User 1' }];
}

function normalizeDays(days, fallbackUserId) {
  if (!Array.isArray(days)) return [];

  return days
    .filter((day) => day && typeof day === 'object' && !Array.isArray(day))
    .map((day) => ({
      ...day,
      userId: day.userId || fallbackUserId,
      jobs: Array.isArray(day.jobs) ? day.jobs : [],
    }));
}

function normalizePreferences(preferences) {
  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
    return { ...DEFAULT_PREFERENCES };
  }

  return { ...DEFAULT_PREFERENCES, ...preferences };
}

function normalizeFavoriteJobs(favoriteJobs) {
  return Array.isArray(favoriteJobs) ? favoriteJobs.filter((job) => typeof job === 'string') : [];
}

function normalizeJobList(jobs) {
  if (!Array.isArray(jobs)) return [];
  return jobs
    .filter((job) => job && typeof job === 'object' && isNonEmptyString(job.name))
    .map((job) => ({
      id: isNonEmptyString(job.id) ? String(job.id) : `job_${stableJobKey(job.name)}`,
      name: String(job.name).trim(),
      type: job.type === 'project' ? 'project' : 'customer',
      customer: isNonEmptyString(job.customer) ? String(job.customer).trim() : String(job.name).split(':')[0].trim(),
      project: isNonEmptyString(job.project) ? String(job.project).trim() : null,
      archived: Boolean(job.archived),
    }));
}

function validateDay(day) {
  if (!day || typeof day !== 'object' || Array.isArray(day)) {
    throw new Error('Each day must be an object.');
  }

  if (day.date != null && !isIsoDate(day.date)) {
    throw new Error('Day date must use YYYY-MM-DD format.');
  }

  if (day.breakMinutes != null && !isNonNegativeInteger(Number(day.breakMinutes))) {
    throw new Error('Day breakMinutes must be a non-negative whole number.');
  }

  if (day.jobs != null) {
    if (!Array.isArray(day.jobs)) throw new Error('Day jobs must be an array.');
    day.jobs.forEach(validateJob);
  }
}

function validateJob(job) {
  if (!job || typeof job !== 'object' || Array.isArray(job)) {
    throw new Error('Each job must be an object.');
  }

  if (job.start != null && !isTime(job.start)) {
    throw new Error('Job start must use HH:MM 24-hour format.');
  }

  if (job.end != null && !isTime(job.end)) {
    throw new Error('Job end must use HH:MM 24-hour format.');
  }
}

function validateSavedJob(job) {
  if (!job || typeof job !== 'object' || Array.isArray(job)) {
    throw new Error('Each saved job must be an object.');
  }
  if (!isNonEmptyString(job.name)) {
    throw new Error('Each saved job needs a name.');
  }
}

function stableJobKey(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'unnamed';
}

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) && !Number.isNaN(Date.parse(`${value}T00:00:00`));
}

function isTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value));
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

module.exports = {
  CURRENT_VERSION,
  LEGACY_VERSION,
  DEFAULT_BACKUP_LIMIT,
  DEFAULT_PREFERENCES,
  createDefaultState,
  normalizeState,
  validateImportedState,
  saveJsonAtomic,
  createBackup,
  pruneBackups,
  formatTimestamp,
};
