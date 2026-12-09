'use client'

import { forwardRef, useId } from 'react'
import { cn } from '@/lib/utils'

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
 label?: string
 error?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
 ({ className, label, error, rows = 4, id, ...props }, ref) => {
 const generatedId = useId()
 const textareaId = id ?? generatedId
 return (
 <div className="w-full">
 {label && (
 <label htmlFor={textareaId} className="block text-sm font-medium text-text-primary mb-1.5">
 {label}
 </label>
 )}
 <textarea
 id={textareaId}
 ref={ref}
 rows={rows}
 className={cn(
 'w-full px-4 py-3 rounded-xl border border-border bg-surface-card text-text-primary placeholder:text-text-muted touch:text-base',
 'focus:outline-none focus:border-brand-primary focus:shadow-focus shadow-field transition-[border-color,box-shadow] duration-150 hover:border-border-hover hover:shadow-field-hover',
 'transition resize-none',
 error && 'border-semantic-error hover:border-semantic-error focus:border-semantic-error focus:shadow-[0_0_0_3px_rgb(var(--fx-error)/0.18)]',
 className
 )}
 {...props}
 />
 {error && (
 <p className="text-sm text-semantic-error-muted-foreground mt-1">{error}</p>
 )}
 </div>
 )
 }
)

Textarea.displayName = 'Textarea'
