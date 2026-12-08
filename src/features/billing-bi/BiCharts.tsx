import type { ReactNode } from 'react'

export interface BiChartSegment {
  label: string
  value: number
  color: string
  formattedValue?: string
}

export function BiHeadlineCard({
  label,
  value,
  subtitle,
  icon,
  accent = 'clinical',
  percent,
}: {
  label: string
  value: ReactNode
  subtitle?: string
  icon?: ReactNode
  accent?: 'clinical' | 'platform'
  percent?: number
}) {
  const iconClass =
    accent === 'platform'
      ? 'border-blue-200 bg-blue-50 text-platform'
      : 'border-teal-200 bg-teal-50 text-clinical'
  const barClass = accent === 'platform' ? 'bg-platform' : 'bg-clinical'

  return (
    <div className="flex flex-col justify-between rounded-xl border border-divider bg-surface p-5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {label}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-ink tabular-nums sm:text-3xl">
            {value}
          </p>
          {subtitle ? <p className="mt-1 text-xs text-ink-muted">{subtitle}</p> : null}
        </div>
        {icon ? (
          <span
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconClass}`}
          >
            {icon}
          </span>
        ) : null}
      </div>

      {typeof percent === 'number' ? (
        <div className="mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barClass}`}
              style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function BiDonutChart({
  ariaLabel,
  centerValue,
  centerLabel,
  segments,
}: {
  ariaLabel: string
  centerValue: ReactNode
  centerLabel: string
  segments: BiChartSegment[]
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0)
  const radius = 50
  const strokeWidth = 18
  const circumference = 2 * Math.PI * radius
  let cumulative = 0

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label={ariaLabel}>
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth={strokeWidth}
          />
          {total > 0
            ? segments.map((seg) => {
                const val = Math.max(0, seg.value)
                if (val === 0) return null
                const fraction = val / total
                const dash = fraction * circumference
                const offset = -cumulative * circumference
                cumulative += fraction
                return (
                  <circle
                    key={seg.label}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={offset}
                    strokeLinecap="butt"
                  />
                )
              })
            : null}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-lg font-bold leading-tight text-ink tabular-nums">
            {centerValue}
          </span>
          <span className="mt-0.5 text-[11px] font-medium text-ink-muted">{centerLabel}</span>
        </div>
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-2.5 text-xs">
        {segments.map((seg) => {
          const pct = total > 0 ? ((Math.max(0, seg.value) / total) * 100).toFixed(0) : '0'
          return (
            <li key={seg.label} className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-4 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-ink">{seg.label}</span>
              </div>
              <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                <span className="font-bold text-ink">{seg.formattedValue ?? seg.value}</span>
                <span className="w-9 text-right text-ink-muted">{pct}%</span>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function BiVerticalBarChart({
  ariaLabel,
  bars,
  defaultColor = '#0f766e',
}: {
  ariaLabel: string
  bars: Array<{ label: string; value: number; color?: string }>
  defaultColor?: string
}) {
  const maxVal = Math.max(1, ...bars.map((b) => Math.max(0, b.value)))
  const width = 420
  const height = 188
  const padTop = 22
  const padBottom = 34
  const padLeft = 30
  const padRight = 10
  const plotHeight = height - padTop - padBottom
  const plotWidth = width - padLeft - padRight
  const slotWidth = bars.length > 0 ? plotWidth / bars.length : plotWidth
  const barWidth = Math.min(34, Math.max(14, slotWidth * 0.52))

  const ticks = [0, 0.5, 1]

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-48 w-full overflow-visible"
        role="img"
        aria-label={ariaLabel}
      >
        {ticks.map((t) => {
          const y = padTop + plotHeight * (1 - t)
          const tickVal = Math.round(maxVal * t)
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#cbd5e1"
                strokeDasharray={t === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="#64748b"
                fontFamily="var(--font-mono)"
              >
                {tickVal}
              </text>
            </g>
          )
        })}

        {bars.map((bar, idx) => {
          const val = Math.max(0, bar.value)
          const h = (val / maxVal) * plotHeight
          const cx = padLeft + slotWidth * idx + slotWidth / 2
          const x = cx - barWidth / 2
          const y = padTop + plotHeight - h
          return (
            <g key={bar.label}>
              <rect
                x={x}
                y={val > 0 ? Math.min(y, padTop + plotHeight - 3) : padTop + plotHeight}
                width={barWidth}
                height={val > 0 ? Math.max(h, 3) : 0}
                rx="4"
                fill={bar.color ?? defaultColor}
              />
              <text
                x={cx}
                y={Math.max(12, y - 6)}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="700"
                fill="#0f172a"
                fontFamily="var(--font-mono)"
              >
                {val}
              </text>
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                fontSize="10"
                fill="#475569"
                fontWeight="500"
              >
                {bar.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function BiHorizontalBarList({
  items,
  defaultColor = '#0f766e',
  emptyMessage = 'Sin registros en el periodo.',
}: {
  items: Array<{ label: string; value: number; formattedValue?: string; color?: string }>
  defaultColor?: string
  emptyMessage?: string
}) {
  if (items.length === 0) {
    return <p className="text-xs text-ink-muted">{emptyMessage}</p>
  }

  const maxVal = Math.max(1, ...items.map((i) => Math.max(0, i.value)))
  const total = items.reduce((sum, i) => sum + Math.max(0, i.value), 0)

  return (
    <ul className="space-y-3 text-xs">
      {items.map((item) => {
        const val = Math.max(0, item.value)
        const barPct = (val / maxVal) * 100
        const sharePct = total > 0 ? ((val / total) * 100).toFixed(0) : '0'
        return (
          <li key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium text-ink">{item.label}</span>
              <span className="shrink-0 font-mono font-semibold text-ink tabular-nums">
                {item.formattedValue ?? val}{' '}
                <span className="font-normal text-ink-muted">({sharePct}%)</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${val > 0 ? Math.max(4, barPct) : 0}%`,
                  backgroundColor: item.color ?? defaultColor,
                }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function BiRadialGauge({
  ariaLabel,
  percent,
  color = '#1e3a8a',
  centerLabel = 'Ocupación',
  details,
}: {
  ariaLabel: string
  percent: number
  color?: string
  centerLabel?: string
  details: Array<{ label: string; value: ReactNode }>
}) {
  const clamped = Math.max(0, Math.min(100, percent))
  const radius = 48
  const strokeWidth = 14
  const circumference = 2 * Math.PI * radius
  const dash = (clamped / 100) * circumference

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 130 130" className="h-full w-full -rotate-90" role="img" aria-label={ariaLabel}>
          <circle
            cx="65"
            cy="65"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth={strokeWidth}
          />
          <circle
            cx="65"
            cy="65"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${dash} ${circumference}`}
            strokeLinecap="round"
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-xl font-bold text-ink tabular-nums">
            {clamped.toFixed(0)}%
          </span>
          <span className="text-[10px] font-medium text-ink-muted">{centerLabel}</span>
        </div>
      </div>

      <dl className="w-full min-w-0 flex-1 space-y-2 text-xs">
        {details.map((d) => (
          <div
            key={d.label}
            className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-b-0 last:pb-0"
          >
            <dt className="text-ink-muted">{d.label}</dt>
            <dd className="font-mono font-bold text-ink tabular-nums">{d.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
