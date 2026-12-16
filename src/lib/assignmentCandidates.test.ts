import { describe, expect, it } from 'vitest'
import { assignmentCandidates, overlapOptionLabel, overlappingRoles } from './assignmentCandidates'
import type { EventSlot, ScheduleImageAssignment, Volunteer, VolunteerTag } from './types'

const volunteers: Volunteer[] = [
  { id: 'active-a', church_id: 'church', name: 'Alex', active: true, contact: null, notes: null },
  { id: 'active-b', church_id: 'church', name: 'Bea', active: true, contact: null, notes: null },
  { id: 'inactive-current', church_id: 'church', name: 'Chris', active: false, contact: null, notes: null },
]
const tags: VolunteerTag[] = [{ volunteer_id: 'active-a', church_id: 'church', tag_id: 'singer' }]

describe('event assignment candidate helpers', () => {
  it('filters by tag, active status, and preserves the currently assigned inactive volunteer', () => {
    expect(assignmentCandidates(volunteers, tags, 'singer', 'inactive-current').map((item) => item.id))
      .toEqual(['active-a', 'inactive-current'])
  })

  it('returns every active volunteer for an untagged role, plus its inactive assignee', () => {
    expect(assignmentCandidates(volunteers, tags, null, 'inactive-current').map((item) => item.id))
      .toEqual(['active-a', 'active-b', 'inactive-current'])
  })

  it('labels volunteers who already hold another role in the event', () => {
    const slots: EventSlot[] = [
      { id: 'slot-1', event_id: 'event', label: 'Worship Leader', group_label: 'Singers', sort_order: 1, tag_id: 'singer', node_id: 'node-1' },
      { id: 'slot-2', event_id: 'event', label: 'Backup', group_label: 'Singers', sort_order: 2, tag_id: 'singer', node_id: 'node-2' },
    ]
    const assignments: ScheduleImageAssignment[] = [{ event_id: 'event', slot_id: 'slot-1', volunteer_id: 'active-a' }]
    const labels = overlappingRoles(assignments, slots, 'slot-2').get('active-a') ?? []
    expect(labels).toEqual(['Singers > Worship Leader'])
    expect(overlapOptionLabel('Alex', labels)).toBe('Alex (already: Singers > Worship Leader)')
  })
})
