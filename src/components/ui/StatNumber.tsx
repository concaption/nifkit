'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * A headline number (KPI tiles, stat strips). Tabular digits so it holds its
 * width as it changes, and a short fade-up when the value changes after the
 * first paint, so a refresh reads as an update rather than a flicker. The
 * first render never animates. Typography stays with the caller.
 */
export function StatNumber({ value, className }: { value: React.ReactNode; className?: string }) {
  const text = typeof value === 'number' ? value.toLocaleString() : value
  const key = typeof text === 'string' ? text : String(value)
  const prev = useRef(key)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (prev.current !== key) {
      prev.current = key
      setTick((t) => t + 1)
    }
  }, [key])

  return (
    <span key={tick} className={cn('inline-block tabular-nums', tick > 0 && 'animate-number-in', className)}>
      {text}
    </span>
  )
}
