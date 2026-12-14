import { buildDemographicBreakdowns, buildDerivedInsights, buildManualCards, type ManualCard } from './manual-cards';
import type { Centre, Entry } from './api';

const whole = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 1 });

/** Presentation precision: whole numbers for large counts/hours, one decimal for small ratios. */
export const formatFigure = (value: number) => (Math.abs(value) >= 100 ? whole : oneDecimal).format(value);

function AreaBars({ label, unit, bb, ny }: { label: string; unit: string; bb: number; ny: number }) {
  const max = Math.max(bb, ny, 1);
  return (
    <div className="area-bars" aria-label={`${label}: Bukit Batok ${formatFigure(bb)} ${unit}, Nanyang ${formatFigure(ny)} ${unit}`}>
      {([['Bukit Batok', bb], ['Nanyang', ny]] as const).map(([area, value]) => (
        <div className="area-bar-row" key={area}>
          <span>{area}</span>
          <span className="stat-bar"><span style={{ width: (value / max) * 100 + '%' }} /></span>
          <strong>{formatFigure(value)}</strong>
        </div>
      ))}
    </div>
  );
}

/** Headline number cards: big combined value, unit, Bukit Batok vs Nanyang split. */
export function ManualStatCards({ tab, rows, centres }: { tab: string; rows: Entry[]; centres: Centre[] }) {
  const cards: ManualCard[] = buildManualCards(tab, rows, centres);
  if (!cards.length) return null;
  return (
    <div className="stat-grid" aria-label="Headline figures">
      {cards.map(card => (
        <article className="stat-card" key={card.key}>
          <h3>{card.label}</h3>
          <p className="stat-value">{formatFigure(card.total)} <span className="stat-unit">{card.unit}</span></p>
          {card.attainment && (
            <p className="stat-attainment">
              <span className="stat-bar"><span style={{ width: Math.min(100, (card.attainment.actual / card.attainment.target) * 100) + '%' }} /></span>
              {formatFigure((card.attainment.actual / card.attainment.target) * 100)}% of target {formatFigure(card.attainment.target)} {card.unit}
            </p>
          )}
          <AreaBars label={card.label} unit={card.unit} bb={card.bb} ny={card.ny} />
        </article>
      ))}
    </div>
  );
}

/** Derived outcome ratios, only where both input figures exist. */
export function DerivedInsights({ tab, rows, centres }: { tab: string; rows: Entry[]; centres: Centre[] }) {
  const insights = buildDerivedInsights(buildManualCards(tab, rows, centres));
  if (!insights.length) return null;
  return (
    <section className="insight-section" aria-label="Programme outcome">
      <h3>Programme outcome</h3>
      <div className="insight-grid">
        {insights.map(insight => (
          <article className="insight-card" key={insight.key}>
            <h4>{insight.label}</h4>
            <p className="insight-value">{formatFigure(insight.total)} <span className="stat-unit">{insight.unit}</span></p>
            {(insight.bb !== null || insight.ny !== null) && (
              <p className="insight-areas">
                {insight.bb !== null && <>Bukit Batok <strong>{formatFigure(insight.bb)}</strong></>}
                {insight.bb !== null && insight.ny !== null && ' · '}
                {insight.ny !== null && <>Nanyang <strong>{formatFigure(insight.ny)}</strong></>}
              </p>
            )}
            <p className="insight-note">{insight.note}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

/** Age / gender / ethnicity / language / CFS frailty / marital status as grouped bars with count and share. */
export function DemographicBreakdowns({ rows, centres }: { rows: Entry[]; centres: Centre[] }) {
  const breakdowns = buildDemographicBreakdowns(rows, centres);
  if (!breakdowns.length) return null;
  return (
    <section className="insight-section" aria-label="Who we reached">
      <h3>Who we reached</h3>
      <div className="breakdown-grid">
        {breakdowns.map(breakdown => {
          const max = Math.max(...breakdown.bands.map(band => band.total), 1);
          return (
            <article className="breakdown-card" key={breakdown.category}>
              <h4>{breakdown.title} <span className="muted">· {formatFigure(breakdown.total)} people</span></h4>
              {breakdown.bands.map(band => (
                <div className="breakdown-row" key={band.label}>
                  <span>{band.label}</span>
                  <span className="stat-bar"><span style={{ width: (band.total / max) * 100 + '%' }} /></span>
                  <strong>{formatFigure(band.total)} · {formatFigure(band.share)}%</strong>
                </div>
              ))}
            </article>
          );
        })}
      </div>
    </section>
  );
}
