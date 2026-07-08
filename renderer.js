// Front-end logic. Talks to the main process only through window.api
// (defined in preload.js). Never touches the filesystem directly.

const {
  normalizeTimeInput,
  minutesBetween,
  minsToHrs,
  to12h,
  computeDay,
} = window.timeUtils;

const DEFAULT_PREFERENCES = {
  defaultBreakMinutes: 30,
  defaultStartTime: '',
  defaultBillable: true,
  clearNotesWhenCopyingDay: true,
};

let users = [];
let activeUserId = null;
let days = [];
let submissions = [];
let preferences = { ...DEFAULT_PREFERENCES };
let favoriteJobs = [];
let jobs = [];
let editingId = null;
let dataInfo = { dataFile: '', backupDir: '' };
let selectedWeekStart = startOfWeek(todayISO());
let pendingDelete = null;
let resolveUserName = null;
let resolveConfirm = null;

const el = (id) => document.getElementById(id);
const dateInput = el('date');
const breakInput = el('break');
const jobsContainer = el('jobsContainer');
const addJobBtn = el('addJobBtn');
const copyPreviousDayBtn = el('copyPreviousDayBtn');
const repeatLastJobBtn = el('repeatLastJobBtn');
const summaryEl = el('summary');
const saveBtn = el('saveBtn');
const cancelEditBtn = el('cancelEditBtn');
const exportBtn = el('exportBtn');
const exportAllBtn = el('exportAllBtn');
const importEntriesCsvBtn = el('importEntriesCsvBtn');
const daysList = el('daysList');
const emptyMsg = el('empty');
const totalEl = el('total');
const toastEl = el('toast');
const toastText = el('toastText');
const toastActionBtn = el('toastActionBtn');
const trackerPage = el('trackerPage');
const historyPage = el('historyPage');
const settingsPage = el('settingsPage');
const weekLabel = el('weekLabel');
const weekGrid = el('weekGrid');
const weekTotal = el('weekTotal');
const weekDays = el('weekDays');
const weekJobs = el('weekJobs');
const weekSubmitted = el('weekSubmitted');
const prevWeekBtn = el('prevWeekBtn');
const nextWeekBtn = el('nextWeekBtn');
const thisWeekBtn = el('thisWeekBtn');
const reviewWeekBtn = el('reviewWeekBtn');
const userSelect = el('userSelect');
const addUserBtn = el('addUserBtn');
const renameUserBtn = el('renameUserBtn');
const userModal = el('userModal');
const userModalForm = el('userModalForm');
const userModalTitle = el('userModalTitle');
const userNameInput = el('userNameInput');
const userModalCancelBtn = el('userModalCancelBtn');
const confirmModal = el('confirmModal');
const confirmModalTitle = el('confirmModalTitle');
const confirmModalMessage = el('confirmModalMessage');
const confirmCancelBtn = el('confirmCancelBtn');
const confirmOkBtn = el('confirmOkBtn');
const weekReviewModal = el('weekReviewModal');
const weekReviewTitle = el('weekReviewTitle');
const weekReviewStatus = el('weekReviewStatus');
const weekReviewContent = el('weekReviewContent');
const weekReviewText = el('weekReviewText');
const closeWeekReviewBtn = el('closeWeekReviewBtn');
const copySummaryBtn = el('copySummaryBtn');
const exportWeekCsvBtn = el('exportWeekCsvBtn');
const markSentBtn = el('markSentBtn');
const defaultBreakInput = el('defaultBreakInput');
const defaultStartInput = el('defaultStartInput');
const clearNotesCopyInput = el('clearNotesCopyInput');
const savePrefsBtn = el('savePrefsBtn');
const dataFilePath = el('dataFilePath');
const backupDirPath = el('backupDirPath');
const backupNowBtn = el('backupNowBtn');
const exportDataBtn = el('exportDataBtn');
const importDataBtn = el('importDataBtn');
const importEntriesCsvSettingsBtn = el('importEntriesCsvSettingsBtn');
const jobNameInput = el('jobNameInput');
const addSavedJobBtn = el('addSavedJobBtn');
const jobSearchInput = el('jobSearchInput');
const jobsSettingsList = el('jobsSettingsList');

// --- Date helpers ----------------------------------------------------------

function todayISO() {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}

function isoToLocalDate(iso) {
  const [year, month, day] = String(iso).split('-').map(Number);
  return new Date(year, month - 1, day);
}

function dateToISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(iso, amount) {
  const date = isoToLocalDate(iso);
  date.setDate(date.getDate() + amount);
  return dateToISO(date);
}

function startOfWeek(iso) {
  const date = isoToLocalDate(iso);
  const daysSinceMonday = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - daysSinceMonday);
  return dateToISO(date);
}

