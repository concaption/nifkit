import { forwardRef, useId, InputHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
 label?: string
 error?: string
}

const Input = forwardRef<HTMLInputElement, InputProps>(
 ({ className, label, error, type = 'text', id, ...props }, ref) => {
 // The label was never linked to its input, on every <Input label> in the
 // app (audit 2026-09-24). A caller's id wins; otherwise one is generated.
 const generatedId = useId()
 const inputId = id ?? generatedId
 return (
 <div className="w-full">
 {label && (
 <label htmlFor={inputId} className="block text-sm font-medium text-text-primary mb-1.5">
 {label}
 </label>
 )}
 <input
 id={inputId}
 type={type}
 ref={ref}
 className={cn(
 'w-full px-4 py-2.5 text-sm touch:text-base touch:min-h-11 bg-surface-card border border-border rounded-xl shadow-field transition-[border-color,box-shadow] duration-150 hover:border-border-hover hover:shadow-field-hover',
 'placeholder:text-text-muted',
 'focus:outline-none focus:border-brand-primary focus:shadow-focus',
 'disabled:opacity-50 disabled:cursor-not-allowed',
 error && 'border-semantic-error hover:border-semantic-error focus:border-semantic-error focus:shadow-[0_0_0_3px_rgb(var(--fx-error)/0.18)]',
 className
 )}
 {...props}
 />
 {error && (
 <p className="mt-1.5 text-sm text-semantic-error-muted-foreground">{error}</p>
 )}
 </div>
 )
 }
)

Input.displayName = 'Input'

export { Input }
