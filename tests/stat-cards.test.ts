import { describe, expect, it } from 'vitest';
import { parseCsv, sampleCsv, validateUpload } from '../shared/csv-upload.js';
import { buildDemographicBreakdowns, buildDerivedInsights, buildManualCards, normalizeMeasureTitle } from '../src/manual-cards.ts';
import type { Centre, Entry } from '../src/api.ts';

const centres: Centre[] = [
  { id: 'bb-glow', code: 'GLOW_BB', name: 'GLOW Bukit Batok', active: true, area: 'Bukit Batok' },
  { id: 'ny-glow', code: 'GLOW_NY', name: 'GLOW Nanyang', active: true, area: 'Nanyang' }
];

/** The verified ESGHub sample rows, as stored entries, for one tab. */
function sampleEntries(tab: string): Entry[] {
  const { rows, errors } = validateUpload(tab, parseCsv(sampleCsv(tab)), centres);
  expect(errors).toEqual([]);
  return rows.map((row, index) => ({
    id: `row-${index}`,
    centreId: (row as { centreId: string }).centreId,
    periodId: 'fy-2026',
    kind: 'manual',
    title: (row as { title: string }).title,
    category: (row as { category: string }).category,
    status: tab,
    date: '2026-12-07',
    dueDate: null,
    details: (row as { details: Record<string, string> }).details,
    archived: false
  }));
}

describe('normalizeMeasureTitle', () => {
  it('strips an area-total suffix so both areas group into one measure', () => {
    expect(normalizeMeasureTitle('Programmes (Bukit Batok area total)')).toBe('Programmes');
    expect(normalizeMeasureTitle('Attendance entries (Nanyang area total)')).toBe('Attendance entries');
    expect(normalizeMeasureTitle('Sessions (Other area total)')).toBe('Sessions');
  });
  it('leaves any other title alone', () => {
    expect(normalizeMeasureTitle('Programmes')).toBe('Programmes');
    expect(normalizeMeasureTitle('Gym Tonic (weekly)')).toBe('Gym Tonic (weekly)');
  });
});

describe('combined-total cards on KPI Performance', () => {
  it('shows one card per measure with the combined total, not one per-centre card each', () => {
    const cards = buildManualCards('kpi-performance', sampleEntries('kpi-performance'), centres);
    expect(cards.map(card => card.label)).toEqual([
      'Programmes', 'Attendance entries', 'Unique people', 'Volunteer hours'
    ]);
    // Totals are computed from the loaded figures, never hardcoded.
    const byLabel = Object.fromEntries(cards.map(card => [card.label, card]));
    expect(byLabel['Programmes']).toMatchObject({ total: 2224, bb: 1267, ny: 957, unit: 'programmes' });
    expect(byLabel['Attendance entries']).toMatchObject({ total: 141307, bb: 65238, ny: 76069, unit: 'entries' });
    expect(byLabel['Unique people']).toMatchObject({ total: 4679, bb: 2696, ny: 1983, unit: 'people' });
    expect(byLabel['Volunteer hours']).toMatchObject({ total: 26565.9, bb: 13584.9, ny: 12981, unit: 'hours' });
  });
  it('keeps a measure filed for one area only, with the other area at zero', () => {
    const rows = sampleEntries('kpi-performance').filter(row => row.centreId === 'bb-glow');
    const cards = buildManualCards('kpi-performance', rows, centres);
    expect(cards.find(card => card.label === 'Programmes')).toMatchObject({ total: 1267, bb: 1267, ny: 0 });
  });
  it('keeps a plain titled measure as its own card', () => {
    const rows = sampleEntries('kpi-performance');
    rows.push({
      id: 'row-x', centreId: 'bb-glow', periodId: 'fy-2026', kind: 'manual',
      title: 'New joiners', category: 'KPI', status: 'kpi-performance', date: '2026-12-07',
      dueDate: null, details: { actual: '12', unit: 'people' }, archived: false
    });
    const cards = buildManualCards('kpi-performance', rows, centres);
    expect(cards.find(card => card.label === 'New joiners')).toMatchObject({ total: 12, bb: 12, ny: 0 });
  });
});

describe('combined-total cards on Fitness', () => {
  it('shows one card per measure with the combined total', () => {
    const cards = buildManualCards('fitness', sampleEntries('fitness'), centres);
    expect(cards.map(card => card.label)).toEqual(['Attendance entries', 'Unique participants']);
    const byLabel = Object.fromEntries(cards.map(card => [card.label, card]));
    expect(byLabel['Attendance entries']).toMatchObject({ total: 141307, bb: 65238, ny: 76069, unit: 'entries' });
    expect(byLabel['Unique participants']).toMatchObject({ total: 4679, bb: 2696, ny: 1983, unit: 'people' });
  });
});

