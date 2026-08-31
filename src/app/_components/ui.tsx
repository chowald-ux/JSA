import { describeMetric } from '@/metrics/catalog';

export function Card({
  title,
  subtitle,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-ink-line bg-ink-soft p-5 ${className}`}>
      {title && (
        <header className="mb-4">
          <h2 className="text-sm font-semibold text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-slate-500">{children}</p>;
}

/**
 * A single metric readout: today's value, the 7-day average, and a sparkline.
 *
 * Direction colouring comes from the catalog rather than a per-call prop, so a
 * falling resting HR reads as good and a falling HRV reads as bad without the
 * caller having to know which is which.
 */
export function MetricTile({
  metricKey,
  value,
  avg7,
  series,
}: {
  metricKey: string;
  value: number | null;
  avg7: number | null;
  series: number[];
}) {
  const m = describeMetric(metricKey);
  const delta = value !== null && avg7 !== null && avg7 !== 0 ? value - avg7 : null;

  // 'neutral' metrics get no colour: for weight or carbs, up is not a verdict.
  const deltaClass =
    delta === null || m.direction === 'neutral' || Math.abs(delta) < 1e-9
      ? 'text-slate-500'
      : (delta > 0) === (m.direction === 'up')
        ? 'text-accent-good'
        : 'text-accent-bad';

  return (
    <div className="rounded-lg border border-ink-line bg-ink-soft p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-xs font-medium text-slate-400">{m.label}</span>
        {delta !== null && (
          <span className={`tnum text-xs ${deltaClass}`}>
            {delta > 0 ? '+' : ''}
            {delta.toFixed(m.precision)}
          </span>
        )}
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="tnum text-2xl font-semibold text-white">
          {value !== null ? value.toFixed(m.precision) : '--'}
        </span>
        {m.unit && <span className="text-xs text-slate-500">{m.unit}</span>}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <Sparkline values={series} direction={m.direction} />
        <span className="tnum shrink-0 text-[11px] text-slate-500">
          7d {avg7 !== null ? avg7.toFixed(m.precision) : '--'}
        </span>
      </div>
    </div>
  );
}

/**
 * Inline SVG sparkline. No chart library: this is a polyline over a normalised
 * series, and pulling in a charting dependency for it would cost more than it
 * returns.
 */
export function Sparkline({
  values,
  direction = 'neutral',
  width = 84,
  height = 22,
}: {
  values: number[];
  direction?: 'up' | 'down' | 'neutral';
  width?: number;
  height?: number;
}) {
  if (values.length < 2) return <div style={{ width, height }} aria-hidden />;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);

  const points = values
    .map((v, i) => {
      const x = i * step;
      // SVG y grows downward; invert so a higher value draws higher.
      const y = height - ((v - min) / span) * (height - 2) - 1;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const first = values[0] ?? 0;
  const last = values[values.length - 1] ?? 0;
  const rising = last > first;
  const stroke =
    direction === 'neutral'
      ? '#6b7480'
      : rising === (direction === 'up')
        ? '#4fd18b'
        : '#f2617a';

  return (
    <svg width={width} height={height} className="overflow-visible" role="img" aria-label="trend">
      <polyline points={points} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const cls =
    severity === 'urgent'
      ? 'bg-accent-bad/15 text-accent-bad'
      : severity === 'warn'
        ? 'bg-accent-warm/15 text-accent-warm'
        : 'bg-accent/15 text-accent';
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium uppercase ${cls}`}>{severity}</span>;
}

export function Button({
  children,
  variant = 'primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) {
  const base = 'rounded px-3 py-1.5 text-sm font-medium transition disabled:opacity-50';
  const styles = {
    primary: 'bg-accent text-ink hover:bg-accent/90',
    ghost: 'border border-ink-line text-slate-300 hover:border-slate-500 hover:text-white',
    danger: 'border border-accent-bad/40 text-accent-bad hover:bg-accent-bad/10',
  }[variant];
  return (
    <button className={`${base} ${styles}`} {...props}>
      {children}
    </button>
  );
}

export const inputClass =
  'w-full rounded border border-ink-line bg-ink px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-accent focus:outline-none';
