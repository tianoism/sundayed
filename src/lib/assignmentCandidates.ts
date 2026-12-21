import type { EventSlot, ScheduleImageAssignment, Volunteer, VolunteerTag } from './types'

export function assignmentCandidates(volunteers: Volunteer[], volunteerTags: VolunteerTag[], tagId: string | null, currentVolunteerId: string | null) {
  const taggedVolunteerIds = new Set(volunteerTags.filter((item) => !tagId || item.tag_id === tagId).map((item) => item.volunteer_id))
  return volunteers
    .filter((volunteer) => (volunteer.active && (!tagId || taggedVolunteerIds.has(volunteer.id))) || volunteer.id === currentVolunteerId)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

export function overlappingRoles(
  assignments: ScheduleImageAssignment[],
  slots: EventSlot[],
  currentSlotId: string,
) {
  const slotById = new Map(slots.map((slot) => [slot.id, slot]))
  const result = new Map<string, string[]>()
  for (const assignment of assignments) {
    if (assignment.slot_id === currentSlotId || !assignment.volunteer_id) continue
    const slot = slotById.get(assignment.slot_id)
    if (!slot) continue
    const labels = result.get(assignment.volunteer_id) ?? []
    labels.push([slot.group_label, slot.label].filter(Boolean).join(' > '))
    result.set(assignment.volunteer_id, labels)
  }
  return result
}

export function overlapOptionLabel(name: string, existingRoles: string[]) {
  return existingRoles.length ? `${name} (already: ${existingRoles.join('; ')})` : name
}
