'use client'

import { useRef, useEffect } from 'react'
import { cn } from '@/lib/utils'

interface CheckboxProps {
 checked: boolean
 onChange: (checked: boolean) => void
 indeterminate?: boolean
 disabled?: boolean
 className?: string
 id?: string
 'aria-label'?: string
 /**
 * 'span' when the checkbox already sits inside a <label> (a whole row that
 * toggles it): a label inside a label is invalid HTML. The outer label then
 * does the clicking; the touch hit area is left to it too.
 */
 wrapper?: 'label' | 'span'
}

export function Checkbox({
 checked,
 onChange,
 indeterminate = false,
 disabled = false,
 className,
 id,
 'aria-label': ariaLabel,
 wrapper = 'label',
}: CheckboxProps) {
 const Wrapper = wrapper
 const inputRef = useRef<HTMLInputElement>(null)

 useEffect(() => {
 if (inputRef.current) {
 inputRef.current.indeterminate = indeterminate
 }
 }, [indeterminate])

 return (
 <Wrapper
 className={cn(
 'relative inline-flex flex-shrink-0 items-center justify-center cursor-pointer',
 // On touch screens the tap area reaches about 42px around the 18px box.
 wrapper === 'label' && "touch:after:absolute touch:after:-inset-3 touch:after:content-['']",
 disabled && 'cursor-not-allowed opacity-50',
 className
 )}
 >
 <input
 ref={inputRef}
 id={id}
 type="checkbox"
 checked={checked}
 onChange={(e) => onChange(e.target.checked)}
 disabled={disabled}
 className="peer sr-only"
 aria-label={ariaLabel}
 />
 <div
 className={cn(
 'w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-[background-color,border-color,box-shadow] duration-150',
 'peer-focus-visible:border-brand-primary peer-focus-visible:shadow-focus',
 checked || indeterminate
 ? 'bg-brand-primary border-brand-primary-strong text-brand-on-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_1px_2px_rgb(var(--fx-brand-primary-strong)/0.3)] motion-safe:animate-check-pop'
 : 'bg-surface-card border-border-hover shadow-xs hover:border-border-strong',
 disabled && 'hover:border-border-hover'
 )}
 >
 {/* Drawn rather than an icon so the tick can draw itself in. Keyed on
     state so the stroke animation replays on every check. */}
 {checked && !indeterminate && (
 <svg key="check" viewBox="0 0 12 12" className="w-3 h-3" fill="none" aria-hidden="true">
 <path
 d="M2.5 6.3 4.9 8.6 9.6 3.6"
 pathLength={1}
 stroke="currentColor"
 strokeWidth={2.2}
 strokeLinecap="round"
 strokeLinejoin="round"
 className="animate-check-draw"
 />
 </svg>
 )}
 {indeterminate && (
 <svg key="minus" viewBox="0 0 12 12" className="w-3 h-3" fill="none" aria-hidden="true">
 <path d="M3 6h6" pathLength={1} stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" className="animate-check-draw" />
 </svg>
 )}
 </div>
 </Wrapper>
 )
}