function formatWeekDate(iso) {
  return isoToLocalDate(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDateUS(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

function formatDateLong(iso) {
  return isoToLocalDate(iso).toLocaleDateString(undefined, {
    weekday: 'long',
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  });
}

// --- General helpers -------------------------------------------------------

let toastTimer = null;
let toastAction = null;
function toast(msg, actionLabel = '', actionHandler = null) {
  toastText.textContent = msg;
  toastAction = actionHandler;
  toastActionBtn.textContent = actionLabel;
  toastActionBtn.style.display = actionLabel && actionHandler ? 'inline-block' : 'none';
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
    toastAction = null;
  }, actionHandler ? 8000 : 2600);
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeId(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function jobKey(name) {
  return String(name || '').trim().toLowerCase();
}

function jobIdFromName(name) {
  const slug = jobKey(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `job_${slug || makeId()}`;
}

function normalizePreferences(value) {
  return { ...DEFAULT_PREFERENCES, ...(value && typeof value === 'object' ? value : {}) };
}

function normalizeJobs(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const normalized = [];
  for (const job of value) {
    const name = String(job && job.name ? job.name : '').trim();
    const key = jobKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    normalized.push({
      id: job.id || jobIdFromName(name),
      name,
      type: job.type === 'project' ? 'project' : 'customer',
      customer: job.customer || name.split(':')[0].trim(),
      project: job.project || (name.includes(':') ? name.split(':').slice(1).join(':').trim() : null),
      archived: Boolean(job.archived),
    });
  }
  return normalized;
}

function seedJobsFromQuickBooks() {
  return normalizeJobs((window.quickbooksJobs || []).map((job) => ({
    id: jobIdFromName(job.name),
    name: job.name,
    type: job.type,
    customer: job.customer,
    project: job.project,
    archived: false,
  })));
}

function activeUser() {
  return users.find((user) => user.id === activeUserId) || users[0] || { id: 'user-1', name: 'User 1' };
}

function activeDays() {
  return days.filter((day) => day.userId === activeUserId);
}

function weekEnd(weekStart = selectedWeekStart) {
  return addDays(weekStart, 6);
}

function selectedWeekEntries(weekStart = selectedWeekStart) {
  const end = weekEnd(weekStart);
  return activeDays()
    .filter((day) => day.date >= weekStart && day.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function totalMinutesForDays(entries) {
  return entries.reduce((sum, day) => sum + computeDay(day.jobs || [], day.breakMinutes || 0).workedMin, 0);
}

async function persist(options = {}) {
  const saved = await window.api.saveEntries({
    version: 3,
    users,
    activeUserId,
    days,
    submissions,
    preferences,
    favoriteJobs,
    jobs,
  }, options);
  if (saved && Array.isArray(saved.days)) applyState(saved, { keepForm: true });
}

function applyState(state, options = {}) {
  if (!options.keepForm) {
    pendingDelete = null;
    toastAction = null;
    toastEl.classList.remove('show');
  }
  users = Array.isArray(state.users) && state.users.length ? state.users : [{ id: 'user-1', name: 'User 1' }];
  activeUserId = users.some((user) => user.id === state.activeUserId) ? state.activeUserId : users[0].id;
  days = Array.isArray(state.days) ? state.days : [];
  submissions = Array.isArray(state.submissions) ? state.submissions : [];
  preferences = normalizePreferences(state.preferences);
  favoriteJobs = Array.isArray(state.favoriteJobs) ? state.favoriteJobs.filter((name) => typeof name === 'string') : [];
  jobs = normalizeJobs(state.jobs && state.jobs.length ? state.jobs : seedJobsFromQuickBooks());
  renderUsers();
  if (!options.keepForm) clearForm();
  render();
  renderSettings();
}

// --- Modals ----------------------------------------------------------------

function closeUserModal(name = null) {
  userModal.classList.remove('open');
  const resolve = resolveUserName;
  resolveUserName = null;
  if (resolve) resolve(name);
}

function askForUserName(title, currentName = '') {
  userModalTitle.textContent = title;
  userNameInput.value = currentName;
  userModal.classList.add('open');
  setTimeout(() => {
    userNameInput.focus();
    userNameInput.select();
  }, 0);
  return new Promise((resolve) => {
    resolveUserName = resolve;
  });
}

function closeConfirm(value = false) {
  confirmModal.classList.remove('open');
  const resolve = resolveConfirm;
  resolveConfirm = null;
  if (resolve) resolve(value);
}

function confirmAction(title, message, okLabel = 'OK') {
  confirmModalTitle.textContent = title;
  confirmModalMessage.textContent = message;
  confirmOkBtn.textContent = okLabel;
  confirmModal.classList.add('open');
  setTimeout(() => confirmOkBtn.focus(), 0);
  return new Promise((resolve) => {
    resolveConfirm = resolve;
  });
}

// --- Users -----------------------------------------------------------------

function renderUsers() {
  userSelect.innerHTML = '';
  for (const user of users) {
    const option = document.createElement('option');
    option.value = user.id;
    option.textContent = user.name;
    userSelect.appendChild(option);
  }
  userSelect.value = activeUserId;
}

async function addUser() {
  const name = await askForUserName('Add user');
  if (!name || !name.trim()) return;
  const user = { id: makeId('user-'), name: name.trim() };
  users.push(user);
  activeUserId = user.id;
  await persist({ backup: true });
  clearForm();
  renderUsers();
  render();
  toast(`Now logging time for ${user.name}.`);
}

async function renameUser() {
  const user = activeUser();
  const name = await askForUserName('Rename user', user.name);
  if (!name || !name.trim()) return;
  user.name = name.trim();
  await persist({ backup: true });
  renderUsers();
  render();
  toast('User name updated.');
}

// --- Job data --------------------------------------------------------------

function visibleJobs() {
  return jobs.filter((job) => !job.archived);
}

function favoriteJobNames() {
  const seen = new Set();
  return favoriteJobs
    .map((name) => String(name).trim())
    .filter((name) => {
      const key = jobKey(name);
      if (!key || seen.has(key)) return false;
      const saved = jobs.find((job) => jobKey(job.name) === key);
      if (saved && saved.archived) return false;
      seen.add(key);
      return true;
    });
}

function recentJobNames(limit = 5) {
  const names = [];
  const seen = new Set();
  for (const day of [...activeDays()].sort((a, b) => b.date.localeCompare(a.date))) {
    for (const job of [...(day.jobs || [])].reverse()) {
      const name = String(job.customer || '').trim();
      const key = jobKey(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      names.push(name);
      if (names.length === limit) return names;
    }
  }
  return names;
}

function parseJobName(name) {
  const trimmed = String(name || '').trim();
  const parts = trimmed.split(':');
  if (parts.length > 1) {
    const customer = parts.shift().trim();
    const project = parts.join(':').trim();
    return { name: `${customer}: ${project}`, type: 'project', customer, project };
  }
  return { name: trimmed, type: 'customer', customer: trimmed, project: null };
}

function ensureJobExists(name) {
  const parsed = parseJobName(name);
  if (!parsed.name) return null;
  const key = jobKey(parsed.name);
  let existing = jobs.find((job) => jobKey(job.name) === key);
  if (existing) {
    existing.archived = false;
    return existing;
  }
  existing = { id: jobIdFromName(parsed.name), ...parsed, archived: false };
  jobs.push(existing);
  if (parsed.type === 'project' && !jobs.some((job) => jobKey(job.name) === jobKey(parsed.customer))) {
    jobs.push({
      id: jobIdFromName(parsed.customer),
      name: parsed.customer,
      type: 'customer',
      customer: parsed.customer,
      project: null,
      archived: false,
    });
  }
  jobs = normalizeJobs(jobs);
  return existing;
}

function isFavoriteJob(name) {
  return favoriteJobNames().some((favorite) => jobKey(favorite) === jobKey(name));
}

async function toggleFavoriteJob(name) {
  const clean = String(name || '').trim();
  if (!clean) return toast('Pick or type a job before favoriting it.');
  ensureJobExists(clean);
  if (isFavoriteJob(clean)) {
    favoriteJobs = favoriteJobs.filter((favorite) => jobKey(favorite) !== jobKey(clean));
    toast('Favorite removed.');
  } else {
    favoriteJobs.push(clean);
    toast('Favorite added.');
  }
  await persist();
  renderSettings();
  updateFavoriteButtons();
}

function updateFavoriteButtons() {
  jobsContainer.querySelectorAll('.job-row').forEach((row) => {
    const value = row.querySelector('.j-customer').value.trim();
    row.querySelector('.fav').classList.toggle('active', Boolean(value) && isFavoriteJob(value));
  });
}

function renderJobMenu(menu, query = '') {
  const search = query.trim().toLowerCase();
  const seenOptions = new Set();
  const groups = new Map();
  for (const job of visibleJobs()) {
    if (!job.name.toLowerCase().includes(search) &&
      !String(job.customer || '').toLowerCase().includes(search) &&
      !String(job.project || '').toLowerCase().includes(search)) {
      continue;
    }
    if (!groups.has(job.customer)) groups.set(job.customer, { customer: null, projects: [] });
    const group = groups.get(job.customer);
    if (job.type === 'customer') group.customer = job;
    else group.projects.push(job);
  }
  menu.innerHTML = '';

  const addOption = (section, name, label, className = '') => {
    const key = jobKey(name);
    if (!key || seenOptions.has(key)) return false;
    seenOptions.add(key);
    const option = document.createElement('button');
    option.type = 'button';
    option.className = `job-option ${className}`;
    option.setAttribute('data-job-name', name);
    option.innerHTML = `${escapeHtml(name)}<small>${escapeHtml(label)}</small>`;
    section.appendChild(option);
    return true;
  };

  let matchCount = 0;
  const favorites = favoriteJobNames().filter((name) => name.toLowerCase().includes(search));
  if (favorites.length) {
    const section = document.createElement('div');
    section.className = 'job-favorites';
    section.innerHTML = '<div class="job-menu-label">Favorite jobs</div>';
    for (const name of favorites) if (addOption(section, name, 'Favorite', 'job-favorite-option')) matchCount += 1;
    menu.appendChild(section);
  }

  const recents = recentJobNames().filter((name) => name.toLowerCase().includes(search));
  if (recents.length) {
    const section = document.createElement('div');
    section.className = 'job-recents';
    section.innerHTML = '<div class="job-menu-label">Recent jobs</div>';
    for (const name of recents) if (addOption(section, name, 'Recent', 'job-recent-option')) matchCount += 1;
    menu.appendChild(section);
  }

  for (const [customer, group] of groups) {
    const section = document.createElement('div');
    section.className = 'job-group';

    const customerJob = group.customer || { name: customer };
    if (addOption(section, customerJob.name, 'Customer', 'job-customer-option')) matchCount += 1;

    for (const job of group.projects.sort((a, b) => a.project.localeCompare(b.project))) {
      if (addOption(section, job.name, 'Project', 'job-project-option')) matchCount += 1;
    }

    if (section.children.length) menu.appendChild(section);
  }

  if (!matchCount) {
    const empty = document.createElement('div');
    empty.className = 'job-no-results';
    empty.textContent = 'No matching saved jobs. You can keep your typed value.';
    menu.appendChild(empty);
  }
}

function setupJobPicker(row) {
  const input = row.querySelector('.j-customer');
  const menu = row.querySelector('.job-menu');

  const openMenu = () => {
    renderJobMenu(menu, input.value);
    menu.classList.add('open');
  };

  input.addEventListener('focus', openMenu);
  input.addEventListener('input', () => {
    openMenu();
    updateFavoriteButtons();
    updateSummary();
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') menu.classList.remove('open');
  });
  menu.addEventListener('mousedown', (ev) => {
    const option = ev.target.closest('[data-job-name]');
    if (!option) return;
    ev.preventDefault();
    input.value = option.getAttribute('data-job-name');
    menu.classList.remove('open');
    input.focus();
    updateFavoriteButtons();
    updateSummary();
  });
  input.addEventListener('blur', () => setTimeout(() => menu.classList.remove('open'), 0));
}

// --- Job rows --------------------------------------------------------------

function addJobRow(job = { customer: '', start: '', end: '', notes: '' }) {
  const row = document.createElement('div');
  row.className = 'job-row';
  row.innerHTML = `
    <div class="job-picker">
      <input type="text" class="j-customer" placeholder="Select or type a job" autocomplete="off" />
      <div class="job-menu"></div>
    </div>
    <input type="text" class="j-start" placeholder="8:00 AM" />
    <input type="text" class="j-end" placeholder="4:30 PM" />
    <input type="text" class="j-notes" placeholder="What you did" />
    <button class="fav icon" type="button" title="Toggle favorite">*</button>
    <button class="rm icon danger" type="button" title="Remove this job">&times;</button>`;
  row.querySelector('.j-customer').value = job.customer || '';
  row.querySelector('.j-start').value = job.start ? to12h(job.start) : '';
  row.querySelector('.j-end').value = job.end ? to12h(job.end) : '';
  row.querySelector('.j-notes').value = job.notes || '';

  setupJobPicker(row);
  row.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', updateSummary));
  row.querySelectorAll('.j-start, .j-end').forEach((inp) => inp.addEventListener('blur', () => {
    const normalized = normalizeTimeInput(inp.value);
    if (normalized) inp.value = to12h(normalized);
    updateSummary();
  }));
  row.querySelector('.j-notes').addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    if (row === jobsContainer.lastElementChild) saveDay();
    else row.nextElementSibling?.querySelector('.j-customer')?.focus();
  });
  row.querySelector('.j-end').addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    addJobRow();
    updateSummary();
    jobsContainer.lastElementChild.querySelector('.j-customer').focus();
  });
  row.querySelector('.fav').addEventListener('click', () => toggleFavoriteJob(row.querySelector('.j-customer').value));
  row.querySelector('.rm').addEventListener('click', () => {
    row.remove();
    if (!jobsContainer.children.length) addJobRow();
    updateSummary();
  });

  jobsContainer.appendChild(row);
  updateFavoriteButtons();
}

function readJobRows() {
  return [...jobsContainer.querySelectorAll('.job-row')].map((row) => ({
    customer: row.querySelector('.j-customer').value.trim(),
    start: row.querySelector('.j-start').value.trim(),
    end: row.querySelector('.j-end').value.trim(),
    notes: row.querySelector('.j-notes').value.trim(),
  }));
}

function updateSummary() {
  const breakMin = Math.max(0, Number(breakInput.value) || 0);
  const c = computeDay(readJobRows(), breakMin);

  if (!c.timed.length) {
    summaryEl.innerHTML = 'Add a job with a start and end time to see your day summary.';
    return;
  }

  const warnings = dayWarnings(c);
  const warningHtml = warnings.length ? ` - <span class="warn">${escapeHtml(warnings.join(' '))}</span>` : ' - <span class="ok">fully accounted</span>';
  const deduction = c.deductedBreakMin
    ? ` - <span class="ok">${c.deductedBreakMin} min break deducted from job time</span>`
    : '';

  summaryEl.innerHTML =
    `On site <strong>${to12h(c.startStr)} - ${to12h(c.endStr)}</strong> - ` +
    `Worked <strong>${minsToHrs(c.workedMin)} h</strong> across ${c.timed.length} job${c.timed.length > 1 ? 's' : ''} - ` +
    `Break ${c.breakMin} min${deduction}${warningHtml}`;
}

function dayWarnings(computed) {
  const warnings = [];
  if (computed.overlaps && computed.overlaps.length) {
    warnings.push(`Jobs overlap by ${computed.overlaps.reduce((sum, item) => sum + item.overlapMin, 0)} min.`);
  }
  if (Math.abs(computed.unaccounted) >= 1) {
    if (computed.unaccounted > 0) warnings.push(`${computed.unaccounted} min on site is not assigned.`);
    else warnings.push(`Jobs plus break overlap by ${-computed.unaccounted} min.`);
  }
  return warnings;
}

// --- Save / edit / delete --------------------------------------------------

function clearForm() {
  editingId = null;
  dateInput.value = todayISO();
  breakInput.value = Number.isFinite(Number(preferences.defaultBreakMinutes)) ? String(preferences.defaultBreakMinutes) : '';
  jobsContainer.innerHTML = '';
  addJobRow({ start: preferences.defaultStartTime || '' });
  saveBtn.textContent = 'Add day';
  cancelEditBtn.style.display = 'none';
  updateSummary();
}

async function saveDay() {
  const date = dateInput.value;
  const breakMinutes = Math.max(0, Number(breakInput.value) || 0);
  const jobsToSave = readJobRows().filter((j) => j.customer || j.start || j.end || j.notes);

  if (!date) return toast('Please pick a date.');
  if (!jobsToSave.length) return toast('Add at least one job.');
  for (const j of jobsToSave) {
    if (!j.customer) return toast('Every job needs a customer / job name.');
    if (!j.start || !j.end) return toast(`Job "${j.customer}" needs a start and end time.`);
    const start = normalizeTimeInput(j.start);
    const end = normalizeTimeInput(j.end);
    if (!start || !end) return toast(`Job "${j.customer}" needs times like "8:00 AM" or "4:30 PM".`);
    j.start = start;
    j.end = end;
    ensureJobExists(j.customer);
  }

  const warnings = dayWarnings(computeDay(jobsToSave, breakMinutes));
  if (warnings.length) {
    const ok = await confirmAction('Save flagged day?', warnings.join(' '), 'Save anyway');
    if (!ok) return;
  }

  if (editingId) {
    const day = days.find((d) => d.id === editingId);
    if (day) {
      const oldDate = day.date;
      Object.assign(day, { date, breakMinutes, jobs: jobsToSave });
      markWeekChangedForDate(oldDate);
      markWeekChangedForDate(date);
    }
    toast('Day updated.');
  } else {
    days.push({
      id: makeId('day-'),
      userId: activeUserId,
      date,
      breakMinutes,
      jobs: jobsToSave,
    });
    markWeekChangedForDate(date);
    toast('Day added.');
  }

  await persist({ backup: Boolean(editingId) });
  clearForm();
  render();
  renderSettings();
}

function startEdit(id) {
  const day = days.find((d) => d.id === id);
  if (!day) return;
  editingId = id;
  dateInput.value = day.date;
  breakInput.value = day.breakMinutes || '';
  jobsContainer.innerHTML = '';
  (day.jobs || []).forEach(addJobRow);
  if (!jobsContainer.children.length) addJobRow();
  saveBtn.textContent = 'Save changes';
  cancelEditBtn.style.display = 'inline-block';
  updateSummary();
  showPage('tracker');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function deleteDay(id) {
  const day = days.find((d) => d.id === id);
  if (!day) return;
  const ok = await confirmAction('Delete saved day?', `Delete ${formatDateUS(day.date)} and all of its jobs?`, 'Delete');
  if (!ok) return;
  const index = days.findIndex((d) => d.id === id);
  pendingDelete = { day, index };
  days.splice(index, 1);
  markWeekChangedForDate(day.date);
  if (editingId === id) clearForm();
  await persist({ backup: true });
  render();
  toast('Day deleted.', 'Undo', undoDelete);
}

async function undoDelete() {
  if (!pendingDelete) return;
  days.splice(Math.max(0, pendingDelete.index), 0, pendingDelete.day);
  markWeekChangedForDate(pendingDelete.day.date);
  pendingDelete = null;
  await persist();
  render();
  toast('Day restored.');
}

function copyPreviousDay() {
  const currentDate = dateInput.value || todayISO();
  const previous = activeDays()
    .filter((day) => day.date < currentDate)
    .sort((a, b) => b.date.localeCompare(a.date))[0] ||
    activeDays().sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!previous) return toast('No previous day to copy.');

  breakInput.value = previous.breakMinutes || '';
  jobsContainer.innerHTML = '';
  for (const job of previous.jobs || []) {
    addJobRow({
      ...job,
      notes: preferences.clearNotesWhenCopyingDay ? '' : job.notes,
    });
  }
  if (!jobsContainer.children.length) addJobRow();
  updateSummary();
  toast('Previous day copied.');
}

function repeatLastJob() {
  const name = recentJobNames(1)[0];
  if (!name) return toast('No recent job to repeat.');
  addJobRow({ customer: name, start: preferences.defaultStartTime || '', end: '', notes: '' });
  updateSummary();
  jobsContainer.lastElementChild.querySelector('.j-start').focus();
}

// --- Export and submission -------------------------------------------------

async function exportWeekCsv(weekStart = selectedWeekStart, askToMarkSent = true) {
  const entries = selectedWeekEntries(weekStart);
  const hasJobs = entries.some((d) => (d.jobs || []).some((j) => j.start && j.end));
  if (!hasJobs) return toast('Nothing to export for this week.');

  const result = await window.api.exportCsv(entries, {
    defaultPath: `time-entries-${weekStart}-to-${weekEnd(weekStart)}.csv`,
    title: 'Export selected week to QuickBooks CSV',
  });
  if (!result.ok) {
    if (!result.canceled) toast('Export failed: ' + (result.error || 'unknown error'));
    return;
  }

  toast('Week CSV saved.');
  if (askToMarkSent && !findSubmission(weekStart)) {
    const ok = await confirmAction('Mark week as sent?', 'The CSV was saved. Mark this week as sent?', 'Mark sent');
    if (ok) await markWeekSent(weekStart, 'csv');
  }
}

async function exportAllCsv() {
  const currentDays = activeDays();
  const hasJobs = currentDays.some((d) => (d.jobs || []).some((j) => j.start && j.end));
  if (!hasJobs) return toast('Nothing to export yet.');
  const result = await window.api.exportCsv(currentDays, {
    defaultPath: 'all-time-entries.csv',
    title: 'Export all time entries to QuickBooks CSV',
  });
  if (result.ok) toast('All-time CSV saved.');
  else if (!result.canceled) toast('Export failed: ' + (result.error || 'unknown error'));
}

async function importEntriesCsv() {
  const user = activeUser();
  const ok = await confirmAction(
    'Import entries CSV?',
    `Imported entries will be added as editable copies for ${user.name}. Existing entries will not be changed.`,
    'Choose CSV',
  );
  if (!ok) return;

  const result = await window.api.importEntriesCsv({ defaultStartTime: preferences.defaultStartTime || '08:00' });
  if (!result.ok) {
    if (!result.canceled) toast('Import failed: ' + (result.error || 'unknown error'));
    return;
  }

  const existingDates = new Set(activeDays().map((day) => day.date));
  const duplicateDates = [...new Set(result.days.filter((day) => existingDates.has(day.date)).map((day) => day.date))];
  if (duplicateDates.length) {
    const importDuplicates = await confirmAction(
      'Import duplicate dates?',
      `${duplicateDates.length} imported date(s) already have entries for ${user.name}. Import them as additional editable days?`,
      'Import copies',
    );
    if (!importDuplicates) return;
  }

  for (const importedDay of result.days) {
    days.push({
      ...importedDay,
      id: makeId('day-'),
      userId: activeUserId,
      jobs: importedDay.jobs.map((job) => ({ ...job })),
    });
    for (const job of importedDay.jobs) ensureJobExists(job.customer);
    markWeekChangedForDate(importedDay.date);
  }
  await persist({ backup: true });
  render();
  renderSettings();
  toast(`Imported ${result.days.length} editable day(s) for ${user.name}.`);
}

function findSubmission(weekStart = selectedWeekStart) {
  return submissions.find((submission) => submission.userId === activeUserId && submission.weekStart === weekStart);
}

function submissionChanged(submission) {
  return Boolean(submission && submission.changedAt && (!submission.sentAt || submission.changedAt > submission.sentAt));
}

function markWeekChangedForDate(date) {
  const weekStart = startOfWeek(date);
  const submission = findSubmission(weekStart);
  if (submission) submission.changedAt = new Date().toISOString();
}

async function markWeekSent(weekStart = selectedWeekStart, method = 'manual') {
  const entries = selectedWeekEntries(weekStart);
  const existing = findSubmission(weekStart);
  const submission = {
    id: existing ? existing.id : makeId('sub-'),
    userId: activeUserId,
    weekStart,
    sentAt: new Date().toISOString(),
    method,
    notes: '',
    totalHours: Number(minsToHrs(totalMinutesForDays(entries))),
    changedAt: null,
  };
  if (existing) Object.assign(existing, submission);
  else submissions.push(submission);
  await persist({ backup: true });
  render();
  renderWeekReview();
  toast('Week marked as sent.');
}

async function unmarkWeekSent(weekStart = selectedWeekStart) {
  submissions = submissions.filter((submission) => !(submission.userId === activeUserId && submission.weekStart === weekStart));
  await persist({ backup: true });
  render();
  renderWeekReview();
  toast('Week marked as not sent.');
}

function buildWeekSummary(weekStart = selectedWeekStart) {
  const entries = selectedWeekEntries(weekStart);
  const lines = [
    `Hours for ${activeUser().name}`,
    `Week of ${formatDateUS(weekStart)} - ${formatDateUS(weekEnd(weekStart))}`,
    '',
  ];

  for (let index = 0; index < 7; index += 1) {
    const iso = addDays(weekStart, index);
    const dayEntries = entries.filter((day) => day.date === iso);
    if (!dayEntries.length) continue;
    lines.push(formatDateLong(iso));
    for (const day of dayEntries) {
      for (const job of day.jobs || []) {
        const hours = job.start && job.end ? minsToHrs(minutesBetween(job.start, job.end)) : '0.00';
        const notes = job.notes ? `, ${job.notes}` : '';
        lines.push(`- ${job.customer}, ${to12h(job.start)} - ${to12h(job.end)}, ${hours} h${notes}`);
      }
      lines.push(`Break: ${day.breakMinutes || 0} min`);
      lines.push(`Total: ${minsToHrs(computeDay(day.jobs || [], day.breakMinutes || 0).workedMin)} h`);
    }
    lines.push('');
  }

  lines.push(`Weekly total: ${minsToHrs(totalMinutesForDays(entries))} h`);
  return lines.join('\n');
}

function openWeekReview() {
  weekReviewModal.classList.add('open');
  renderWeekReview();
}

function closeWeekReview() {
  weekReviewModal.classList.remove('open');
}

function renderWeekReview() {
  if (!weekReviewModal.classList.contains('open')) return;
  const entries = selectedWeekEntries();
  const submission = findSubmission();
  weekReviewTitle.textContent = `Review week: ${formatDateUS(selectedWeekStart)} - ${formatDateUS(weekEnd())}`;
  weekReviewStatus.textContent = submission
    ? `Sent ${new Date(submission.sentAt).toLocaleString()} by ${submission.method}${submissionChanged(submission) ? ', changed since sent' : ''}.`
    : 'Not marked as sent yet.';
  weekReviewText.value = buildWeekSummary();
  markSentBtn.textContent = submission ? 'Mark not sent' : 'Mark sent';
  weekReviewContent.innerHTML = '';

  for (let index = 0; index < 7; index += 1) {
    const iso = addDays(selectedWeekStart, index);
    const dayEntries = entries.filter((day) => day.date === iso);
    const block = document.createElement('div');
    block.className = 'review-day';
    if (!dayEntries.length) {
      block.innerHTML = `<strong>${escapeHtml(formatDateLong(iso))}</strong><span class="day-stats">No time logged</span>`;
      weekReviewContent.appendChild(block);
      continue;
    }
    const html = [`<strong>${escapeHtml(formatDateLong(iso))}</strong>`];
    for (const day of dayEntries) {
      const computed = computeDay(day.jobs || [], day.breakMinutes || 0);
      html.push(`<div class="day-stats">Worked ${minsToHrs(computed.workedMin)} h - Break ${computed.breakMin} min</div>`);
      for (const job of day.jobs || []) {
        html.push(`<div class="day-job"><span class="cust">${escapeHtml(job.customer)}</span> ${to12h(job.start)} - ${to12h(job.end)}${job.notes ? ` <span class="note">- ${escapeHtml(job.notes)}</span>` : ''}</div>`);
      }
      const warnings = dayWarnings(computed);
      if (warnings.length) html.push(`<div class="review-warning">${escapeHtml(warnings.join(' '))}</div>`);
    }
    block.innerHTML = html.join('');
    weekReviewContent.appendChild(block);
  }
}

async function copyWeekSummary() {
  const text = buildWeekSummary();
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    weekReviewText.focus();
    weekReviewText.select();
    document.execCommand('copy');
  }
  toast('Weekly summary copied.');
}

// --- Pages and history -----------------------------------------------------

function showPage(page) {
  trackerPage.classList.toggle('active', page === 'tracker');
  historyPage.classList.toggle('active', page === 'history');
  settingsPage.classList.toggle('active', page === 'settings');
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.page === page);
  });
  if (page === 'history') render();
  if (page === 'settings') renderSettings();
}

