import { manualReports } from './manual-reporting.js';

/**
 * CSV upload for staff-entered (manual) figures.
 *
 * Design notes
 * - Uploads reuse the existing manual-entry model exactly: one row becomes
 *   one `entries` record with kind 'manual', status = tab id, category from
 *   `manualReports`, and details limited to that category's fields. The
 *   server re-validates every row on save, so the preview here is a first
 *   pass, not the only check.
 * - No new server endpoint and no migration: the client posts new rows to
 *   POST /entries and updates matching rows with PATCH /entries/:id, which
 *   is what the manual form already does. A row matches an existing record
 *   when centre + category + title agree (title is ignored for the fixed
 *   categories whose uniqueness does not use it), so re-uploading the same
 *   file updates figures instead of creating duplicates.
 * - Leave entries are excluded: they need a leave start and end date, which
 *   a flat figures file cannot express safely. They stay form-only.
 * - A reported zero is a real zero; a blank cell means "no value supplied"
 *   and is omitted, never stored as zero.
 * - Area totals (for example the verified ESGHub Bukit Batok / Nanyang
 *   totals) are filed under one centre in that area, exactly as the manual
 *   form and the live conclusions already do, and MUST say so in the title
 *   — e.g. "Programmes (Bukit Batok area total)". Never file an area total
 *   under a centre name with no such label.
 */

export const MAX_UPLOAD_ROWS = 200;

/** Tabs whose staff-entered figures can be uploaded. */
export const uploadTabs = Object.keys(manualReports);

const fixedTitles = {
  'Centre totals': 'Centre totals',
  'H.ART': 'H.ART',
  'Training coverage': 'Training coverage',
  SPPB: 'Short Physical Performance Battery (SPPB)',
  MMSE: 'Mini-Mental State Examination (MMSE)'
};

/** Groups in a tab that a CSV file may contain. Leave is form-only. */
export function uploadGroups(tab) {
  return (manualReports[tab] ?? []).filter(group => group.category !== 'Leave');
}

/** Header columns for a tab's template, in order. */
export function uploadColumns(tab) {
  const groups = uploadGroups(tab);
  const fields = [...new Set(groups.flatMap(group => group.fields.map(field => field.key)))];
  return ['centre_code', 'category', 'title', ...fields];
}

export function templateCsv(tab) {
  return uploadColumns(tab).join(',') + '\n';
}

/** Verified ESGHub figures, FY2026 to 7 Dec 2026, people counted once for the year. */
const verified = {
  bb: { programmes: 1267, attendance: 65238, unique: 2696, hours: 13584.9 },
  ny: { programmes: 957, attendance: 76069, unique: 1983, hours: 12981 }
};

export function sampleCsv(tab) {
  const { bb, ny } = verified;
  if (tab === 'kpi-performance') {
    return ['centre_code,category,title,actual,target,unit',
      `GLOW_BB,KPI,Programmes (Bukit Batok area total),${bb.programmes},,programmes`,
      `GLOW_BB,KPI,Attendance entries (Bukit Batok area total),${bb.attendance},,entries`,
      `GLOW_BB,KPI,Unique people (Bukit Batok area total),${bb.unique},,people`,
      `GLOW_BB,KPI,Volunteer hours (Bukit Batok area total),${bb.hours},,hours`,
      `GLOW_NY,KPI,Programmes (Nanyang area total),${ny.programmes},,programmes`,
      `GLOW_NY,KPI,Attendance entries (Nanyang area total),${ny.attendance},,entries`,
      `GLOW_NY,KPI,Unique people (Nanyang area total),${ny.unique},,people`,
      `GLOW_NY,KPI,Volunteer hours (Nanyang area total),${ny.hours},,hours`].join('\n') + '\n';
  }
  if (tab === 'participant-profiles') {
    return ['centre_code,category,title,registered,unique,attendance,repeat,new,returning,count',
      `GLOW_BB,Centre totals,Centre totals (Bukit Batok area total),,${bb.unique},${bb.attendance},,,,`,
      `GLOW_NY,Centre totals,Centre totals (Nanyang area total),,${ny.unique},${ny.attendance},,,,`
    ].join('\n') + '\n';
  }
  if (tab === 'fitness') {
    return ['centre_code,category,title,actual,unit',
      `GLOW_BB,Fitness,Attendance entries (Bukit Batok area total),${bb.attendance},entries`,
      `GLOW_BB,Fitness,Unique participants (Bukit Batok area total),${bb.unique},people`,
      `GLOW_NY,Fitness,Attendance entries (Nanyang area total),${ny.attendance},entries`,
      `GLOW_NY,Fitness,Unique participants (Nanyang area total),${ny.unique},people`
    ].join('\n') + '\n';
  }
  return '';
}

