#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const quickbooksJobs = require('./quickbooks-jobs');
const {
  normalizeState,
  saveJsonAtomic,
} = require('./state-utils');

const dataFile =
  process.env.TIME_TRACKER_DATA_FILE ||
  path.join(process.env.APPDATA || path.join(process.env.USERPROFILE || '.', 'AppData', 'Roaming'), 'time-tracker-qbo', 'entries.json');

function loadState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    return normalizeState(parsed);
  } catch (err) {
    if (err.code === 'ENOENT') return normalizeState(null);
    throw new Error(`Could not read time entries: ${err.message}`);
  }
}

function saveState(state) {
  saveJsonAtomic(dataFile, normalizeState(state));
}

function activeDays(state) {
  return state.days.filter((day) => day.userId === state.activeUserId);
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00`));
}

function isTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validateJob(job) {
  if (!job || typeof job !== 'object') throw new Error('Each job must be an object.');
  if (!String(job.customer || '').trim()) throw new Error('Each job needs a customer.');
  if (!isTime(job.start)) throw new Error(`Job "${job.customer}" needs a start time in HH:MM 24-hour format.`);
  if (!isTime(job.end)) throw new Error(`Job "${job.customer}" needs an end time in HH:MM 24-hour format.`);
  return {
    customer: String(job.customer).trim(),
    start: job.start,
    end: job.end,
    notes: String(job.notes || '').trim(),
  };
}

function validateDate(date) {
  if (!isIsoDate(date)) throw new Error('date must use YYYY-MM-DD format.');
  return date;
}

function validateBreakMinutes(value) {
  const breakMinutes = value == null ? 0 : Number(value);
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0) {
    throw new Error('break_minutes must be a non-negative whole number.');
  }
  return breakMinutes;
}

function listTimeEntries(args) {
  const state = loadState();
  const user = state.users.find((candidate) => candidate.id === state.activeUserId);
  const days = activeDays(state)
    .filter((day) => !args.start_date || day.date >= validateDate(args.start_date))
    .filter((day) => !args.end_date || day.date <= validateDate(args.end_date))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { data_file: dataFile, user, days };
}

function listQuickbooksJobs() {
  return {
    message: 'Use the exact name value when adding time. Manual names are also allowed for new work.',
    jobs: quickbooksJobs,
  };
}

function addTimeEntry(args) {
  const state = loadState();
  const days = activeDays(state);
  const date = validateDate(args.date);
  const job = validateJob(args);
  const matchingDays = days.filter((day) => day.date === date);

  let day;
  if (args.day_id) {
    day = days.find((candidate) => candidate.id === args.day_id);
    if (!day) throw new Error(`No saved day found with id "${args.day_id}".`);
    if (day.date !== date) throw new Error(`Day "${args.day_id}" is saved under ${day.date}, not ${date}.`);
  } else if (matchingDays.length === 1) {
    day = matchingDays[0];
  } else if (matchingDays.length > 1) {
    throw new Error(`More than one saved day exists for ${date}. Call list_time_entries and pass day_id.`);
  } else {
    day = { id: makeId(), userId: state.activeUserId, date, breakMinutes: 0, jobs: [] };
    state.days.push(day);
  }

  if (args.break_minutes != null) day.breakMinutes = validateBreakMinutes(args.break_minutes);
  day.jobs = Array.isArray(day.jobs) ? day.jobs : [];
  day.jobs.push(job);
  saveState(state);
  return { message: `Added time for ${job.customer} on ${date}.`, day };
}

function replaceDay(args) {
  const state = loadState();
  const days = activeDays(state);
  const day = days.find((candidate) => candidate.id === args.day_id);
  if (!day) throw new Error(`No saved day found with id "${args.day_id}".`);
  day.date = validateDate(args.date);
  day.breakMinutes = validateBreakMinutes(args.break_minutes);
  if (!Array.isArray(args.jobs) || !args.jobs.length) throw new Error('jobs must contain at least one job.');
  day.jobs = args.jobs.map(validateJob);
  saveState(state);
  return { message: `Updated saved day "${day.id}".`, day };
}

function setDayBreak(args) {
  const state = loadState();
  const days = activeDays(state);
  const date = validateDate(args.date);
  const matchingDays = days.filter((day) => day.date === date);
  let day;

  if (args.day_id) {
    day = days.find((candidate) => candidate.id === args.day_id);
    if (!day) throw new Error(`No saved day found with id "${args.day_id}".`);
    if (day.date !== date) throw new Error(`Day "${args.day_id}" is saved under ${day.date}, not ${date}.`);
  } else if (matchingDays.length === 1) {
    day = matchingDays[0];
  } else if (matchingDays.length > 1) {
    throw new Error(`More than one saved day exists for ${date}. Call list_time_entries and pass day_id.`);
  } else {
    throw new Error(`No saved day exists for ${date}. Add a time entry first.`);
  }

  day.breakMinutes = validateBreakMinutes(args.break_minutes);
  saveState(state);
  return { message: `Set break time to ${day.breakMinutes} minutes for ${date}.`, day };
}

function deleteDay(args) {
  const state = loadState();
  const days = activeDays(state);
  const day = days.find((candidate) => candidate.id === args.day_id);
  if (!day) throw new Error(`No saved day found with id "${args.day_id}".`);
  state.days = state.days.filter((candidate) => candidate.id !== args.day_id);
  saveState(state);
  return { message: `Deleted saved day "${day.id}" for ${day.date}.`, deleted_day: day };
}

const tools = [
  {
    name: 'list_quickbooks_jobs',
    description: 'List the known QuickBooks customers and projects. Use an exact name from this list when it matches the requested work.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_time_entries',
    description: 'List saved time-tracker days and their job entries. Use this to review entries or find a day_id before editing.',
    inputSchema: {
      type: 'object',
      properties: {
        start_date: { type: 'string', description: 'Optional first date to include, formatted YYYY-MM-DD.' },
        end_date: { type: 'string', description: 'Optional last date to include, formatted YYYY-MM-DD.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'set_day_break',
    description: 'Set the total break or lunch minutes for an existing saved day.',
    inputSchema: {
      type: 'object',
      required: ['date', 'break_minutes'],
      properties: {
        date: { type: 'string', description: 'Work date formatted YYYY-MM-DD.' },
        break_minutes: { type: 'integer', minimum: 0, description: 'Total break minutes for the entire day.' },
        day_id: { type: 'string', description: 'Only needed if more than one saved day exists for the date.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'add_time_entry',
    description: 'Add one customer/job time entry. Creates a saved day or appends to the existing saved day for that date.',
    inputSchema: {
      type: 'object',
      required: ['date', 'customer', 'start', 'end'],
      properties: {
        date: { type: 'string', description: 'Work date formatted YYYY-MM-DD.' },
        customer: { type: 'string', description: 'Customer or job name.' },
        start: { type: 'string', description: 'Start time formatted HH:MM using the 24-hour clock.' },
        end: { type: 'string', description: 'End time formatted HH:MM using the 24-hour clock.' },
        notes: { type: 'string', description: 'Optional description of the work performed.' },
        break_minutes: { type: 'integer', minimum: 0, description: 'Optional total break minutes for the entire day.' },
        day_id: { type: 'string', description: 'Only needed if more than one saved day already exists for the date.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'replace_day',
    description: 'Replace an existing saved day after reviewing it. Use list_time_entries first to obtain the day_id.',
    inputSchema: {
      type: 'object',
      required: ['day_id', 'date', 'break_minutes', 'jobs'],
      properties: {
        day_id: { type: 'string' },
        date: { type: 'string', description: 'Work date formatted YYYY-MM-DD.' },
        break_minutes: { type: 'integer', minimum: 0 },
        jobs: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            required: ['customer', 'start', 'end'],
            properties: {
              customer: { type: 'string' },
              start: { type: 'string', description: 'HH:MM using the 24-hour clock.' },
              end: { type: 'string', description: 'HH:MM using the 24-hour clock.' },
              notes: { type: 'string' },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'delete_day',
    description: 'Delete one saved day and all of its jobs. Ask the user for confirmation immediately before using this tool.',
    inputSchema: {
      type: 'object',
      required: ['day_id'],
      properties: { day_id: { type: 'string' } },
      additionalProperties: false,
    },
  },
];

function result(id, value) {
  write({ jsonrpc: '2.0', id, result: value });
}

function error(id, code, message) {
  write({ jsonrpc: '2.0', id, error: { code, message } });
}

function write(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function callTool(name, args) {
  if (name === 'list_quickbooks_jobs') return listQuickbooksJobs();
  if (name === 'list_time_entries') return listTimeEntries(args);
  if (name === 'add_time_entry') return addTimeEntry(args);
  if (name === 'set_day_break') return setDayBreak(args);
  if (name === 'replace_day') return replaceDay(args);
  if (name === 'delete_day') return deleteDay(args);
  throw new Error(`Unknown tool "${name}".`);
}

function handle(message) {
  if (message.method === 'initialize') {
    result(message.id, {
      protocolVersion: message.params?.protocolVersion || '2025-03-26',
      capabilities: { tools: {} },
      serverInfo: { name: 'time-tracker-qbo', version: '1.0.0' },
    });
    return;
  }
  if (message.method === 'ping') {
    result(message.id, {});
    return;
  }
  if (message.method === 'tools/list') {
    result(message.id, { tools });
    return;
  }
  if (message.method === 'tools/call') {
    try {
      const output = callTool(message.params?.name, message.params?.arguments || {});
      result(message.id, { content: [{ type: 'text', text: JSON.stringify(output, null, 2) }] });
    } catch (err) {
      result(message.id, { isError: true, content: [{ type: 'text', text: err.message }] });
    }
    return;
  }
  if (message.id != null) error(message.id, -32601, `Method not found: ${message.method}`);
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let newline;
  while ((newline = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    if (!line) continue;
    try {
      handle(JSON.parse(line));
    } catch (err) {
      error(null, -32700, `Parse error: ${err.message}`);
    }
  }
});
