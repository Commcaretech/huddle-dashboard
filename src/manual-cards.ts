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
  }
  return cards;
}

export type DemographicBand = { label: string; total: number; bb: number; ny: number; share: number };
export type DemographicBreakdown = { category: string; title: string; total: number; bands: DemographicBand[] };

const demographicCategories: Record<string, string> = {
  'Age group': 'Age', Gender: 'Gender', Ethnicity: 'Ethnicity', Language: 'Language',
  CFS: 'CFS frailty', 'Marital status': 'Marital status'
};

/** Fixed band order where count order would scramble meaning (frailty scale, marital status). */
const demographicBandOrder: Record<string, string[]> = {
  CFS: ['1-3', '4', '5', '6', '7-8', 'Not recorded'],
  'Marital status': ['Married', 'Widowed', 'Single', 'Divorced', 'Partner/significant other', 'Separated', 'Not recorded']
};

/** Grouped demographic breakdowns: one bar set per category, counts summed across centres. */
export function buildDemographicBreakdowns(rows: Entry[], centres: Centre[]): DemographicBreakdown[] {
  const breakdowns: DemographicBreakdown[] = [];
  for (const [category, title] of Object.entries(demographicCategories)) {
    const byLabel = new Map<string, { label: string; total: number; bb: number; ny: number }>();
    for (const row of rows.filter(item => item.category === category)) {
      const value = Number(row.details.count);
      if (!Number.isFinite(value) || value < 0) continue;
      const label = normalizeMeasureTitle(row.title);
      const band = byLabel.get(label.toLowerCase()) ?? { label, total: 0, bb: 0, ny: 0 };
      const area = centres.find(centre => centre.id === row.centreId)?.area;
      band.total += value;
      if (area === 'Bukit Batok') band.bb += value;
      if (area === 'Nanyang') band.ny += value;
      byLabel.set(label.toLowerCase(), band);
    }
    const order = demographicBandOrder[category];
    const bands = [...byLabel.values()].sort((a, b) => {
      if (order) {
        const rank = (label: string) => {
          const index = order.findIndex(item => item.toLowerCase() === label.toLowerCase());
          return index === -1 ? order.length : index;
        };
        return rank(a.label) - rank(b.label) || b.total - a.total;
      }
      return b.total - a.total;
    });
    const total = bands.reduce((sum, band) => sum + band.total, 0);
    if (!bands.length || total <= 0) continue;
    breakdowns.push({
      category, title, total,
      bands: bands.map(band => ({ ...band, share: band.total / total * 100 }))
    });
  }
  return breakdowns;
}

export type DerivedInsight = { key: string; label: string; unit: string; total: number; bb: number | null; ny: number | null; note: string };

/**
 * Outcome ratios derived only from figures already on the page (never invented):
 * each ratio appears only when both inputs exist and the denominator is above zero.
 */
export function buildDerivedInsights(cards: ManualCard[]): DerivedInsight[] {
  const find = (...labels: string[]) => cards.find(card => labels.includes(card.label.toLowerCase()));
  const attendance = find('attendance entries');
  const unique = find('unique people', 'unique participants', 'unique active participants');
  const programmes = find('programmes', 'programmes conducted');
  const hours = find('volunteer hours');
  const repeat = find('repeat participants');
  const insights: DerivedInsight[] = [];
  const ratio = (key: string, label: string, unit: string, top?: ManualCard, bottom?: ManualCard, note = 'Derived from the figures above') => {
    if (!top || !bottom || bottom.total <= 0) return;
    insights.push({
      key, label, unit, total: top.total / bottom.total,
      bb: bottom.bb > 0 ? top.bb / bottom.bb : null,
      ny: bottom.ny > 0 ? top.ny / bottom.ny : null,
      note
    });
  };
  ratio('visits-per-person', 'Attendance entries per unique person', 'entries', attendance, unique,
    'Derived: attendance entries ÷ unique people (people counted once)');
  ratio('people-per-programme', 'Unique people per programme', 'people', unique, programmes);
  ratio('attendance-per-programme', 'Attendance entries per programme', 'entries', attendance, programmes);
  ratio('hours-per-programme', 'Volunteer hours per programme', 'hours', hours, programmes);
  if (repeat && unique && unique.total > 0) {
    insights.push({
      key: 'repeat-share', label: 'Repeat participants', unit: '% of unique participants',
      total: repeat.total / unique.total * 100,
      bb: unique.bb > 0 ? repeat.bb / unique.bb * 100 : null,
      ny: unique.ny > 0 ? repeat.ny / unique.ny * 100 : null,
      note: 'Derived: repeat participants ÷ unique participants'
    });
  }
  return insights;
}
