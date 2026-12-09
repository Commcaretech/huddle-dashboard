import { buildManualCards, type ManualCard } from './manual-cards';
import type { Centre, Entry } from './api';

const number = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 4 });
const format = (value: number) => number.format(value);

function AreaBars({ label, unit, bb, ny }: { label: string; unit: string; bb: number; ny: number }) {
  const max = Math.max(bb, ny, 1);
  const total = bb + ny;
  return (
    <div className="area-bars" aria-label={`${label}: Bukit Batok ${format(bb)} ${unit}, Nanyang ${format(ny)} ${unit}`}>
      <p className="stat-total">Total <strong>{format(total)} {unit}</strong></p>
      {([['Bukit Batok', bb], ['Nanyang', ny]] as const).map(([area, value]) => (
        <div className="area-bar-row" key={area}>
          <span>{area}</span>
          <span className="stat-bar"><span style={{ width: (value / max) * 100 + '%' }} /></span>
          <strong>{format(value)}</strong>
        </div>
      ))}
    </div>
  );
}

/** Proper number cards for staff-entered figures: big value, unit, and a Bukit Batok vs Nanyang split. */
export function ManualStatCards({ tab, rows, centres }: { tab: string; rows: Entry[]; centres: Centre[] }) {
  const cards: ManualCard[] = buildManualCards(tab, rows, centres);
  if (!cards.length) return null;
  return (
    <div className="stat-grid" aria-label="Figures at a glance">
      {cards.map(card => (
        <article className="stat-card" key={card.key}>
          <h3>{card.label}</h3>
          <p className="stat-value">{format(card.total)} <span className="stat-unit">{card.unit}</span></p>
          {card.attainment && (
            <p className="stat-attainment">
              <span className="stat-bar"><span style={{ width: Math.min(100, (card.attainment.actual / card.attainment.target) * 100) + '%' }} /></span>
              {format((card.attainment.actual / card.attainment.target) * 100)}% · target {format(card.attainment.target)} {card.unit}
            </p>
          )}
          <AreaBars label={card.label} unit={card.unit} bb={card.bb} ny={card.ny} />
        </article>
      ))}
    </div>
  );
}
