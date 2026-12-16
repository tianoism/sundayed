import { describe, expect, it } from 'vitest'
import { structureLevel } from './structureLevel'

describe('structureLevel', () => {
  it('chooses one badge from the ministry, role, and branch rules', () => {
    expect(structureLevel({ parent_id: null, tag_id: null })).toBe('Ministry')
    expect(structureLevel({ parent_id: 'ministry', tag_id: null })).toBe('Branch')
    expect(structureLevel({ parent_id: 'branch', tag_id: 'tag' })).toBe('Role')
    // Top-level nodes stay ministries even if malformed data also has a tag.
    expect(structureLevel({ parent_id: null, tag_id: 'tag' })).toBe('Ministry')
  })
})