describe('Participant Profiles units', () => {
  it('labels attendance in entries and every other count in people', () => {
    const cards = buildManualCards('participant-profiles', sampleEntries('participant-profiles'), centres);
    const byLabel = Object.fromEntries(cards.map(card => [card.label, card]));
    expect(byLabel['Attendance entries']).toMatchObject({ total: 141307, unit: 'entries', bb: 65238, ny: 76069 });
    expect(byLabel['Unique active participants']).toMatchObject({ total: 4679, unit: 'people', bb: 2696, ny: 1983 });
  });
  it('groups age, gender, ethnicity, language, CFS and marital status into bar breakdowns, not cards', () => {
    const rows = sampleEntries('participant-profiles');
    const add = (id: string, centreId: string, category: string, title: string, count: string) => rows.push({
      id, centreId, periodId: 'fy-2026', kind: 'manual', title, category,
      status: 'participant-profiles', date: '2026-12-07', dueDate: null, details: { count }, archived: false
    });
    add('row-age', 'bb-glow', 'Age group', '65+', '400');
    add('row-age-ny', 'ny-glow', 'Age group', '65+', '100');
    add('row-age-2', 'bb-glow', 'Age group', '50-64', '500');
    add('row-eth', 'bb-glow', 'Ethnicity', 'Chinese', '700');
    add('row-eth-2', 'ny-glow', 'Ethnicity', 'Malay', '300');
    add('row-lang', 'bb-glow', 'Language', 'Mandarin', '600');
    add('row-gender', 'bb-glow', 'Gender', 'Female', '800');
    add('row-cfs-5', 'bb-glow', 'CFS', '5', '900');
    add('row-cfs-13', 'bb-glow', 'CFS', '1-3', '100');
    add('row-cfs-nr', 'ny-glow', 'CFS', 'Not recorded', '50');
    add('row-marital-widowed', 'bb-glow', 'Marital status', 'Widowed', '900');
    add('row-marital-married', 'ny-glow', 'Marital status', 'Married', '100');
    add('row-marital-nr', 'bb-glow', 'Marital status', 'Not recorded', '50');
    const cards = buildManualCards('participant-profiles', rows, centres);
    expect(cards.some(card => card.label.includes('65+'))).toBe(false);
    const breakdowns = buildDemographicBreakdowns(rows, centres);
    expect(breakdowns.map(item => item.title)).toEqual(['Age', 'Gender', 'Ethnicity', 'Language', 'CFS frailty', 'Marital status']);
    const age = breakdowns.find(item => item.title === 'Age')!;
    expect(age.total).toBe(1000);
    expect(age.bands[0]).toMatchObject({ label: '65+', total: 500, bb: 400, ny: 100, share: 50 });
    const ethnicity = breakdowns.find(item => item.title === 'Ethnicity')!;
    expect(ethnicity.bands[0]).toMatchObject({ label: 'Chinese', total: 700, share: 70 });
    // CFS and marital bands keep their meaningful order, not count order; Not recorded last.
    const cfs = breakdowns.find(item => item.title === 'CFS frailty')!;
    expect(cfs.bands.map(band => band.label)).toEqual(['1-3', '5', 'Not recorded']);
    const marital = breakdowns.find(item => item.title === 'Marital status')!;
    expect(marital.bands.map(band => band.label)).toEqual(['Married', 'Widowed', 'Not recorded']);
  });
  it('imports ethnicity, language, CFS and marital status rows by CSV', () => {
    const csv = ['centre_code,category,title,registered,unique,attendance,repeat,new,returning,count',
      'GLOW_BB,Ethnicity,Chinese,,,,,,,700',
      'GLOW_NY,Language,Malay,,,,,,,300',
      'GLOW_BB,CFS,1-3,,,,,,,2270',
      'GLOW_NY,Marital status,Married,,,,,,,1372'].join('\n');
    const { rows, errors } = validateUpload('participant-profiles', parseCsv(csv), centres);
    expect(errors).toEqual([]);
    expect(rows.map(row => (row as { category: string }).category)).toEqual(['Ethnicity', 'Language', 'CFS', 'Marital status']);
  });
});


describe('derived outcome insights', () => {
  it('derives visits per person from headline figures, overall and by area', () => {
    const insights = buildDerivedInsights(buildManualCards('kpi-performance', sampleEntries('kpi-performance'), centres));
    const visits = insights.find(item => item.key === 'visits-per-person')!;
    expect(visits.total).toBeCloseTo(141307 / 4679, 6);
    expect(visits.bb).toBeCloseTo(65238 / 2696, 6);
    expect(visits.ny).toBeCloseTo(76069 / 1983, 6);
    expect(insights.map(item => item.key)).toContain('hours-per-programme');
  });
  it('shows no ratio when an input figure is missing', () => {
    const rows = sampleEntries('kpi-performance').filter(row => !row.title.startsWith('Unique people'));
    const insights = buildDerivedInsights(buildManualCards('kpi-performance', rows, centres));
    expect(insights.some(item => item.key === 'visits-per-person')).toBe(false);
  });
});
