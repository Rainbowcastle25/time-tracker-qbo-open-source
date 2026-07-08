const {
  breakDeductions,
  hoursToHHMM,
  minutesBetween,
} = require('./time-utils');

function csvField(value) {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function csvRow(values) {
  return values.map(csvField).join(',');
}

function formatDateUS(isoDate) {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  return `${m}/${d}/${y}`;
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = String(text || '').replace(/^\uFEFF/, '');

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (field || row.length) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

function parseDateUS(value) {
  const match = String(value || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const [, month, day, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const parsed = new Date(`${iso}T00:00:00`);
  const isExactDate = parsed.getFullYear() === Number(year) &&
    parsed.getMonth() + 1 === Number(month) &&
    parsed.getDate() === Number(day);
  return Number.isNaN(parsed.getTime()) || !isExactDate
    ? null
    : iso;
}

function parseDurationMinutes(value) {
  const match = String(value || '').trim().match(/^(\d+):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function timeToMinutes(value) {
  const match = String(value || '').match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 8 * 60;
}

function minutesToTime(minutes) {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

function parseEntriesCsv(text, options = {}) {
  const rows = parseCsvRows(text);
  const header = rows[0] || [];
  const columns = new Map(header.map((name, index) => [String(name).trim().toLowerCase(), index]));
  for (const required of ['date', 'customer', 'duration']) {
    if (!columns.has(required)) throw new Error(`CSV is missing the ${required} column.`);
  }

  const byDate = new Map();
  for (const row of rows.slice(1)) {
    const dateValue = row[columns.get('date')];
    if (!String(dateValue || '').trim()) break;
    const date = parseDateUS(dateValue);
    const customer = String(row[columns.get('customer')] || '').trim();
    const durationMinutes = parseDurationMinutes(row[columns.get('duration')]);
    if (!date || !customer || durationMinutes == null || durationMinutes <= 0) continue;
    if (!byDate.has(date)) byDate.set(date, []);
    const start = columns.has('start time') ? String(row[columns.get('start time')] || '').trim() : '';
    const end = columns.has('end time') ? String(row[columns.get('end time')] || '').trim() : '';
    const breakMinutes = columns.has('break minutes')
      ? Math.max(0, Number(row[columns.get('break minutes')]) || 0)
      : 0;
    byDate.get(date).push({
      customer,
      durationMinutes,
      notes: columns.has('description') ? String(row[columns.get('description')] || '') : '',
      start: /^([01]\d|2[0-3]):[0-5]\d$/.test(start) ? start : '',
      end: /^([01]\d|2[0-3]):[0-5]\d$/.test(end) ? end : '',
      breakMinutes,
    });
  }

  if (!byDate.size) throw new Error('No importable time-entry rows were found.');
  const startMinutes = timeToMinutes(options.defaultStartTime);
  return [...byDate.entries()].map(([date, importedJobs]) => {
    let cursor = startMinutes;
    const hasOriginalTimes = importedJobs.every((job) => job.start && job.end);
    return {
      date,
      breakMinutes: hasOriginalTimes ? importedJobs[0].breakMinutes : 0,
      jobs: importedJobs.map(({ customer, durationMinutes, notes, start, end }) => {
        const job = {
          customer,
          start: hasOriginalTimes ? start : minutesToTime(cursor),
          end: hasOriginalTimes ? end : minutesToTime(cursor + durationMinutes),
          notes,
        };
        cursor += durationMinutes;
        return job;
      }),
    };
  });
}

function buildCsv(days) {
  const rows = [
    csvRow(['Date', 'Customer', 'Service', 'Duration', 'Hours', 'Description', 'Billable', 'Start Time', 'End Time', 'Break Minutes']),
  ];
  const jobMinutes = new Map();
  let totalMinutes = 0;

  for (const day of Array.isArray(days) ? days : []) {
    const deductions = breakDeductions(day);
    for (const [index, job] of (day.jobs || []).entries()) {
      if (!job.start || !job.end) continue;
      const minutes = Math.max(0, minutesBetween(job.start, job.end) - deductions[index]);
      const hours = minutes / 60;
      const jobName = job.customer || '(No job name)';

      rows.push(csvRow([
        formatDateUS(day.date),
        job.customer || '',
        '',
        hoursToHHMM(hours),
        hours.toFixed(2),
        job.notes || '',
        'Y',
        job.start,
        job.end,
        day.breakMinutes || 0,
      ]));

      jobMinutes.set(jobName, (jobMinutes.get(jobName) || 0) + minutes);
      totalMinutes += minutes;
    }
  }

  rows.push('');
  rows.push(csvRow(['Job Summary']));
  rows.push(csvRow(['Job', 'Duration', 'Hours']));
  for (const [jobName, minutes] of jobMinutes) {
    rows.push(csvRow([jobName, hoursToHHMM(minutes / 60), (minutes / 60).toFixed(2)]));
  }
  rows.push(csvRow(['Total Hours', hoursToHHMM(totalMinutes / 60), (totalMinutes / 60).toFixed(2)]));

  return rows.join('\r\n');
}

module.exports = {
  buildCsv,
  csvField,
  formatDateUS,
  parseEntriesCsv,
};