function render() {
  daysList.innerHTML = '';
  let totalMin = 0;
  let weekMin = 0;
  let weekJobCount = 0;
  const end = weekEnd();

  const currentDays = activeDays();
  const sorted = [...currentDays].sort((a, b) => (a.date < b.date ? 1 : -1));
  const weekEntries = selectedWeekEntries();

  for (const day of sorted) {
    totalMin += computeDay(day.jobs || [], day.breakMinutes || 0).workedMin;
  }

  for (const day of weekEntries) {
    const c = computeDay(day.jobs || [], day.breakMinutes || 0);
    weekMin += c.workedMin;
    weekJobCount += (day.jobs || []).length;

    const block = document.createElement('div');
    block.className = 'day-block';

    const jobsHtml = (day.jobs || [])
      .map((j) => {
        const hrs = j.start && j.end ? `(${minsToHrs(minutesBetween(j.start, j.end))} h)` : '';
        const note = j.notes ? ` <span class="note">- ${escapeHtml(j.notes)}</span>` : '';
        return `<div class="day-job"><span class="cust">${escapeHtml(j.customer)}</span> ` +
          `${to12h(j.start)} - ${to12h(j.end)} ${hrs}${note}</div>`;
      })
      .join('');
    const warnings = dayWarnings(c);

    block.innerHTML = `
      <div class="day-header">
        <div class="day-title">${formatDateUS(day.date)}</div>
        <div>
          <button class="link" data-edit="${day.id}" type="button">Edit</button>
          <button class="link danger" data-del="${day.id}" type="button">Delete</button>
        </div>
      </div>
      <div class="day-stats">
        On site ${to12h(c.startStr)} - ${to12h(c.endStr)} -
        Worked ${minsToHrs(c.workedMin)} h - Break ${c.breakMin} min
      </div>
      ${warnings.length ? `<div class="review-warning">${escapeHtml(warnings.join(' '))}</div>` : ''}
      ${jobsHtml}`;
    daysList.appendChild(block);
  }

  weekLabel.textContent = `${formatWeekDate(selectedWeekStart)} - ${formatWeekDate(end)}, ${isoToLocalDate(end).getFullYear()}`;
  weekTotal.textContent = `${minsToHrs(weekMin)} h`;
  weekDays.textContent = String(weekEntries.length);
  weekJobs.textContent = String(weekJobCount);

  const submission = findSubmission();
  weekSubmitted.textContent = submission
    ? (submissionChanged(submission) ? 'Sent, changed' : `Sent ${formatDateUS(submission.weekStart)}`)
    : 'Not sent';

  weekGrid.innerHTML = '';
  for (let index = 0; index < 7; index += 1) {
    const iso = addDays(selectedWeekStart, index);
    const entries = weekEntries.filter((day) => day.date === iso);
    const workedMin = entries.reduce((sum, day) => sum + computeDay(day.jobs || [], day.breakMinutes || 0).workedMin, 0);
    const jobCount = entries.reduce((sum, day) => sum + (day.jobs || []).length, 0);
    const card = document.createElement('div');
    card.className = `week-day${iso === todayISO() ? ' today' : ''}`;
    card.innerHTML = `
      <div class="week-day-name">${isoToLocalDate(iso).toLocaleDateString(undefined, { weekday: 'short' })}</div>
      <div class="week-day-date">${formatWeekDate(iso)}</div>
      <div class="week-day-hours">${minsToHrs(workedMin)} h</div>
      <div class="week-day-jobs">${jobCount} job${jobCount === 1 ? '' : 's'}</div>`;
    weekGrid.appendChild(card);
  }

  emptyMsg.textContent = currentDays.length
    ? 'No days logged for this week.'
    : 'No days logged yet - add your first one from Log time.';
  emptyMsg.style.display = weekEntries.length ? 'none' : 'block';
  totalEl.textContent = minsToHrs(totalMin);
  if (weekReviewModal.classList.contains('open')) renderWeekReview();
}

