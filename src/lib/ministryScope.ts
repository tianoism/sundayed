export type ScopeNode = { id: string; parent_id: string | null }

// A selected node grants access to itself and every descendant beneath it.
export function isNodeWithinScope(nodeId: string | null, selectedNodeIds: readonly string[], nodes: readonly ScopeNode[]): boolean {
  if (!nodeId) return false
  const byId = new Map(nodes.map((node) => [node.id, node]))
  let current = byId.get(nodeId)
  const seen = new Set<string>()
  while (current && !seen.has(current.id)) {
    if (selectedNodeIds.includes(current.id)) return true
    seen.add(current.id)
    current = current.parent_id ? byId.get(current.parent_id) : undefined
  }
  return false
}
