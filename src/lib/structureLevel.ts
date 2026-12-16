import type { MinistryNode } from './types'

export type StructureLevel = 'Ministry' | 'Branch' | 'Role'

export function structureLevel(node: Pick<MinistryNode, 'parent_id' | 'tag_id'>): StructureLevel {
  if (node.parent_id === null) return 'Ministry'
  if (node.tag_id !== null) return 'Role'
  return 'Branch'
}
