import { describe, expect, it } from 'vitest'
import { isNodeWithinScope } from './ministryScope'

const nodes = [
  { id: 'ministry', parent_id: null },
  { id: 'branch-a', parent_id: 'ministry' },
  { id: 'branch-b', parent_id: 'ministry' },
  { id: 'nested-branch', parent_id: 'branch-a' },
  { id: 'role-a', parent_id: 'branch-a' },
  { id: 'role-nested', parent_id: 'nested-branch' },
  { id: 'role-b', parent_id: 'branch-b' },
  { id: 'role-direct', parent_id: 'ministry' },
]

describe('isNodeWithinScope', () => {
  it('allows a selected ministry node', () => expect(isNodeWithinScope('ministry', ['ministry'], nodes)).toBe(true))
  it('allows a selected branch node', () => expect(isNodeWithinScope('branch-a', ['branch-a'], nodes)).toBe(true))
  it('allows roles under selected branches', () => expect(isNodeWithinScope('role-a', ['branch-a'], nodes)).toBe(true))
  it('allows descendant branches and roles, but excludes sibling branches', () => {
    expect(isNodeWithinScope('role-nested', ['branch-a'], nodes)).toBe(true)
    expect(isNodeWithinScope('role-b', ['branch-a'], nodes)).toBe(false)
  })
  it('allows roles directly under a selected ministry', () => expect(isNodeWithinScope('role-direct', ['ministry'], nodes)).toBe(true))
  it('does not allow a role without a node id', () => expect(isNodeWithinScope(null, ['ministry'], nodes)).toBe(false))
})
