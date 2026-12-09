import { areas } from '../shared/reporting.js';
import type { Centre, Entry } from './api';

/**
 * Area totals (for example the verified ESGHub Bukit Batok / Nanyang totals) are filed
 * under one centre in that area and MUST say so in the title, e.g.
 * "Programmes (Bukit Batok area total)". The two areas' rows for one measure are the
 * same measure, so the suffix is stripped when grouping rows into a card: both areas
 * collapse into one combined-total card instead of one per-centre card each.
 */
const areaTotalSuffix = new RegExp(`^(.*?)\\s*\\((${areas.join('|')}) area total\\)\\s*$`);

export function normalizeMeasureTitle(title: string): string {
  return title.match(areaTotalSuffix)?.[1].trim() ?? title;
}

/** Sum a numeric details field across rows, grouped by the centre's area. */
function sumsByArea(rows: Entry[], centres: Centre[], key: string) {
  const totals = { 'Bukit Batok': 0, Nanyang: 0, Other: 0, all: 0 };
  let seen = false;
  for (const row of rows) {
    const raw = row.details[key];
    if (raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    seen = true;
    const area = centres.find(centre => centre.id === row.centreId)?.area ?? 'Other';
    totals[area as keyof typeof totals] += value;
    totals.all += value;
  }
  return seen ? totals : null;
}

export type ManualCard = {
  key: string;
  label: string;
  unit: string;
  total: number;
  bb: number;
  ny: number;
  attainment?: { actual: number; target: number };
};

/** Units for Participant Profiles centre totals: attendance is counted in entries, every other count is people. */
const participantUnits: Record<string, string> = { attendance: 'entries' };

/** Proper number cards for staff-entered figures: big combined value, unit, and a Bukit Batok vs Nanyang split. */
export function buildManualCards(tab: string, rows: Entry[], centres: Centre[]): ManualCard[] {
  if (!rows.length) return [];
  const cards: ManualCard[] = [];
  if (tab === 'kpi-performance' || tab === 'fitness') {
    const titles = [...new Set(rows.map(row => normalizeMeasureTitle(row.title)))];
    for (const title of titles) {
      const group = rows.filter(row => normalizeMeasureTitle(row.title) === title);
      const actual = sumsByArea(group, centres, 'actual');
      if (!actual) continue;
      const target = sumsByArea(group, centres, 'target');
      const unit = String(group.find(row => row.details.unit)?.details.unit ?? '');
      cards.push({
        key: title, label: title, unit, total: actual.all, bb: actual['Bukit Batok'], ny: actual.Nanyang,
        attainment: target && target.all > 0 ? { actual: actual.all, target: target.all } : undefined
      });
    }
  } else if (tab === 'participant-profiles') {
    const totals = rows.filter(row => row.category === 'Centre totals');
    const labels: Record<string, string> = {
      registered: 'Registered members', unique: 'Unique active participants', attendance: 'Attendance entries',
      repeat: 'Repeat participants', new: 'New participants', returning: 'Returning participants'
    };
    for (const [key, label] of Object.entries(labels)) {
      const sums = sumsByArea(totals, centres, key);
      if (!sums) continue;
      cards.push({ key, label, unit: participantUnits[key] ?? 'people', total: sums.all, bb: sums['Bukit Batok'], ny: sums.Nanyang });
    }
    // Age and gender breakdowns are shown as their own cards below the totals.
    for (const row of rows.filter(row => row.category === 'Age group' || row.category === 'Gender')) {
      const value = Number(row.details.count);
      if (!Number.isFinite(value)) continue;
      const area = centres.find(centre => centre.id === row.centreId)?.area;
      cards.push({
        key: row.id, label: `${row.category}: ${row.title}`, unit: 'people', total: value,
        bb: area === 'Bukit Batok' ? value : 0, ny: area === 'Nanyang' ? value : 0
      });
    }
  }
  return cards;
}
