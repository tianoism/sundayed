import { describe, expect, it } from 'vitest'
import { formatName, hasDuplicateName, nameKey } from './formatName'

describe('formatName', () => {
  it.each([
    ['jed', 'Jed'],
    ['angel beth', 'Angel Beth'],
    ['  maria   dela cruz ', 'Maria Dela Cruz'],
    ['JJ', 'JJ'],
    ['McDonald', 'McDonald'],
    ["o'brien", "O'brien"],
    ['ñoño', 'Ñoño'],
    ['', ''],
  ])('formats %j as %j', (input, expected) => {
    expect(formatName(input)).toBe(expected)
  })
})

describe('nameKey', () => {
  it('treats case and repeated spaces as equivalent', () => {
    expect(nameKey('  maria   dela cruz ')).toBe(nameKey('MARIA DELA CRUZ'))
  })

  it('detects duplicate names but excludes the item being edited', () => {
    const people = [{ id: 'one', name: 'Maria Dela Cruz' }, { id: 'two', name: 'Jed Santos' }]
    expect(hasDuplicateName(' maria   dela cruz ', people)).toBe(true)
    expect(hasDuplicateName(' MARIA DELA CRUZ ', people, 'one')).toBe(false)
    expect(hasDuplicateName('Jed   Santos', people, 'one')).toBe(true)
  })
})