/** Minimal RFC 4180-style parser: quoted fields, embedded commas/quotes, CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let i = 0;
  const clean = text.replace(/^\uFEFF/, '');
  while (i < clean.length) {
    const char = clean[i];
    if (quoted) {
      if (char === '"') {
        if (clean[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i += 1; continue;
      }
      field += char; i += 1; continue;
    }
    if (char === '"') { quoted = true; i += 1; continue; }
    if (char === ',') { row.push(field); field = ''; i += 1; continue; }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some(cell => cell.trim() !== '')) rows.push(row);
      row = []; i += 1; continue;
    }
    field += char; i += 1;
  }
  if (quoted) throw new Error('The CSV file has an unclosed quote.');
  row.push(field);
  if (row.some(cell => cell.trim() !== '')) rows.push(row);
  return rows;
}

export function normaliseCentre(value) {
  return String(value ?? '').trim().toUpperCase().replace(/[\s_-]+/g, '');
}

/** Match a centre_code cell against a centre code or name, ignoring spaces, underscores and case. */
export function resolveCentre(value, centres) {
  const wanted = normaliseCentre(value);
  if (!wanted) return undefined;
  return centres.find(centre => normaliseCentre(centre.code) === wanted || normaliseCentre(centre.name) === wanted);
}

const countPattern = /^\d{1,9}$/;
const decimalPattern = /^-?\d{1,9}(\.\d{1,4})?$/;

/**
 * Validate parsed CSV rows for a tab.
 * @param {string} tab
 * @param {string[][]} grid rows from parseCsv, first row is the header
 * @param {{id:string;code:string;name:string}[]} centres
 * @param {{id:string;centreId:string;category:string;title:string}[]} existing manual rows for the period
 * @returns {{rows:object[]; errors:{row:number;message:string}[]}} rows carry _action 'create'|'update', _existingId and _errors
 */
