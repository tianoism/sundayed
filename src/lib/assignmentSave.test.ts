import { describe, expect, it, vi } from 'vitest'
import { persistAssignment } from './assignmentSave'
import type { EventAssignmentRow } from './types'

const savedRow: EventAssignmentRow = { id: 'assignment-1', event_id: 'event', slot_id: 'slot', volunteer_id: 'volunteer-a' }

function createMutationMock() {
  return {
    update: vi.fn(async (_id: string, values: { volunteer_id: string }) => ({ ...savedRow, ...values })),
    insert: vi.fn(async (values: { church_id: string; event_id: string; slot_id: string; volunteer_id: string }) => ({ ...savedRow, ...values })),
    remove: vi.fn(async (_id: string) => {}),
    upsert: vi.fn(),
  }
}

describe('persistAssignment', () => {
  it('updates only volunteer_id by the existing assignment id and never calls upsert', async () => {
    const mutation = createMutationMock()
    const current = { ...savedRow, volunteer_id: 'volunteer-old' }

    await persistAssignment(mutation, { church_id: 'church', event_id: 'event', slot_id: 'slot' }, current, 'volunteer-new')

    expect(mutation.update).toHaveBeenCalledWith('assignment-1', { volunteer_id: 'volunteer-new' })
    expect(mutation.insert).not.toHaveBeenCalled()
    expect(mutation.upsert).not.toHaveBeenCalled()
  })

  it('inserts the four allowed assignment fields when no assignment exists and never calls upsert', async () => {
    const mutation = createMutationMock()

    await persistAssignment(mutation, { church_id: 'church', event_id: 'event', slot_id: 'slot' }, undefined, 'volunteer-new')

    expect(mutation.insert).toHaveBeenCalledWith({ church_id: 'church', event_id: 'event', slot_id: 'slot', volunteer_id: 'volunteer-new' })
    expect(mutation.update).not.toHaveBeenCalled()
    expect(mutation.upsert).not.toHaveBeenCalled()
  })

  it('deletes by assignment id when unassigning', async () => {
    const mutation = createMutationMock()

    await persistAssignment(mutation, { church_id: 'church', event_id: 'event', slot_id: 'slot' }, savedRow, null)

    expect(mutation.remove).toHaveBeenCalledWith('assignment-1')
    expect(mutation.upsert).not.toHaveBeenCalled()
  })
})
