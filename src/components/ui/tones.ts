/** One place for the status tones the kit's components share (2026-11-16). */
export type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'error' | 'info'

export const TONE: Record<Tone, { dot: string; halo: string; soft: string; softText: string; icon: string; border: string }> = {
  neutral: { dot: 'bg-text-tertiary', halo: 'bg-text-tertiary/20', soft: 'bg-surface-section', softText: 'text-text-secondary', icon: 'text-text-tertiary', border: 'border-border' },
  brand: { dot: 'bg-brand-primary', halo: 'bg-brand-primary/20', soft: 'bg-brand-primary/10', softText: 'text-brand-primary-ink dark:text-brand-primary', icon: 'text-brand-primary', border: 'border-brand-primary/25' },
  success: { dot: 'bg-semantic-success', halo: 'bg-semantic-success/20', soft: 'bg-semantic-success-muted', softText: 'text-semantic-success-muted-foreground', icon: 'text-semantic-success', border: 'border-semantic-success/25' },
  warning: { dot: 'bg-semantic-warning', halo: 'bg-semantic-warning/25', soft: 'bg-semantic-warning-muted', softText: 'text-semantic-warning-muted-foreground', icon: 'text-semantic-warning', border: 'border-semantic-warning/30' },
  error: { dot: 'bg-semantic-error', halo: 'bg-semantic-error/20', soft: 'bg-semantic-error-muted', softText: 'text-semantic-error-muted-foreground', icon: 'text-semantic-error', border: 'border-semantic-error/25' },
  info: { dot: 'bg-semantic-info', halo: 'bg-semantic-info/20', soft: 'bg-semantic-info-muted', softText: 'text-semantic-info-muted-foreground', icon: 'text-semantic-info', border: 'border-semantic-info/25' },
}