// --- Settings --------------------------------------------------------------

function renderSettings() {
  defaultBreakInput.value = preferences.defaultBreakMinutes ?? 30;
  defaultStartInput.value = preferences.defaultStartTime ? to12h(preferences.defaultStartTime) : '';
  clearNotesCopyInput.checked = Boolean(preferences.clearNotesWhenCopyingDay);
  dataFilePath.textContent = dataInfo.dataFile || '';
  backupDirPath.textContent = dataInfo.backupDir || '';

  const search = jobSearchInput.value.trim().toLowerCase();
  jobsSettingsList.innerHTML = '';
  for (const job of [...jobs].sort((a, b) => a.name.localeCompare(b.name))) {
    if (search && !job.name.toLowerCase().includes(search)) continue;
    const row = document.createElement('div');
    row.className = `job-settings-row${job.archived ? ' archived' : ''}`;
    row.innerHTML = `
      <div class="job-name">${escapeHtml(job.name)}<small>${job.archived ? 'Hidden' : job.type}</small></div>
      <button class="link" data-job-fav="${job.id}" type="button">${isFavoriteJob(job.name) ? 'Unfavorite' : 'Favorite'}</button>
      <div class="row">
        <button class="link" data-job-rename="${job.id}" type="button">Rename</button>
        <button class="link ${job.archived ? '' : 'danger'}" data-job-archive="${job.id}" type="button">${job.archived ? 'Show' : 'Hide'}</button>
      </div>`;
    jobsSettingsList.appendChild(row);
  }
  if (!jobsSettingsList.children.length) {
    jobsSettingsList.innerHTML = '<div class="empty">No jobs match the search.</div>';
  }
}

