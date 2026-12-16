import { describe, expect, it } from 'vitest'
import { buildEventTypeOptions } from './eventTypes'

describe('buildEventTypeOptions', () => {
  it('merges capitalization and whitespace variants and shows the common spelling', () => {
    expect(buildEventTypeOptions([' Sunday Service ', 'SUNDAY   SERVICE', 'Sunday Service', 'Youth Service'])).toEqual([
      { label: 'Sunday Service', count: 3 },
      { label: 'Youth Service', count: 1 },
    ])
  })

  it('orders types by frequency', () => {
    expect(buildEventTypeOptions(['Youth', 'Sunday', 'Sunday']).map((option) => option.label)).toEqual(['Sunday', 'Youth'])
  })

  it('filters options by an empty or typed query', () => {
    expect(buildEventTypeOptions(['Youth', 'Sunday'], '')).toHaveLength(2)
    expect(buildEventTypeOptions(['Youth', 'Sunday'], '  yOu ')).toEqual([{ label: 'Youth', count: 1 }])
    expect(buildEventTypeOptions([], '')).toEqual([])
  })
})
