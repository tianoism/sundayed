export function formatName(input: string): string {
  return input
    .replace(/\s+/gu, ' ')
    .trim()
    .split(' ')
    .map((word) => {
      if (!word) return ''
      const [first, ...rest] = Array.from(word)
      return `${first.toUpperCase()}${rest.join('')}`
    })
    .join(' ')
}

export function nameKey(input: string): string {
  return formatName(input).toLowerCase()
}

export type NamedEntity = { id: string; name: string }

export function hasDuplicateName<T extends NamedEntity>(input: string, items: T[], excludingId?: string): boolean {
  const key = nameKey(input)
  return Boolean(key && items.some((item) => item.id !== excludingId && nameKey(item.name) === key))
}
