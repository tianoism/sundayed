import { describe, expect, it, vi } from 'vitest'
import { persistAssignment } from './assignmentSave'
import type { EventAssignmentRow } from './types'

const savedRow: EventAssignmentRow = {
  id: 'assignment-1',
  event_id: 'event',
  slot_id: 'slot',
  volunteer_id: 'volunteer-a',
  custom_name: null,
}

function createMutationMock() {
  return {
    update: vi.fn(async (_id: string, values: { volunteer_id: string | null; custom_name: string | null }) => ({ ...savedRow, ...values })),
    insert: vi.fn(async (values: { church_id: string; event_id: string; slot_id: string; volunteer_id: string | null; custom_name: string | null }) => ({ ...savedRow, ...values })),
    remove: vi.fn(async (_id: string) => {}),
    upsert: vi.fn(),
  }
}

describe('persistAssignment', () => {
  it('updates volunteer_id and clears custom_name by existing assignment id and never calls upsert', async () => {
    const mutation = createMutationMock()
    const current = { ...savedRow, volunteer_id: 'volunteer-old', custom_name: null }

    await persistAssignment(mutation, { church_id: 'church', event_id: 'event', slot_id: 'slot' }, current, 'volunteer-new')

    expect(mutation.update).toHaveBeenCalledWith('assignment-1', { volunteer_id: 'volunteer-new', custom_name: null })
    expect(mutation.insert).not.toHaveBeenCalled()
    expect(mutation.upsert).not.toHaveBeenCalled()
  })

  it('inserts assignment fields with custom_name null when no assignment exists and never calls upsert', async () => {
    const mutation = createMutationMock()

    await persistAssignment(mutation, { church_id: 'church', event_id: 'event', slot_id: 'slot' }, undefined, 'volunteer-new')

    expect(mutation.insert).toHaveBeenCalledWith({
      church_id: 'church',
      event_id: 'event',
      slot_id: 'slot',
      volunteer_id: 'volunteer-new',
      custom_name: null,
    })
    expect(mutation.update).not.toHaveBeenCalled()
    expect(mutation.upsert).not.toHaveBeenCalled()
  })

  it('inserts a guest assignment with volunteer_id null and trimmed custom_name', async () => {
    const mutation = createMutationMock()

    await persistAssignment(mutation, { church_id: 'church', event_id: 'event', slot_id: 'slot' }, undefined, null, '  Ptr. Juan Dela Cruz  ')

    expect(mutation.insert).toHaveBeenCalledWith({
      church_id: 'church',
      event_id: 'event',
      slot_id: 'slot',
      volunteer_id: null,
      custom_name: 'Ptr. Juan Dela Cruz',
    })
    expect(mutation.update).not.toHaveBeenCalled()
    expect(mutation.upsert).not.toHaveBeenCalled()
  })

  it('deletes by assignment id when unassigning', async () => {
    const mutation = createMutationMock()

    await persistAssignment(mutation, { church_id: 'church', event_id: 'event', slot_id: 'slot' }, savedRow, null, null)

    expect(mutation.remove).toHaveBeenCalledWith('assignment-1')
    expect(mutation.upsert).not.toHaveBeenCalled()
  })
})
