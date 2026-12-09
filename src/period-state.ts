import { currentPeriod } from '../shared/reporting.js';
import type { Period } from './api';

export const PERIOD_STORAGE_KEY = 'hub-period';
export const PERIOD_QUERY_PARAM = 'period';

/**
 * Read the reporting period the user last selected, so a direct link or a reload
 * keeps it instead of falling back to the current period. A ?period= link wins
 * (it is shareable), then the choice stored from the last visit.
 */
export function readPersistedPeriodId(search: string, stored: string | null): string {
  const fromUrl = new URLSearchParams(search).get(PERIOD_QUERY_PARAM)?.trim();
  if (fromUrl) return fromUrl;
  return stored?.trim() ?? '';
}

/**
 * The period the dashboard shows: the selected one when it still exists, else the
 * current period (the one containing today), else the first period. Only one period
 * is ever the current period — currentPeriod returns a single match — so the
 * "Current" label in the period dropdown can never mark two periods.
 */
export function resolveSelectedPeriod(periods: Period[], periodId: string, today: string): Period | undefined {
  return periods.find(period => period.id === periodId) ?? currentPeriod(periods, today) ?? periods[0];
}

/** The query string carrying a selected period, for direct links. Empty when nothing is selected. */
export function periodSearchString(periodId: string): string {
  return periodId ? `?${PERIOD_QUERY_PARAM}=${encodeURIComponent(periodId)}` : '';
}
