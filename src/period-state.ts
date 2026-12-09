import { defaultPeriod } from '../shared/reporting.js';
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
 * The period the dashboard shows: the selected one when it still exists, else
 * the default period — the Financial year period containing today (2026
 * Financial Year), so a bare direct link lands on the financial-year figures
 * instead of the current fortnight. An explicit ?period= link or stored choice
 * still wins, because it is passed in as periodId and matched first.
 */
export function resolveSelectedPeriod(periods: Period[], periodId: string, today: string): Period | undefined {
  return periods.find(period => period.id === periodId) ?? defaultPeriod(periods, today);
}

/** The query string carrying a selected period, for direct links. Empty when nothing is selected. */
export function periodSearchString(periodId: string): string {
  return periodId ? `?${PERIOD_QUERY_PARAM}=${encodeURIComponent(periodId)}` : '';
}
