import { describe, expect, it } from 'vitest'
import { filterRowsByBranch, splitScheduleGroupLabel } from './scheduleImageRows'

describe('schedule image grouping', () => {
  it('splits a ministry and branch from a full saved group_label', () => {
    expect(splitScheduleGroupLabel('Worship Team > Singers')).toEqual({ ministryName: 'Worship Team', branchPath: 'Singers' })
  })

  it('keeps roles directly under a ministry out of a branch heading', () => {
    expect(splitScheduleGroupLabel(null, 'Worship Team', '')).toEqual({ ministryName: 'Worship Team', branchPath: '' })
  })

  it('keeps nested branch paths and supports legacy branch-only labels', () => {
    expect(splitScheduleGroupLabel('Worship Team > Musicians > Lead', 'Worship Team', 'Musicians > Lead')).toEqual({ ministryName: 'Worship Team', branchPath: 'Musicians > Lead' })
    expect(splitScheduleGroupLabel('Musicians > Lead', 'Worship Team', 'Musicians > Lead')).toEqual({ ministryName: 'Worship Team', branchPath: 'Musicians > Lead' })
  })

  it('filters the selected branch and all of its descendants', () => {
    const rows = [
      { key: 'direct', branchIds: [] },
      { key: 'singer', branchIds: ['worship', 'singers'] },
      { key: 'lead', branchIds: ['worship', 'musicians', 'lead'] },
      { key: 'media', branchIds: ['media'] },
    ]
    expect(filterRowsByBranch(rows, 'musicians').map((row) => row.key)).toEqual(['lead'])
    expect(filterRowsByBranch(rows, 'worship').map((row) => row.key)).toEqual(['singer', 'lead'])
  })
})
