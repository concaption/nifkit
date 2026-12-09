'use client'

import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from '@/components/icons'
import { cn } from '@/lib/utils'
import { filterSelectOptions } from '@/lib/select-filter'
import { usePickerUi } from './picker-ui'

export interface SelectOption {
  value: string
  label: string
  description?: string
  disabled?: boolean
}

export interface SelectProps {
  options: SelectOption[]
  value?: string
  onChange?: (value: string) => void
  label?: string
  error?: string
  placeholder?: string
  disabled?: boolean
  required?: boolean
  /** `md` is the form field (matches Input); `sm` is the compact toolbar control. */
  size?: 'sm' | 'md'
  /** Emits a hidden input so the value travels with a plain form submit. */
  name?: string
  id?: string
  /** Classes for the trigger button (width, height overrides). */
  className?: string
  /** Classes for the outer wrapper. */
  containerClassName?: string
  'aria-label'?: string
  onFocus?: () => void
  /**
   * A filter field at the top of the list (the combobox pattern, 2026-11-14).
   * Use it for long lists such as time zones or countries; typing narrows
   * the options by label and description. Defaults to on when there are
   * more than 12 options, so long lists are searchable everywhere.
   */
  searchable?: boolean
  searchPlaceholder?: string
  /**
   * The list's minimum width in px (2026-11-24). By default it matches the
   * trigger (at least 160px); a compact trigger whose options are long, such
   * as email addresses, sets this so they fit. Kept inside the window.
   */
  panelMinWidth?: number
  /** Shown when the search matches nothing. Defaults to the locale's `ui.picker.noMatches`. */
  noMatchesText?: string
  /** Shown when there are no options at all. Defaults to the locale's `ui.picker.noOptions`. */
  noOptionsText?: string
  /** An icon before the value in the trigger (2026-12-06, e.g. the language switcher). */
  leading?: ReactNode
  /** A shorter trigger text below the sm breakpoint (the list still shows full labels). */
  shortLabel?: (o: SelectOption) => string
}


const PANEL_GAP = 4
const PANEL_MAX_HEIGHT = 288
/** Above this many options a Select gets a search field unless told otherwise. */
export const SEARCH_THRESHOLD = 12

/**
 * The app's own select: a button trigger and a portal-rendered listbox, never
 * the browser's native picker (Usama, 2026-10-01: "all the dropdowns
 * everywhere are our own, not the native"). Same props as the old native
 * wrapper (`options`, `value`, `onChange(value)`, `label`, `error`,
 * `placeholder`) so call sites did not change, plus `size="sm"` for
 * toolbar-height controls.
 *
 * The panel is portaled into `document.body` and positioned from the trigger
 * rect (like `Menu`), so it escapes overflow-clipped modals and sheets, and
 * flips above the trigger when there is no room below. Keyboard: arrows,
 * Home/End, Enter/Space, Escape, and type-ahead on the option labels.
 */
