import type { EventAssignmentRow } from './types'

type AssignmentMutation = {
  update: (id: string, values: { volunteer_id: string | null; custom_name: string | null }) => Promise<EventAssignmentRow>
  insert: (values: { church_id: string; event_id: string; slot_id: string; volunteer_id: string | null; custom_name: string | null }) => Promise<EventAssignmentRow>
  remove: (id: string) => Promise<void>
}

export async function persistAssignment(
  mutation: AssignmentMutation,
  input: { church_id: string; event_id: string; slot_id: string },
  current: EventAssignmentRow | undefined,
  volunteerId: string | null,
  customName: string | null = null,
): Promise<EventAssignmentRow | null> {
  const cleanGuest = customName?.trim() || null
  const nextVolunteerId = cleanGuest ? null : (volunteerId || null)

  if (!nextVolunteerId && !cleanGuest) {
    if (current) await mutation.remove(current.id)
    return null
  }

  const values = { volunteer_id: nextVolunteerId, custom_name: cleanGuest }
  if (current) return mutation.update(current.id, values)
  return mutation.insert({ ...input, ...values })
}
