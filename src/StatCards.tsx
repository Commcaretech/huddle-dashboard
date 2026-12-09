import type { Centre, Entry } from './api';

const number = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 4 });
const format = (value: number) => number.format(value);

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

type Card = {
  key: string;
  label: string;
  unit: string;
  total: number;
  bb: number;
  ny: number;
  attainment?: { actual: number; target: number };
};

/** Proper number cards for staff-entered figures: big value, unit, and a Bukit Batok vs Nanyang split. */
export function ManualStatCards({ tab, rows, centres }: { tab: string; rows: Entry[]; centres: Centre[] }) {
  if (!rows.length) return null;
  const cards: Card[] = [];
  if (tab === 'kpi-performance' || tab === 'fitness') {
    const titles = [...new Set(rows.map(row => row.title))];
    for (const title of titles) {
      const group = rows.filter(row => row.title === title);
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
      cards.push({ key, label, unit: 'people', total: sums.all, bb: sums['Bukit Batok'], ny: sums.Nanyang });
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
