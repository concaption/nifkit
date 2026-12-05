'use client'

import { useState, useEffect, useCallback, useRef, type Ref } from 'react'
import { Search, X } from '@/components/icons'
import { cn } from '@/lib/utils'

interface SearchInputProps {
 value?: string
 onChange: (value: string) => void
 placeholder?: string
 debounceMs?: number
 className?: string
 /** sm: 32px, 13px text, for toolbars inside cards (Templates, Inbox, sheets). */
 size?: 'md' | 'sm'
 /** Accessible name; the placeholder when not given. */
 ariaLabel?: string
 /** For keyboard shortcuts that focus the box (the Inbox's "/"). */
 inputRef?: Ref<HTMLInputElement>
 autoFocus?: boolean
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
}: SearchInputProps) {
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
 <Search className={cn('absolute top-1/2 -translate-y-1/2 text-text-muted pointer-events-none', sm ? 'left-2.5 w-3.5 h-3.5' : 'left-3 w-4 h-4')} aria-hidden="true" />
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
 'w-full rounded-lg [&::-webkit-search-cancel-button]:appearance-none',
 sm ? 'h-8 pl-8 pr-8 text-[13px] touch:text-base' : 'pl-9 pr-9 py-2 text-sm touch:text-base touch:min-h-11',
 'bg-surface-card border border-border',
 'text-text-primary placeholder:text-text-muted',
 'focus:outline-none focus:border-brand-primary focus:shadow-focus transition-[border-color,box-shadow] duration-150 hover:border-border-hover',
 'transition-colors'
 )}
 />
 {internalValue && (
 <button
 type="button"
 onClick={handleClear}
 className={cn('absolute top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-surface-section transition-colors', sm ? 'right-2' : 'right-3')}
 aria-label="Clear search"
 >
 <X className="w-3.5 h-3.5 text-text-muted" />
 </button>
 )}
 </div>
 )
}
