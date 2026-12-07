import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_PATH = resolve(ROOT, 'data/activity.json');
const LOGIN = '0xBreadguy';
const DAY_MS = 864e5;
const WEEKS_BACK = 26;
const MAX_DROP = 0.1;
const RAMP = ' .:-=+YCIFSA#@';

const QUERY = `query($login:String!,$from:DateTime!,$to:DateTime!){
  user(login:$login){
    contributionsCollection(from:$from,to:$to){
      contributionCalendar{
        weeks{contributionDays{date contributionCount}}
      }
    }
  }
}`;

const THEMES = {
  dark: {
    paper: '#141c17',
    line: '#2e3c33',
    hairline: '#26332b',
    ink: '#ecebe1',
    muted: '#b3baad',
    ascii: '#7a8177',
    eyebrow: '#96a091',
    accent: '#d4a359',
  },
  light: {
    paper: '#f7f6f1',
    line: '#d8dbd0',
    hairline: '#e2e4da',
    ink: '#26372c',
    muted: '#555f52',
    ascii: '#8f958b',
    eyebrow: '#687364',
    accent: '#a8762d',
  },
};

const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
const weekdayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
const monthYearFmt = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (date) => Date.parse(`${date}T00:00:00Z`);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmtNum = (n) => Number(n).toLocaleString('en-US');

export function activityWindow(now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { from: today - (now.getUTCDay() + WEEKS_BACK * 7) * DAY_MS, today };
}

// Logarithmic ramp matching bread.build/site/explore/github-activity.mjs
export function dayGlyph(count, max, ramp = RAMP) {
  if (!count) return { glyph: '·', level: 0 };
  const scale = max > 1 ? Math.log(count) / Math.log(max) : 1;
  const top = ramp.length - 1;
  return {
    glyph: ramp[Math.min(top, 2 + Math.round(scale * (top - 2)))],
    level: 1 + Math.min(4, Math.floor(scale * 5)),
  };
}

export function activityWeeks(snapshot) {
  const start = dayMs(snapshot.firstDay);
  const weeks = [];
  snapshot.days.forEach((count, index) => {
    if (index % 7 === 0) weeks.push([]);
    weeks.at(-1).push({ date: new Date(start + index * DAY_MS), count });
  });
  return weeks;
}

export function snapshotFromCalendar(calendar, now = new Date()) {
  const { from, today } = activityWindow(now);
  const days = calendar.weeks
    .flatMap((w) => w.contributionDays)
    .filter((d) => dayMs(d.date) <= today);

  days.forEach((day, index) => {
    const expected = iso(from + index * DAY_MS);
    if (day.date !== expected) {
      throw new Error(`Unexpected calendar day ${day.date}, wanted ${expected}`);
    }
    if (!Number.isSafeInteger(day.contributionCount) || day.contributionCount < 0) {
      throw new Error(`Invalid count on ${day.date}`);
    }
  });
  if (!days.length || dayMs(days.at(-1).date) < today - DAY_MS) {
    throw new Error(`Calendar ends early at ${days.at(-1)?.date}`);
  }
  const counts = days.map((d) => d.contributionCount);
  return {
    login: LOGIN,
    observedAt: days.at(-1).date,
    firstDay: days[0].date,
    total: counts.reduce((sum, c) => sum + c, 0),
    days: counts,
  };
}

// Guards against tokens that cannot read private contribution counts wiping history
export function assertNoLostActivity(existing, next) {
  const offset = Math.round((dayMs(next.firstDay) - dayMs(existing.firstDay)) / DAY_MS);
  let before = 0;
  let after = 0;
  next.days.forEach((count, index) => {
    const prev = existing.days[index + offset];
    if (prev === undefined) return;
    before += prev;
    after += count;
  });
  if (before > 0 && after < before * (1 - MAX_DROP)) {
    throw new Error(`Shared days fell from ${before} to ${after} contributions — keeping existing snapshot`);
  }
}

