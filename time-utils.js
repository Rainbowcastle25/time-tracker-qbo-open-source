(function (root, factory) {
  const timeUtils = factory();
  if (typeof module === 'object' && module.exports) module.exports = timeUtils;
  if (root) root.timeUtils = timeUtils;
})(typeof window !== 'undefined' ? window : null, function () {
  const DAY_MINUTES = 24 * 60;

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  // Accept friendly manual input such as "8 AM", "8:30 pm", or "13:15",
  // then normalize to the app's saved 24-hour HH:MM format.
  function normalizeTimeInput(value) {
    const input = String(value || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!input) return '';

    const match = input.match(/^(\d{1,2})(?::?(\d{2}))?(am|pm)?$/);
    if (!match) return null;

    let hour = Number(match[1]);
    const minute = Number(match[2] || 0);
    const suffix = match[3];
    if (minute > 59) return null;

    if (suffix) {
      if (hour < 1 || hour > 12) return null;
      if (suffix === 'am' && hour === 12) hour = 0;
      if (suffix === 'pm' && hour !== 12) hour += 12;
    } else if (hour > 23) {
      return null;
    }

    return `${pad2(hour)}:${pad2(minute)}`;
  }

  function timeToMinutes(t) {
    const normalized = normalizeTimeInput(t);
    if (!normalized) return null;
    const [h, m] = normalized.split(':').map(Number);
    return h * 60 + m;
  }

  function minutesBetween(start, end) {
    const s = timeToMinutes(start);
    const e = timeToMinutes(end);
    if (s === null || e === null) return 0;
    let diff = e - s;
    if (diff < 0) diff += DAY_MINUTES;
    return diff;
  }

  function minsToHrs(min) {
    return (min / 60).toFixed(2);
  }

  function to12h(t) {
    if (!t) return '-';
    const normalized = normalizeTimeInput(t);
    if (!normalized) return 'Invalid time';
    let [h, m] = normalized.split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${pad2(m)} ${ap}`;
  }

  function hoursToHHMM(hours) {
    const totalMinutes = Math.max(0, Math.round((Number(hours) || 0) * 60));
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${pad2(h)}:${pad2(m)}`;
  }

  function normalizeBreakMinutes(value) {
    return Math.max(0, Number(value) || 0);
  }

  function timedJobs(jobs) {
    return (Array.isArray(jobs) ? jobs : [])
      .map((job, index) => {
        const startMin = timeToMinutes(job && job.start);
        const endMin = timeToMinutes(job && job.end);
        if (startMin === null || endMin === null) return null;
        return {
          job,
          index,
          startMin,
          endMin,
          durationMin: minutesBetween(job.start, job.end),
        };
      })
      .filter(Boolean);
  }

  function timelineSegments(jobs) {
    const segments = timedJobs(jobs).map((entry) => {
      const endMin = entry.endMin < entry.startMin ? entry.endMin + DAY_MINUTES : entry.endMin;
      return { ...entry, timelineStart: entry.startMin, timelineEnd: endMin };
    });

    if (segments.length > 1 && segments.some((segment) => segment.timelineEnd > DAY_MINUTES)) {
      for (const segment of segments) {
        if (segment.timelineStart < segments[0].timelineStart && segment.timelineEnd <= DAY_MINUTES) {
          segment.timelineStart += DAY_MINUTES;
          segment.timelineEnd += DAY_MINUTES;
        }
      }
    }

    return segments.sort((a, b) => a.timelineStart - b.timelineStart || a.timelineEnd - b.timelineEnd);
  }

  function overlapDetails(jobs) {
    const segments = timelineSegments(jobs);
    const overlaps = [];
    for (let index = 1; index < segments.length; index += 1) {
      const previous = segments[index - 1];
      const current = segments[index];
      if (current.timelineStart < previous.timelineEnd) {
        overlaps.push({
          firstIndex: previous.index,
          secondIndex: current.index,
          overlapMin: previous.timelineEnd - current.timelineStart,
        });
      }
    }
    return overlaps;
  }

  function gapMinutesFromSegments(segments, rawWorkedMin) {
    if (!segments.length) return 0;
    const firstStart = Math.min(...segments.map((segment) => segment.timelineStart));
    const lastEnd = Math.max(...segments.map((segment) => segment.timelineEnd));
    return Math.max(0, lastEnd - firstStart - rawWorkedMin);
  }

  function computeDay(jobs, breakMin) {
    const timed = timedJobs(jobs);
    const rawWorkedMin = timed.reduce((sum, entry) => sum + entry.durationMin, 0);
    const segments = timelineSegments(jobs);
    const breakMinutes = normalizeBreakMinutes(breakMin);
    const first = segments[0] || null;
    const last = segments.length ? segments.reduce((a, b) => (a.timelineEnd >= b.timelineEnd ? a : b)) : null;
    const spanMin = segments.length ? last.timelineEnd - first.timelineStart : 0;
    const gapMin = gapMinutesFromSegments(segments, rawWorkedMin);
    const breakInGapsMin = Math.min(breakMinutes, gapMin);
    const deductedBreakMin = breakMinutes - breakInGapsMin;
    const workedMin = Math.max(0, rawWorkedMin - deductedBreakMin);
    const unaccounted = spanMin - workedMin - breakMinutes;

    return {
      timed: timed.map((entry) => entry.job),
      workedMin,
      rawWorkedMin,
      breakMin: breakMinutes,
      deductedBreakMin,
      spanMin,
      startStr: first ? first.job.start : null,
      endStr: last ? last.job.end : null,
      unaccounted,
      overlaps: overlapDetails(jobs),
    };
  }

  // If the entered break is not already represented by gaps between rows,
  // deduct it from exported job time. Longest segments absorb the deduction first.
  function breakDeductions(day) {
    const jobs = (day && Array.isArray(day.jobs)) ? day.jobs : [];
    const timed = timedJobs(jobs);
    const deductions = jobs.map(() => 0);
    if (!timed.length) return deductions;

    const segments = timelineSegments(jobs);
    const rawWorkedMin = timed.reduce((sum, entry) => sum + entry.durationMin, 0);
    const gapMin = gapMinutesFromSegments(segments, rawWorkedMin);
    let remaining = normalizeBreakMinutes(day.breakMinutes) - gapMin;
    if (remaining <= 0) return deductions;

    timed
      .slice()
      .sort((a, b) => b.durationMin - a.durationMin)
      .forEach((entry) => {
        const deducted = Math.min(remaining, entry.durationMin);
        deductions[entry.index] = deducted;
        remaining -= deducted;
      });
    return deductions;
  }

  return {
    normalizeTimeInput,
    timeToMinutes,
    minutesBetween,
    minsToHrs,
    to12h,
    computeDay,
    breakDeductions,
    hoursToHHMM,
    overlapDetails,
  };
});
