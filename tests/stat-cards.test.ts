import { describe, expect, it } from 'vitest';
import { parseCsv, sampleCsv, validateUpload } from '../shared/csv-upload.js';
import { buildManualCards, normalizeMeasureTitle } from '../src/manual-cards.ts';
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
  it('labels age and gender breakdowns in people', () => {
    const rows = sampleEntries('participant-profiles');
    rows.push({
      id: 'row-age', centreId: 'bb-glow', periodId: 'fy-2026', kind: 'manual',
      title: '65+', category: 'Age group', status: 'participant-profiles', date: '2026-12-07',
      dueDate: null, details: { count: '400' }, archived: false
    });
    const cards = buildManualCards('participant-profiles', rows, centres);
    expect(cards.find(card => card.label === 'Age group: 65+')).toMatchObject({ total: 400, unit: 'people' });
  });
});