export function validateUpload(tab, grid, centres, existing = []) {
  const errors = [];
  const groups = uploadGroups(tab);
  if (!groups.length) return { rows: [], errors: [{ row: 0, message: 'This tab has no figures that can be uploaded.' }] };
  if (!grid.length) return { rows: [], errors: [{ row: 0, message: 'The file is empty.' }] };
  const header = grid[0].map(cell => cell.trim());
  const allowed = uploadColumns(tab);
  const unknown = header.filter(cell => cell && !allowed.includes(cell));
  if (unknown.length) errors.push({ row: 1, message: `Unknown column${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}. Use the template columns.` });
  if (!header.includes('centre_code')) errors.push({ row: 1, message: 'The centre_code column is required.' });
  if (errors.length) return { rows: [], errors };

  const dataRows = grid.slice(1);
  if (!dataRows.length) return { rows: [], errors: [{ row: 0, message: 'The file has a header but no data rows.' }] };
  if (dataRows.length > MAX_UPLOAD_ROWS) {
    return { rows: [], errors: [{ row: 0, message: `Upload at most ${MAX_UPLOAD_ROWS} rows at a time.` }] };
  }

  const seen = new Set();
  const rows = dataRows.map((cells, index) => {
    const rowNumber = index + 2;
    const record = Object.fromEntries(header.map((key, i) => [key, (cells[i] ?? '').trim()]));
    const rowErrors = [];
    const group = record.category
      ? groups.find(item => item.category === record.category)
      : (groups.length === 1 ? groups[0] : undefined);
    if (record.category && !group) rowErrors.push(`Unknown category "${record.category}" for this tab.`);
    if (!record.category && groups.length > 1) rowErrors.push('Enter a category.');
    const centre = resolveCentre(record.centre_code, centres);
    if (!centre) rowErrors.push(`Unknown centre "${record.centre_code || ''}". Use a centre code from the workspace.`);
    const fixedTitle = group ? fixedTitles[group.category] : undefined;
    // A supplied title is kept (so an area total can be labelled as one);
    // a blank title falls back to the category's fixed title.
    const title = record.title || fixedTitle;
    if (!title) rowErrors.push('Enter a measure name in the title column.');
    const details = {};
    if (group) {
      for (const field of group.fields) {
        const raw = record[field.key] ?? '';
        if (!raw) {
          if (field.required) rowErrors.push(`${field.label} is required.`);
          continue;
        }
        if (field.type === 'count' && !countPattern.test(raw)) rowErrors.push(`${field.label} must be a whole number of zero or more.`);
        else if (field.type === 'decimal' && !decimalPattern.test(raw)) rowErrors.push(`${field.label} must be a number with up to four decimal places.`);
        else if (raw.length > 160) rowErrors.push(`${field.label} is too long (at most 160 characters).`);
        else details[field.key] = raw;
      }
      if (group.category === 'KPI' && !details.actual && !details.target) rowErrors.push('Enter an actual value or a target.');
      if (group.category === 'Training coverage' && details.trained !== undefined && details.headcount !== undefined
        && Number(details.trained) > Number(details.headcount)) rowErrors.push('Staff trained cannot exceed the eligible headcount.');
      if ((group.category === 'SPPB' || group.category === 'MMSE') && details.unit !== undefined && details.unit !== 'points') {
        rowErrors.push('Use points for this assessment.');
      }
      if ((group.category === 'SPPB' || group.category === 'MMSE') && details.average !== undefined) {
        const max = group.category === 'SPPB' ? 12 : 30;
        if (Number(details.average) < 0 || Number(details.average) > max) rowErrors.push(`Enter a score from 0 to ${max}.`);
      }
      if (details.amber || details.green || details.direction) {
        const { amber, green, direction, protocol } = details;
        if (!amber || !green || !protocol || !['Higher is better', 'Lower is better'].includes(direction)) {
          rowErrors.push('Enter both thresholds, a direction and an approved protocol.');
        } else if (direction === 'Higher is better' ? Number(amber) >= Number(green) : Number(amber) <= Number(green)) {
          rowErrors.push('Green must be further in the selected direction than amber.');
        }
      }
    }
    if (group && !Object.keys(details).length) rowErrors.push('Enter at least one value.');
    const key = centre && group ? [centre.id, group.category, fixedTitle ? '' : title.toLowerCase()].join('|') : '';
    if (key) {
      if (seen.has(key)) rowErrors.push('This row duplicates an earlier row in the file. Edit the existing row instead.');
      seen.add(key);
    }
    const match = centre && group && key
      ? existing.find(item => item.centreId === centre.id && item.category === group.category
        && (fixedTitle ? true : item.title.toLowerCase() === title.toLowerCase()))
      : undefined;
    return {
      rowNumber, centreId: centre?.id, centreName: centre?.name, category: group?.category ?? record.category,
      title, details, _action: match ? 'update' : 'create', _existingId: match?.id, _errors: rowErrors
    };
  });
  for (const row of rows) for (const message of row._errors) errors.push({ row: row.rowNumber, message });
  return { rows, errors };
}

/**
 * Build the POST/PATCH body for one validated row.
 * @param {string} tab
 * @param {{category:string;title:string;centreId?:string;details:Record<string,string>}} row
 * @param {string} periodId
 * @param {string} date
 * @param {string|null} [dueDate]
 */
export function uploadEntryBody(tab, row, periodId, date, dueDate = null) {
  return {
    kind: 'manual', tab, category: row.category, title: row.title,
    centreId: row.centreId, periodId, date, dueDate, details: row.details
  };
}
