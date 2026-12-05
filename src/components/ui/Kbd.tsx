import { cn } from '@/lib/utils'

/** A key cap for shortcut hints in tooltips, menus and help text. Pass one key per Kbd. */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md',
        'border border-border border-b-2 bg-surface-card shadow-xs',
        'font-sans text-[11px] font-medium leading-none text-text-secondary',
        className
      )}
    >
      {children}
    </kbd>
  )
}
