import type { EventAssignmentRow } from './types'

type AssignmentMutation = {
  update: (id: string, values: { volunteer_id: string }) => Promise<EventAssignmentRow>
  insert: (values: { church_id: string; event_id: string; slot_id: string; volunteer_id: string }) => Promise<EventAssignmentRow>
  remove: (id: string) => Promise<void>
}

export async function persistAssignment(
  mutation: AssignmentMutation,
  input: { church_id: string; event_id: string; slot_id: string },
  current: EventAssignmentRow | undefined,
  volunteerId: string | null,
): Promise<EventAssignmentRow | null> {
  if (volunteerId === null) {
    if (current) await mutation.remove(current.id)
    return null
  }

  if (current) return mutation.update(current.id, { volunteer_id: volunteerId })
  return mutation.insert({ ...input, volunteer_id: volunteerId })
}
