import { describe, expect, it } from 'vitest';
import { periodSearchString, readPersistedPeriodId, resolveSelectedPeriod } from '../src/period-state.ts';
import type { Period } from '../src/api.ts';

const periods: Period[] = [
  { id: 'fy-2026', name: '2026 Financial Year', kind: 'Financial year', start: '2026-04-01', end: '2027-03-31' },
  { id: 'dec-huddle-1', name: 'December Huddle 1', kind: 'Fortnightly', start: '2026-11-30', end: '2026-12-13' }
];

describe('readPersistedPeriodId', () => {
  it('prefers a ?period= link over the stored choice', () => {
    expect(readPersistedPeriodId('?period=fy-2026', 'dec-huddle-1')).toBe('fy-2026');
  });
  it('falls back to the stored choice when the link carries none', () => {
    expect(readPersistedPeriodId('', 'fy-2026')).toBe('fy-2026');
    expect(readPersistedPeriodId('?tab=kpi-performance', 'fy-2026')).toBe('fy-2026');
  });
  it('returns empty when neither a link nor a stored choice exists', () => {
    expect(readPersistedPeriodId('', null)).toBe('');
    expect(readPersistedPeriodId('?period=', '  ')).toBe('');
  });
});

describe('resolveSelectedPeriod', () => {
  it('keeps the selected financial year instead of resetting to the current fortnight', () => {
    // 9 Dec 2026 sits inside both periods; the current period is December Huddle 1.
    expect(resolveSelectedPeriod(periods, 'fy-2026', '2026-12-09')?.id).toBe('fy-2026');
  });
  it('defaults to the financial year when nothing was selected', () => {
    // A bare direct link lands on 2026 Financial Year, not December Huddle 1.
    expect(resolveSelectedPeriod(periods, '', '2026-12-09')?.id).toBe('fy-2026');
  });
  it('falls back to the financial year when the selected one no longer exists', () => {
    expect(resolveSelectedPeriod(periods, 'deleted-period', '2026-12-09')?.id).toBe('fy-2026');
  });
  it('falls back to the current fortnight when no financial year contains today', () => {
    const fortnights: Period[] = [
      { id: 'dec-huddle-1', name: 'December Huddle 1', kind: 'Fortnightly', start: '2026-11-30', end: '2026-12-13' }
    ];
    expect(resolveSelectedPeriod(fortnights, '', '2026-12-09')?.id).toBe('dec-huddle-1');
  });
  it('falls back to the first period when no period contains today', () => {
    expect(resolveSelectedPeriod(periods, '', '2027-06-01')?.id).toBe('fy-2026');
  });
});

describe('periodSearchString', () => {
  it('carries the selected period in the URL', () => {
    expect(periodSearchString('fy-2026')).toBe('?period=fy-2026');
  });
  it('is empty when nothing is selected', () => {
    expect(periodSearchString('')).toBe('');
  });
});