async function savePreferences() {
  const start = normalizeTimeInput(defaultStartInput.value);
  if (defaultStartInput.value.trim() && !start) return toast('Default start time is not valid.');
  preferences = {
    ...preferences,
    defaultBreakMinutes: Math.max(0, Number(defaultBreakInput.value) || 0),
    defaultStartTime: start || '',
    clearNotesWhenCopyingDay: clearNotesCopyInput.checked,
  };
  await persist();
  toast('Defaults saved.');
  if (!editingId) clearForm();
}

async function addSavedJobFromInput() {
  const name = jobNameInput.value.trim();
  if (!name) return toast('Enter a job name first.');
  ensureJobExists(name);
  jobNameInput.value = '';
  await persist();
  renderSettings();
  toast('Job saved.');
}

async function renameSavedJob(id) {
  const job = jobs.find((candidate) => candidate.id === id);
  if (!job) return;
  const oldKey = jobKey(job.name);
  const name = await askForUserName('Rename job', job.name);
  if (!name || !name.trim()) return;
  const parsed = parseJobName(name);
  Object.assign(job, parsed, { name: parsed.name });
  favoriteJobs = favoriteJobs.map((favorite) => (jobKey(favorite) === oldKey ? parsed.name : favorite));
  jobs = normalizeJobs(jobs);
  await persist({ backup: true });
  renderSettings();
  toast('Job renamed.');
}

