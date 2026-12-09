'use client'

import { useState, useEffect, useCallback, useRef, type Ref, type ReactNode } from 'react'
import { Search, X } from '@/components/icons'
import { cn } from '@/lib/utils'
import { usePickerUi } from './picker-ui'

interface SearchInputProps {
 value?: string
 onChange: (value: string) => void
 placeholder?: string
 debounceMs?: number
 className?: string
 /** md: 42px field (matches Input). sm: 32px, 13px text, for toolbars inside cards (Templates, Inbox, sheets). */
 size?: 'md' | 'sm'
 /** Accessible name; the placeholder when not given. */
 ariaLabel?: string
 /** For keyboard shortcuts that focus the box (the Inbox's "/"). */
 inputRef?: Ref<HTMLInputElement>
 autoFocus?: boolean
 /** A control inside the field at the end (for example a close button); the clear button sits before it. */
 end?: ReactNode
 /** Name of the clear (x) button. Defaults to the locale's `ui.picker.clearSearch`. */
 clearLabel?: string
}

/**
 * The one search box (2026-11-28: every hand-built search input moved here).
 * Debounced, with a clear button; Escape clears it too. Skips the initial
 * mount so a page does not refetch or reset pagination on load.
 */
export function SearchInput({
 value: controlledValue,
 onChange,
 placeholder = 'Search...',
 debounceMs = 300,
 className,
 size = 'md',
 ariaLabel,
 inputRef,
 autoFocus,
 end,
 clearLabel,
}: SearchInputProps) {
 const { t } = usePickerUi()
 const [internalValue, setInternalValue] = useState(controlledValue ?? '')
 const isInitialMount = useRef(true)
 // The latest handler, so a parent passing a new function each render (an
 // inline arrow) does not re-fire the debounce and, say, reset pagination.
 const onChangeRef = useRef(onChange)
 onChangeRef.current = onChange

 useEffect(() => {
 if (controlledValue !== undefined) {
 setInternalValue(controlledValue)
 }
 }, [controlledValue])

 useEffect(() => {
 // Skip the initial mount to avoid firing onChange with the current value,
 // which can reset pagination (handleSearchChange always calls setPage(1))
 if (isInitialMount.current) {
 isInitialMount.current = false
 return
 }

 const timer = setTimeout(() => {
 onChangeRef.current(internalValue)
 }, debounceMs)

 return () => clearTimeout(timer)
 }, [internalValue, debounceMs])

 const handleClear = useCallback(() => {
 setInternalValue('')
 onChangeRef.current('')
 }, [])

 const sm = size === 'sm'
 return (
 <div className={cn('relative', className)}>
 <Search className={cn('absolute top-1/2 -translate-y-1/2 text-text-muted pointer-events-none', sm ? 'start-2.5 w-3.5 h-3.5' : 'start-3 w-4 h-4')} aria-hidden="true" />
 <input
 ref={inputRef}
 type="search"
 value={internalValue}
 onChange={(e) => setInternalValue(e.target.value)}
 onKeyDown={(e) => { if (e.key === 'Escape' && internalValue) { e.preventDefault(); handleClear() } }}
 placeholder={placeholder}
 aria-label={ariaLabel ?? placeholder}
 autoFocus={autoFocus}
 className={cn(
 'w-full [&::-webkit-search-cancel-button]:appearance-none',
 // sm: 32 px compact control; md: 42 px field, same height and radius as Input.
 sm ? 'h-8 rounded-lg ps-8 pe-8 text-[13px] touch:text-base' : 'rounded-xl ps-9 pe-9 py-2.5 text-sm shadow-field touch:text-base touch:min-h-11',
 end != null && (internalValue ? (sm ? 'pe-16' : 'pe-20') : (sm ? 'pe-10' : 'pe-12')),
 'bg-surface-card border border-border',
 'text-text-primary placeholder:text-text-muted',
 'focus:outline-none focus:border-brand-primary focus:shadow-focus transition-[border-color,box-shadow] duration-150 hover:border-border-hover hover:shadow-field-hover',
 'transition-colors'
 )}
 />
 {end != null ? (
 <div className={cn('absolute top-1/2 -translate-y-1/2 flex items-center gap-1', sm ? 'end-1' : 'end-1.5')}>
 {internalValue && (
 <>
 <button type="button" onClick={handleClear} className="p-0.5 rounded-sm hover:bg-surface-section transition-colors" aria-label={clearLabel ?? t.clearSearch}>
 <X className="w-3.5 h-3.5 text-text-muted" aria-hidden="true" />
 </button>
 <span className="h-4 w-px bg-border" aria-hidden="true" />
 </>
 )}
 {end}
 </div>
 ) : internalValue && (
 <button
 type="button"
 onClick={handleClear}
 className={cn('absolute top-1/2 -translate-y-1/2 p-0.5 rounded-sm hover:bg-surface-section transition-colors', sm ? 'end-2' : 'end-3')}
 aria-label={clearLabel ?? t.clearSearch}
 >
 <X className="w-3.5 h-3.5 text-text-muted" aria-hidden="true" />
 </button>
 )}
 </div>
 )
}