export function renderActivitySvg(snapshot, mode) {
  const t = THEMES[mode];
  const weeks = activityWeeks(snapshot);
  const all = weeks.flat();
  const max = Math.max(1, ...snapshot.days);
  const busiest = all.reduce((best, day) => (day.count > best.count ? day : best), all[0]);
  const busiestDate = `${weekdayFmt.format(busiest.date)}, ${busiest.date.getUTCDate()} ${shortMonth.format(busiest.date)} ${busiest.date.getUTCFullYear()}`;
  const rangeLabel = `${monthYearFmt.format(all[0].date)} – ${monthYearFmt.format(all.at(-1).date)}`;

  const gridLeft = 74;
  const gridRight = 842;
  const stepX = weeks.length > 1 ? (gridRight - gridLeft) / (weeks.length - 1) : 0;
  const gridTop = 104;
  const stepY = 12.2;

  const monthLabels = [];
  let prevMonth = null;
  weeks.forEach((week, col) => {
    const m = week[0].date.getUTCMonth();
    if (m !== prevMonth) {
      const x = (gridLeft + col * stepX).toFixed(1);
      // Avoid cramming the very last column label onto the right edge
      const anchor = col === weeks.length - 1 ? 'end' : 'middle';
      monthLabels.push(`    <text class="month" x="${x}" y="86" text-anchor="${anchor}">${esc(shortMonth.format(week[0].date))}</text>`);
      prevMonth = m;
    }
  });

  const dayRows = [
    { row: 1, label: 'Mon' },
    { row: 3, label: 'Wed' },
    { row: 5, label: 'Fri' },
  ]
    .map(
      ({ row, label }) =>
        `    <text class="weekday" x="34" y="${(gridTop + row * stepY).toFixed(1)}">${label}</text>`
    )
    .join('\n');

  const cells = [];
  weeks.forEach((week, col) => {
    const x = (gridLeft + col * stepX).toFixed(1);
    week.forEach((day, row) => {
      const y = (gridTop + row * stepY).toFixed(1);
      const { glyph, level } = dayGlyph(day.count, max);
      cells.push(`    <text class="cell l${level}" x="${x}" y="${y}">${esc(glyph)}</text>`);
    });
  });

  // Legend ramp steps (show representative ramp glyphs from faintest to peak)
  const legendChars = ['·', ':', '-', '=', '+', 'Y', 'C', 'I', 'F', 'S', 'A', '#', '@'];
  const legendSpans = legendChars
    .map((ch, i) => {
      const lvl = i === 0 ? 0 : Math.min(5, 1 + Math.floor(((i - 1) / (legendChars.length - 1)) * 5));
      return `<tspan class="l${lvl}">${esc(ch)}</tspan>`;
    })
    .join(' ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="218" viewBox="0 0 880 218" role="img" aria-label="${fmtNum(snapshot.total)} GitHub contributions from ${rangeLabel}">
  <title>GitHub Activity — ${fmtNum(snapshot.total)} contributions (${rangeLabel})</title>
  <style>
    .eyebrow {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
      font-size: 10.5px;
      font-weight: 500;
      letter-spacing: 1.5px;
      fill: ${t.eyebrow};
    }
    .total {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      font-size: 15.5px;
      font-weight: 600;
      fill: ${t.ink};
    }
    .readout {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      font-size: 12px;
      font-weight: 400;
      fill: ${t.muted};
    }
    .month {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      font-size: 10.5px;
      fill: ${t.muted};
    }
    .weekday {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
      font-size: 9.5px;
      fill: ${t.ascii};
      dominant-baseline: middle;
    }
    .cell {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
      font-size: 11px;
      font-weight: 500;
      text-anchor: middle;
      dominant-baseline: middle;
    }
    .footer {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
      font-size: 10px;
      fill: ${t.ascii};
    }
    .legend {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'DejaVu Sans Mono', monospace;
      font-size: 10.5px;
      fill: ${t.ascii};
    }
    .l0 { fill: ${t.muted}; opacity: 0.36; }
    .l1 { fill: ${t.ink}; opacity: 0.48; }
    .l2 { fill: ${t.ink}; opacity: 0.62; }
    .l3 { fill: ${t.ink}; opacity: 0.76; }
    .l4 { fill: ${t.ink}; opacity: 0.90; }
    .l5 { fill: ${t.accent}; opacity: 1.00; font-weight: 700; }
  </style>

  <!-- Card frame -->
  <rect x="0.5" y="0.5" width="879" height="217" rx="14" fill="${t.paper}" stroke="${t.line}" stroke-width="1"/>

  <!-- Header -->
  <text class="eyebrow" x="34" y="32">LAST SIX MONTHS</text>
  <text class="total" x="34" y="53">${fmtNum(snapshot.total)} contributions</text>
  <text class="readout" x="846" y="52" text-anchor="end">Busiest day: ${esc(busiestDate)} · ${fmtNum(busiest.count)} contributions</text>
  <line x1="34" y1="66" x2="846" y2="66" stroke="${t.hairline}" stroke-width="1"/>

  <!-- Month headers -->
${monthLabels.join('\n')}

  <!-- Weekday ticks -->
${dayRows}

  <!-- 27-week ASCII contribution matrix -->
${cells.join('\n')}

  <!-- Footer & ramp legend -->
  <text class="footer" x="34" y="200">${esc(rangeLabel)}</text>
  <text class="legend" x="846" y="200" text-anchor="end">Less  ${legendSpans}  More</text>
</svg>
`;
}

async function fetchCalendar(token, now) {
  const { from } = activityWindow(now);
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': '0xBreadguy-profile',
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { login: LOGIN, from: new Date(from).toISOString(), to: now.toISOString() },
    }),
  });
  if (!res.ok) throw new Error(`GitHub API returned ${res.status}`);
  const payload = await res.json();
  if (payload.errors?.length) throw new Error(payload.errors[0].message);
  return payload.data.user.contributionsCollection.contributionCalendar;
}

function writeSvgs(snapshot) {
  mkdirSync(resolve(ROOT, 'assets'), { recursive: true });
  for (const mode of ['dark', 'light']) {
    const out = resolve(ROOT, `assets/activity-${mode}.svg`);
    writeFileSync(out, renderActivitySvg(snapshot, mode), 'utf8');
    console.log(`Wrote ${out}`);
  }
}

async function main() {
  const renderOnly = process.argv.includes('--render-only');
  let snapshot = existsSync(DATA_PATH) ? JSON.parse(readFileSync(DATA_PATH, 'utf8')) : null;

  if (!renderOnly) {
    const token = process.env.GH_ACTIVITY_TOKEN || process.env.GITHUB_TOKEN;
    if (!token) throw new Error('Set GH_ACTIVITY_TOKEN or GITHUB_TOKEN (or pass --render-only)');
    const now = new Date();
    const next = snapshotFromCalendar(await fetchCalendar(token, now), now);
    if (snapshot) assertNoLostActivity(snapshot, next);
    writeFileSync(`${DATA_PATH}.tmp`, JSON.stringify(next, null, 2) + '\n', 'utf8');
    renameSync(`${DATA_PATH}.tmp`, DATA_PATH);
    snapshot = next;
    console.log(`Refreshed ${snapshot.total} contributions (${snapshot.firstDay} to ${snapshot.observedAt})`);
  }

  if (!snapshot) throw new Error('data/activity.json not found');
  writeSvgs(snapshot);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
