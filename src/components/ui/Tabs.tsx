'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

interface Tab {
 id: string
 label: string
 count?: number
 icon?: React.ReactNode
}

interface TabsProps {
 tabs: Tab[]
 activeTab: string
 onChange: (tabId: string) => void
 className?: string
 /** Accessible name of the tab strip; pass a translated one (defaults to the English "Tabs"). */
 'aria-label'?: string
}

export function Tabs({ tabs, activeTab, onChange, className, 'aria-label': ariaLabel = 'Tabs' }: TabsProps) {
 const navRef = useRef<HTMLElement>(null)
 const [bar, setBar] = useState<{ x: number; w: number } | null>(null)
 const [ready, setReady] = useState(false)

 // One underline slides between tabs instead of each tab drawing its own,
 // so a switch reads as movement. Positioned from the DOM (labels, icons and
 // counts set each tab's width) and re-measured when the strip resizes.
 useLayoutEffect(() => {
 const nav = navRef.current
 if (!nav) return
 const place = () => {
 const active = nav.querySelector<HTMLElement>('[aria-selected="true"]')
 if (active) setBar({ x: active.offsetLeft, w: active.offsetWidth })
 }
 place()
 // A strip wider than the screen (Settings on a phone) keeps the active tab
 // in view instead of leaving it scrolled off the edge (2026-11-16).
 const active = nav.querySelector<HTMLElement>('[aria-selected="true"]')
 if (active && nav.scrollWidth > nav.clientWidth) {
 const left = active.offsetLeft - 16
 const right = active.offsetLeft + active.offsetWidth + 16
 if (left < nav.scrollLeft) nav.scrollLeft = left
 else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth
 }
 const raf = requestAnimationFrame(() => setReady(true))
 const ro = new ResizeObserver(place)
 ro.observe(nav)
 return () => {
 cancelAnimationFrame(raf)
 ro.disconnect()
 }
 }, [activeTab, tabs])

 return (
 <div className={cn('border-b border-border', className)}>
 <nav ref={navRef} role="tablist" className="relative flex gap-1 -mb-px overflow-x-auto scrollbar-hide" aria-label={ariaLabel}>
 {tabs.map((tab) => {
 const isActive = tab.id === activeTab
 return (
 <button
 key={tab.id}
 type="button"
 role="tab"
 aria-selected={isActive}
 onClick={() => { if (!isActive) onChange(tab.id) }}
 className={cn(
 'flex items-center gap-2 px-3 md:px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0',
 // The sliding bar draws the active underline once measured; until
 // then the tab draws its own so the strip is never unmarked.
 isActive
 ? cn('text-text-primary', bar ? 'border-transparent' : 'border-brand-primary')
 : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
 )}
 >
 {tab.icon}
 {tab.label}
 {tab.count !== undefined && (
 <span
 className={cn(
 'px-2 py-0.5 text-xs rounded-full tabular-nums transition-colors',
 isActive
 ? 'bg-brand-primary/10 text-brand-primary-ink font-medium'
 : 'bg-surface-elevated text-text-secondary'
 )}
 >
 {tab.count.toLocaleString()}
 </span>
 )}
 </button>
 )
 })}
 {bar && (
 <span
 aria-hidden="true"
 className={cn(
 'pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-brand-primary',
 ready && 'motion-safe:transition-[transform,width] motion-safe:duration-[240ms] motion-safe:ease-out-quint'
 )}
 style={{ width: bar.w, transform: `translateX(${bar.x}px)` }}
 />
 )}
 </nav>
 </div>
 )
}
