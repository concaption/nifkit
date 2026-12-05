/** Options whose label or description contains the query, case-insensitive (Select's search field). */
export function filterSelectOptions<T extends { label: string; description?: string }>(options: T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return options
  return options.filter((o) => o.label.toLowerCase().includes(q) || (o.description ?? '').toLowerCase().includes(q))
}
