import { describe, expect, it } from 'vitest'
import { reconcileExpandedNodes } from './structureExpansion'
import type { MinistryNode } from './types'

const nodes = [
  { id: 'ministry', parent_id: null },
  { id: 'branch', parent_id: 'ministry' },
  { id: 'role', parent_id: 'branch', tag_id: 'tag' },
] as MinistryNode[]

describe('structure expanded state', () => {
  it('keeps expanded nodes and collapsed nodes collapsed after reload', () => {
    expect(reconcileExpandedNodes(new Set(['ministry']), nodes)).toEqual(new Set(['ministry']))
    expect(reconcileExpandedNodes(new Set(), nodes)).toEqual(new Set())
  })

  it('removes deleted ids and does not expand a parent when a child is added', () => {
    const afterDelete = nodes.filter((node) => node.id !== 'branch' && node.id !== 'role')
    expect(reconcileExpandedNodes(new Set(['ministry', 'branch']), afterDelete)).toEqual(new Set())

    const afterAdd = [...nodes, { ...nodes[1], id: 'new-branch', parent_id: 'ministry' }]
    expect(reconcileExpandedNodes(new Set(), afterAdd)).toEqual(new Set())
  })
})