export const Select = forwardRef<HTMLButtonElement, SelectProps>(function Select(
  {
    options,
    value,
    onChange,
    label,
    error,
    placeholder = 'Select...',
    disabled = false,
    required = false,
    size = 'md',
    name,
    id,
    className,
    containerClassName,
    onFocus,
    'aria-label': ariaLabel,
    searchable: searchableProp,
    searchPlaceholder = 'Search...',
    panelMinWidth,
    noMatchesText,
    noOptionsText,
    leading,
    shortLabel,
  },
  ref,
) {
  const { t: pickerUi } = usePickerUi()
  const reactId = useId()
  const triggerId = id ?? `select-${reactId}`
  const listboxId = `${triggerId}-listbox`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  useImperativeHandle(ref, () => triggerRef.current as HTMLButtonElement)

  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left: number; width: number } | null>(null)
  // Phones get a bottom sheet with large rows instead of a small floating list.
  const [sheet, setSheet] = useState(false)
  const backdropRef = useRef<HTMLDivElement>(null)
  const typeahead = useRef<{ text: string; at: number }>({ text: '', at: 0 })

  const selectedIndex = useMemo(() => options.findIndex((o) => o.value === value), [options, value])
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined
  const searchable = searchableProp ?? options.length > SEARCH_THRESHOLD
  const visible = useMemo(() => (searchable ? filterSelectOptions(options, query) : options), [searchable, options, query])

  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const below = window.innerHeight - rect.bottom - PANEL_GAP
    const estimate = Math.min(PANEL_MAX_HEIGHT, options.length * 36 + 8) + (searchable ? 48 : 0)
    const flip = below < estimate && rect.top > below
    const width = Math.min(Math.max(rect.width, 160, panelMinWidth ?? 0), window.innerWidth - 16)
    setPosition({
      // A panel wider than its trigger stays on screen: it shifts left at the right edge.
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      width,
      ...(flip ? { bottom: window.innerHeight - rect.top + PANEL_GAP } : { top: rect.bottom + PANEL_GAP }),
    })
  }, [options.length, searchable, panelMinWidth])

  const close = useCallback((refocus = true) => {
    setOpen(false)
    setActiveIndex(-1)
    setQuery('')
    if (refocus) triggerRef.current?.focus()
  }, [])

  const openList = useCallback(() => {
    if (disabled) return
    setSheet(typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches)
    place()
    const start = selectedIndex >= 0 ? selectedIndex : options.findIndex((o) => !o.disabled)
    setActiveIndex(start)
    setOpen(true)
  }, [disabled, place, selectedIndex, options])

  const commit = useCallback(
    (index: number) => {
      const option = visible[index]
      if (!option || option.disabled) return
      onChange?.(option.value)
      close()
    },
    [visible, onChange, close],
  )

  const move = useCallback(
    (from: number, step: 1 | -1) => {
      let i = from
      for (let n = 0; n < visible.length; n++) {
        i = (i + step + visible.length) % visible.length
        if (!visible[i]?.disabled) return i
      }
      return from
    },
    [visible],
  )

  // Focus the list on open and keep the active row in view.
  useEffect(() => {
    if (!open) return
    // In a sheet, focusing the search box would pop the keyboard over the list; let the user tap it instead.
    if (searchable && !sheet) searchRef.current?.focus({ preventScroll: true })
    else listRef.current?.focus({ preventScroll: true })
  }, [open, searchable, sheet])
  // A new query re-targets the first enabled match.
  useEffect(() => {
    if (!open || !searchable) return
    setActiveIndex(visible.findIndex((o) => !o.disabled))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])
  useEffect(() => {
    if (!open || activeIndex < 0) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  // Outside click closes; scroll or resize anywhere re-places the panel.
  useEffect(() => {
    if (!open) return
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node
      // The sheet's backdrop closes on click, so the tap does not fall through to the page underneath.
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t) || backdropRef.current?.contains(t)) return
      close(false)
    }
    const onMove = () => place()
    document.addEventListener('mousedown', onMouseDown)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, close, place])

  const handleTypeahead = (key: string) => {
    if (key.length !== 1 || !/\S/.test(key)) return false
    const now = Date.now()
    const text = now - typeahead.current.at < 700 ? typeahead.current.text + key : key
    typeahead.current = { text: text.toLowerCase(), at: now }
    const from = activeIndex >= 0 ? activeIndex : -1
    const order = options.map((_, i) => (from + 1 + i) % options.length)
    const hit = order.find((i) => !options[i].disabled && options[i].label.toLowerCase().startsWith(typeahead.current.text))
    if (hit !== undefined) setActiveIndex(hit)
    return true
  }

  const onTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      openList()
      return
    }
    if (handleTypeahead(e.key)) {
      e.preventDefault()
      // Type-ahead on a closed trigger changes the value directly, like a
      // native select does.
      const text = typeahead.current.text
      const hit = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(text))
      if (hit >= 0 && options[hit].value !== value) onChange?.(options[hit].value)
    }
  }

  const onListKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const fromSearch = e.currentTarget === searchRef.current
    // Keep Escape and Enter from reaching a parent Modal, Sheet or the Fenn
    // panel, which would otherwise close underneath the select.
    switch (e.key) {
      case 'Escape':
        e.preventDefault()
        e.stopPropagation()
        close()
        return
      case 'Tab':
        close(false)
        return
      case 'ArrowDown':
        e.preventDefault()
        setActiveIndex((i) => move(i, 1))
        return
      case 'ArrowUp':
        e.preventDefault()
        setActiveIndex((i) => move(i, -1))
        return
      case 'Home':
        if (fromSearch) return
        e.preventDefault()
        setActiveIndex(visible.findIndex((o) => !o.disabled))
        return
      case 'End': {
        if (fromSearch) return
        e.preventDefault()
        const last = [...visible].reverse().findIndex((o) => !o.disabled)
        setActiveIndex(last < 0 ? -1 : visible.length - 1 - last)
        return
      }
      case ' ':
        if (fromSearch) return
      // falls through
      case 'Enter':
        e.preventDefault()
        e.stopPropagation()
        commit(activeIndex)
        return
      default:
        if (!fromSearch && handleTypeahead(e.key)) e.preventDefault()
    }
  }

  const sm = size === 'sm'

  return (
    <div className={cn(sm ? 'inline-block align-middle' : 'w-full', containerClassName)}>
      {label && (
        <label htmlFor={triggerId} className="block text-sm font-medium text-text-primary mb-1.5">
          {label}
        </label>
      )}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onTriggerKeyDown}
        onFocus={onFocus}
        className={cn(
          'flex items-center justify-between gap-2 text-start bg-surface-card border border-border text-text-primary',
          'bg-[image:var(--fx-sheen)] shadow-raised transition-[border-color,box-shadow,background-color] duration-150 hover:border-border-hover hover:shadow-raised-hover focus:outline-none focus:border-brand-primary focus:shadow-focus',
          'disabled:opacity-60 disabled:cursor-not-allowed',
          sm ? 'h-8 touch:h-10 w-auto rounded-lg px-2.5 text-sm' : 'w-full rounded-xl px-4 py-2.5 text-sm touch:min-h-11 touch:text-base',
          open && 'border-brand-primary ring-2 ring-brand-primary/10',
          error && 'border-semantic-error hover:border-semantic-error focus:border-semantic-error focus:shadow-[0_0_0_3px_rgb(var(--fx-error)/0.18)]',
          className,
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {leading}
          {selected && shortLabel ? (
            <>
              <span className="truncate sm:hidden">{shortLabel(selected)}</span>
              <span className="hidden truncate sm:inline">{selected.label}</span>
            </>
          ) : (
            <span className={cn('truncate', !selected && 'text-text-muted')}>{selected ? selected.label : placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={cn('flex-shrink-0 text-text-tertiary transition-transform', sm ? 'w-4 h-4' : 'w-5 h-5', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {name && <input type="hidden" name={name} value={value ?? ''} />}
      {error && <p className="text-sm text-semantic-error-muted-foreground mt-1">{error}</p>}

      {open &&
        position &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
          {sheet && (
            <div ref={backdropRef} aria-hidden="true" onClick={() => close(false)} className="animate-fade-in fixed inset-0 z-[69] bg-black/40" />
          )}
          <div
            ref={panelRef}
            style={sheet ? { maxHeight: '75dvh' } : { top: position.top, bottom: position.bottom, left: position.left, width: position.width }}
            className={cn(
              'fixed z-[70] flex flex-col overflow-hidden bg-surface-card border border-border shadow-elevated',
              sheet ? 'animate-sheet-in inset-x-0 bottom-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]' : 'rounded-xl animate-dropdown-in',
            )}
          >
          {sheet && (
            <div className="flex shrink-0 flex-col items-center gap-2 border-b border-border px-4 pb-3 pt-2">
              <span aria-hidden="true" className="h-1 w-10 rounded-full bg-border-strong/50" />
              {(label || ariaLabel) && <span className="w-full truncate text-center text-sm font-semibold text-text-primary">{label || ariaLabel}</span>}
            </div>
          )}
          {searchable && (
            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search className="h-4 w-4 flex-shrink-0 text-text-tertiary" aria-hidden />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onListKeyDown}
                placeholder={searchPlaceholder}
                role="combobox"
                aria-label={searchPlaceholder}
                aria-expanded
                aria-controls={listboxId}
                aria-autocomplete="list"
                aria-activedescendant={activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
                autoComplete="off"
                spellCheck={false}
                className="h-10 min-w-0 flex-1 bg-transparent text-sm touch:text-base text-text-primary placeholder:text-text-muted focus:outline-none"
              />
            </div>
          )}
          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            tabIndex={-1}
            aria-labelledby={label ? undefined : triggerId}
            aria-activedescendant={!searchable && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
            onKeyDown={onListKeyDown}
            style={sheet ? undefined : { maxHeight: PANEL_MAX_HEIGHT }}
            className={cn('overflow-y-auto overscroll-contain py-1 focus:outline-none', sheet && 'min-h-0 flex-1 py-2')}
          >
            {visible.length === 0 && <div className="px-3 py-2 text-sm text-text-muted">{query ? (noMatchesText ?? pickerUi.noMatches) : (noOptionsText ?? pickerUi.noOptions)}</div>}
            {visible.map((option, i) => {
              const isSelected = option.value === value
              const isActive = i === activeIndex
              return (
                <div
                  key={`${option.value}-${i}`}
                  id={`${listboxId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={option.disabled || undefined}
                  onMouseEnter={() => !option.disabled && setActiveIndex(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => commit(i)}
                  className={cn(
                    'flex items-start gap-2 px-3 py-2 touch:py-3 text-sm touch:text-[15px] cursor-pointer select-none',
                    sheet && 'min-h-12 items-center px-4 py-3 text-[15px]',
                    isActive && !option.disabled && 'bg-surface-section',
                    isSelected && 'bg-surface-elevated',
                    option.disabled && 'opacity-50 cursor-not-allowed',
                  )}
                >
                  <span className={cn('mt-0.5 w-4 h-4 flex items-center justify-center flex-shrink-0', !isSelected && 'opacity-0')}>
                    <Check className="w-3.5 h-3.5 text-brand-primary" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className={cn('block truncate text-text-primary', isSelected && 'font-medium')}>{option.label}</span>
                    {option.description && <span className="block text-xs text-text-tertiary">{option.description}</span>}
                  </span>
                </div>
              )
            })}
          </div>
          </div>
          </>,
          document.body,
        )}
    </div>
  )
})