async function toggleArchivedJob(id) {
  const job = jobs.find((candidate) => candidate.id === id);
  if (!job) return;
  job.archived = !job.archived;
  if (job.archived) {
    favoriteJobs = favoriteJobs.filter((favorite) => jobKey(favorite) !== jobKey(job.name));
  }
  await persist();
  renderSettings();
  toast(job.archived ? 'Job hidden.' : 'Job shown.');
}

async function exportData() {
  const result = await window.api.exportData();
  if (result.ok) toast('Data exported.');
  else if (!result.canceled) toast('Export failed: ' + (result.error || 'unknown error'));
}

async function importData() {
  const ok = await confirmAction('Import data?', 'This will replace the current saved data after creating a backup.', 'Import');
  if (!ok) return;
  const result = await window.api.importData();
  if (result.ok) {
    applyState(result.state);
    toast('Data imported.');
  } else if (!result.canceled) {
    toast('Import failed: ' + (result.error || 'unknown error'));
  }
}

async function backupNow() {
  const result = await window.api.backupData();
  toast(result.ok ? 'Backup created.' : 'No data file exists yet.');
}

// --- Wiring ----------------------------------------------------------------

saveBtn.addEventListener('click', saveDay);
cancelEditBtn.addEventListener('click', clearForm);
addJobBtn.addEventListener('click', () => { addJobRow(); updateSummary(); });
copyPreviousDayBtn.addEventListener('click', copyPreviousDay);
repeatLastJobBtn.addEventListener('click', repeatLastJob);
breakInput.addEventListener('input', updateSummary);
exportBtn.addEventListener('click', () => exportWeekCsv());
exportAllBtn.addEventListener('click', exportAllCsv);
importEntriesCsvBtn.addEventListener('click', importEntriesCsv);
reviewWeekBtn.addEventListener('click', openWeekReview);
addUserBtn.addEventListener('click', addUser);
renameUserBtn.addEventListener('click', renameUser);
toastActionBtn.addEventListener('click', () => {
  const action = toastAction;
  toastEl.classList.remove('show');
  toastAction = null;
  if (action) action();
});
userModalForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  closeUserModal(userNameInput.value);
});
userModalCancelBtn.addEventListener('click', () => closeUserModal());
userModal.addEventListener('click', (ev) => {
  if (ev.target === userModal) closeUserModal();
});
confirmCancelBtn.addEventListener('click', () => closeConfirm(false));
confirmOkBtn.addEventListener('click', () => closeConfirm(true));
confirmModal.addEventListener('click', (ev) => {
  if (ev.target === confirmModal) closeConfirm(false);
});
closeWeekReviewBtn.addEventListener('click', closeWeekReview);
weekReviewModal.addEventListener('click', (ev) => {
  if (ev.target === weekReviewModal) closeWeekReview();
});
copySummaryBtn.addEventListener('click', copyWeekSummary);
exportWeekCsvBtn.addEventListener('click', () => exportWeekCsv(selectedWeekStart));
markSentBtn.addEventListener('click', () => {
  if (findSubmission()) unmarkWeekSent();
  else markWeekSent();
});
userSelect.addEventListener('change', async () => {
  pendingDelete = null;
  toastAction = null;
  toastEl.classList.remove('show');
  activeUserId = userSelect.value;
  await persist();
  clearForm();
  render();
});
prevWeekBtn.addEventListener('click', () => {
  selectedWeekStart = addDays(selectedWeekStart, -7);
  render();
});
nextWeekBtn.addEventListener('click', () => {
  selectedWeekStart = addDays(selectedWeekStart, 7);
  render();
});
thisWeekBtn.addEventListener('click', () => {
  selectedWeekStart = startOfWeek(todayISO());
  render();
});
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => showPage(tab.dataset.page));
});
daysList.addEventListener('click', (ev) => {
  const editId = ev.target.getAttribute('data-edit');
  const delId = ev.target.getAttribute('data-del');
  if (editId) startEdit(editId);
  if (delId) deleteDay(delId);
});
savePrefsBtn.addEventListener('click', savePreferences);
backupNowBtn.addEventListener('click', backupNow);
exportDataBtn.addEventListener('click', exportData);
importDataBtn.addEventListener('click', importData);
importEntriesCsvSettingsBtn.addEventListener('click', importEntriesCsv);
addSavedJobBtn.addEventListener('click', addSavedJobFromInput);
jobNameInput.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    ev.preventDefault();
    addSavedJobFromInput();
  }
});
jobSearchInput.addEventListener('input', renderSettings);
jobsSettingsList.addEventListener('click', (ev) => {
  const favoriteId = ev.target.getAttribute('data-job-fav');
  const renameId = ev.target.getAttribute('data-job-rename');
  const archiveId = ev.target.getAttribute('data-job-archive');
  if (favoriteId) {
    const job = jobs.find((candidate) => candidate.id === favoriteId);
    if (job) toggleFavoriteJob(job.name);
  }
  if (renameId) renameSavedJob(renameId);
  if (archiveId) toggleArchivedJob(archiveId);
});
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (userModal.classList.contains('open')) closeUserModal();
  if (confirmModal.classList.contains('open')) closeConfirm(false);
  if (weekReviewModal.classList.contains('open')) closeWeekReview();
});

async function init() {
  const state = await window.api.loadEntries();
  dataInfo = await window.api.getDataInfo();
  applyState(state);
  if (state.loadError) {
    toast(`Saved data could not be read. A backup was created before recovery. ${state.loadError.message}`);
    return;
  }
  if (!state.jobs || !state.jobs.length) await persist();
}

init();
