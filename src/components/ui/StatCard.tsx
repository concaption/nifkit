import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { StatNumber } from './StatNumber'

/**
 * One KPI (2026-11-16, BoardUI Stat Cards): label with an optional icon, a
 * big number that counts on change, a delta chip, one quiet line, and an
 * optional chart slot (a Sparkline) underneath. `invert` when down is good
 * (bounce rate, unsubscribes).
 */
export function StatCard({ label, value, delta, deltaLabel = 'vs last period', invert = false, hint, icon: Icon, chart, className }: {
  label: ReactNode
  value: ReactNode
  /** Change in percent, e.g. 12.5 or -3. */
  delta?: number | null
  deltaLabel?: ReactNode
  invert?: boolean
  hint?: ReactNode
  icon?: LucideIcon
  chart?: ReactNode
  className?: string
}) {
  const good = delta == null ? null : invert ? delta < 0 : delta > 0
  const flat = delta === 0
  return (
    <div className={cn('flex flex-col rounded-2xl border border-border bg-surface-card p-4 shadow-card', className)}>
      <div className="flex items-center gap-2 text-sm text-text-secondary">
        {Icon && <Icon className="h-4 w-4 text-text-tertiary" aria-hidden="true" />}
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <StatNumber value={value} className="text-[22px] font-semibold leading-7 tracking-tight text-text-primary sm:text-[28px] sm:leading-8" />
        {delta != null && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums',
              flat ? 'bg-surface-section text-text-secondary' : good ? 'bg-semantic-success-muted text-semantic-success-muted-foreground' : 'bg-semantic-error-muted text-semantic-error-muted-foreground',
            )}
          >
            {!flat && (delta > 0 ? <ArrowUpRight className="h-3 w-3" aria-hidden="true" /> : <ArrowDownRight className="h-3 w-3" aria-hidden="true" />)}
            {delta > 0 ? '+' : ''}{delta.toLocaleString(undefined, { maximumFractionDigits: 1 })}%
          </span>
        )}
      </div>
      {(hint || delta != null) && <p className="mt-1 text-xs text-text-tertiary">{hint ?? deltaLabel}</p>}
      {chart && <div className="mt-3 -mx-1">{chart}</div>}
    </div>
  )
}
