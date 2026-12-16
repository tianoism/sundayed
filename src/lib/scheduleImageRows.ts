export type SplitGroupLabel = { ministryName: string; branchPath: string }

export function splitScheduleGroupLabel(groupLabel: string | null, ministryFromTree?: string, branchesFromTree = ''): SplitGroupLabel {
  const parts = (groupLabel ?? '').split(' > ').map((part) => part.trim()).filter(Boolean)
  if (!parts.length) return { ministryName: ministryFromTree || 'Other ministries', branchPath: branchesFromTree }
  if (ministryFromTree) {
    const treeParts = branchesFromTree.split(' > ').filter(Boolean)
    if (parts[0].toLocaleLowerCase() === ministryFromTree.toLocaleLowerCase()) return { ministryName: ministryFromTree, branchPath: parts.slice(1).join(' > ') }
    if (parts.length > treeParts.length) return { ministryName: ministryFromTree, branchPath: parts.slice(1).join(' > ') || branchesFromTree }
    // Older event slots store only branch names in group_label; the node path supplies ministry.
    return { ministryName: ministryFromTree, branchPath: parts.join(' > ') || branchesFromTree }
  }
  const ministryName = parts[0]
  return { ministryName, branchPath: parts.slice(1).join(' > ') }
}

export function filterRowsByBranch<T extends { branchIds: string[] }>(rows: T[], selectedBranchId: string): T[] {
  if (!selectedBranchId) return rows
  return rows.filter((row) => row.branchIds.includes(selectedBranchId))
}
