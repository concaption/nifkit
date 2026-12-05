'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from '@/components/icons'
import { cn } from '@/lib/utils'

/**
 * Several lines of code or JSON to copy (2026-11-16): an MCP client config,
 * a webhook payload. Mono on the section surface with a copy button in the
 * corner that confirms with a tick. One line to paste is a CopyField.
 */
export function CodeBlock({ code, label = 'code', caption, maxHeight, className }: {
  code: string
  /** What the copy button names to screen readers: "Copy config". */
  label?: string
  /** A filename or language shown in the header, e.g. "claude_desktop_config.json". */
  caption?: string
  /** Scrolls past this height instead of growing, e.g. 'max-h-72'. */
  maxHeight?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked: the code is selectable text, so it can still be copied by hand.
    }
  }
  const button = (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      className={cn(
        'grid h-7 w-7 flex-shrink-0 place-items-center rounded-md transition-colors touch:h-10 touch:w-10',
        copied ? 'text-semantic-success' : 'text-text-tertiary hover:bg-surface-card hover:text-text-primary',
      )}
    >
      {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
    </button>
  )
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-surface-section/60', className)}>
      {caption && (
        <div className="flex items-center justify-between gap-2 border-b border-border py-1 ps-3.5 pe-1">
          <span className="truncate font-mono text-[11px] text-text-tertiary">{caption}</span>
          {button}
        </div>
      )}
      <div className="relative">
        <pre className={cn('overflow-auto px-3.5 py-3 font-mono text-xs leading-5 text-text-primary', !caption && 'pe-11', maxHeight)}>
          <code>{code}</code>
        </pre>
        {!caption && <div className="absolute end-1 top-1">{button}</div>}
      </div>
    </div>
  )
}
