import type { MinistryNode } from './types'

// Preserve the user's current tree view across data refreshes and prune deleted nodes.
export function reconcileExpandedNodes(expanded: ReadonlySet<string>, nodes: readonly MinistryNode[]): Set<string> {
  const available = expandableNodeIds(nodes)
  return new Set([...expanded].filter((id) => available.has(id)))
}

export function expandableNodeIds(nodes: readonly MinistryNode[]): Set<string> {
  const parents = new Set(nodes.map((node) => node.parent_id).filter((id): id is string => Boolean(id)))
  return new Set(nodes.filter((node) => parents.has(node.id)).map((node) => node.id))
}
