export type EventTypeOption = { label: string; count: number }

export function normalizeEventType(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

// Merge case/spacing variants, retain the most common spelling, and rank by usage.
export function buildEventTypeOptions(values: readonly string[], query = ''): EventTypeOption[] {
  const groups = new Map<string, { count: number; spellings: Map<string, number> }>()
  for (const value of values) {
    const label = normalizeEventType(value)
    if (!label) continue
    const key = label.toLocaleLowerCase()
    const group = groups.get(key) ?? { count: 0, spellings: new Map<string, number>() }
    group.count += 1
    group.spellings.set(label, (group.spellings.get(label) ?? 0) + 1)
    groups.set(key, group)
  }
  const search = normalizeEventType(query).toLocaleLowerCase()
  return [...groups.values()]
    .map((group) => ({
      label: [...group.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0],
      count: group.count,
    }))
    .filter((option) => !search || option.label.toLocaleLowerCase().includes(search))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}
