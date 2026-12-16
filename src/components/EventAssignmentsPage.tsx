import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { addEventRole, addMissingEventRoles, loadAssignmentPageData, previewMissingEventRoles, removeEventRole, setSlotAssignment } from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import { assignmentCandidates, overlapOptionLabel, overlappingRoles } from '../lib/assignmentCandidates'
import type { EventSlot, MinistryNode, ScheduleImageAssignment, Volunteer } from '../lib/types'

type PageData = Awaited<ReturnType<typeof loadAssignmentPageData>>

export default function EventAssignmentsPage() {
  const { id = '' } = useParams()
  const { church, membership, role } = useAuth()
  const isAdmin = role === 'admin'
  const [searchParams] = useSearchParams()
  const [data, setData] = useState<PageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [rowState, setRowState] = useState<Record<string, { saving: boolean; message: string; error: string; search: string }>>({})
  const [addRoleOpen, setAddRoleOpen] = useState(false)
  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [missingRoles, setMissingRoles] = useState<Array<Pick<EventSlot, 'event_id' | 'node_id' | 'label' | 'tag_id' | 'sort_order' | 'group_label'>> | null>(null)
  const [pageActionError, setPageActionError] = useState('')
  const [busyAction, setBusyAction] = useState(false)
  const [removeRoleId, setRemoveRoleId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!church || !id) return
    setLoading(true)
    setLoadError('')
    try {
      const next = await loadAssignmentPageData(church.id, id, membership?.id ?? null)
      setData(next)
      setRowState((current) => Object.fromEntries(Object.entries(current).map(([slotId, value]) => [slotId, { ...value, error: '' }])) )
      if (!next.slots.length) console.warn('[Sundayed] Assignment page loaded 0 roles')
      if (!next.assignments.length) console.warn('[Sundayed] Assignment page loaded 0 assignments')
      if (!next.volunteers.some((volunteer) => volunteer.active)) console.warn('[Sundayed] Assignment page loaded 0 active volunteers')
      const totalCandidates = next.slots.reduce((total, slot) => total + assignmentCandidates(next.volunteers, next.volunteerTags, slot.tag_id, next.assignments.find((item) => item.slot_id === slot.id)?.volunteer_id ?? null).length, 0)
      if (next.slots.length && !totalCandidates) console.warn(`[Sundayed] Assignment page loaded 0 candidates across ${next.slots.length} roles`)
    } catch (error) {
      setLoadError(errorMessage(error))
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [church, id, membership?.id])

  useEffect(() => { void refresh() }, [refresh])

  const nodeById = useMemo(() => new Map(data?.nodes.map((node) => [node.id, node]) ?? []), [data?.nodes])
  const currentBySlot = useMemo(() => new Map(data?.assignments.map((assignment) => [assignment.slot_id, assignment]) ?? []), [data?.assignments])
  const volunteerById = useMemo(() => new Map(data?.volunteers.map((volunteer) => [volunteer.id, volunteer]) ?? []), [data?.volunteers])
  const canEdit = useCallback((slot: EventSlot) => isAdmin || isNodeWithinMinistries(slot.node_id, data?.ministryNodeIds ?? [], nodeById), [data?.ministryNodeIds, isAdmin, nodeById])
  const groups = useMemo(() => groupSlots(data?.slots ?? [], nodeById), [data?.slots, nodeById])
  const filledCount = currentBySlot.size
  const overlaps = useMemo(() => data ? getOverlapSummary(data.assignments, data.slots, volunteerById) : [], [data, volunteerById])
  const availableNodes = useMemo(() => {
    if (!data) return []
    const present = new Set(data.slots.map((slot) => slot.node_id).filter((nodeId): nodeId is string => Boolean(nodeId)))
    return data.nodes.filter((node) => node.tag_id && !present.has(node.id) && canEdit({ id: '', event_id: id, label: node.name, group_label: null, sort_order: node.sort_order, tag_id: node.tag_id, node_id: node.id }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [canEdit, data, id])
  const canEditStructure = Boolean(data && (isAdmin || data.nodes.some((node) => node.tag_id && isNodeWithinMinistries(node.id, data.ministryNodeIds, nodeById))))

  useEffect(() => {
    const target = searchParams.get('role')
    if (!target || !data || loading) return
    requestAnimationFrame(() => document.getElementById(`event-role-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }, [data, loading, searchParams])

  async function saveAssignment(slot: EventSlot, volunteerId: string | null) {
    if (!data || !church) return
    setRowState((current) => ({ ...current, [slot.id]: { ...(current[slot.id] ?? { search: '' }), saving: true, message: 'Saving…', error: '' } }))
    try {
      await setSlotAssignment(church.id, data.event.id, slot.id, volunteerId)
      await refresh()
      setRowState((current) => ({ ...current, [slot.id]: { ...(current[slot.id] ?? { search: '' }), saving: false, message: 'Saved', error: '' } }))
      window.setTimeout(() => setRowState((current) => current[slot.id]?.message === 'Saved' ? { ...current, [slot.id]: { ...current[slot.id], message: '', saving: false } } : current), 1800)
    } catch (saveError) {
      await refresh()
      const message = assignmentErrorMessage(saveError)
      setRowState((current) => ({ ...current, [slot.id]: { ...(current[slot.id] ?? { search: '' }), saving: false, message: '', error: message } }))
    }
  }

  async function showMissingRoles() {
    if (!church || !data) return
    setPageActionError('')
    setBusyAction(true)
    try { setMissingRoles(await previewMissingEventRoles(church.id, data.event.id)) }
    catch (error) { setPageActionError(errorMessage(error)); await refresh() }
    finally { setBusyAction(false) }
  }

  async function confirmMissingRoles() {
    if (!church || !data) return
    setBusyAction(true)
    setPageActionError('')
    try { await addMissingEventRoles(church.id, data.event.id); setMissingRoles(null); await refresh() }
    catch (error) { setPageActionError(errorMessage(error)); await refresh() }
    finally { setBusyAction(false) }
  }

  async function confirmRemove(slot: EventSlot) {
    if (!church || !data) return
    setBusyAction(true)
    setPageActionError('')
    try { await removeEventRole(church.id, data.event.id, slot); setRemoveRoleId(null); await refresh() }
    catch (error) { setPageActionError(errorMessage(error)); await refresh() }
    finally { setBusyAction(false) }
  }

  async function submitAddRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!church || !data || !selectedNodeId) return
    setBusyAction(true)
    setPageActionError('')
    try { await addEventRole(church.id, data.event.id, selectedNodeId); setSelectedNodeId(''); setAddRoleOpen(false); await refresh() }
    catch (error) { setPageActionError(errorMessage(error)); await refresh() }
    finally { setBusyAction(false) }
  }

  const month = data ? data.event.event_date.slice(0, 7) : searchParams.get('month') ?? ''
  const returnToCalendar = `/schedule${month ? `?month=${month}` : ''}`

  if (loading && !data) return <section className="assignment-page"><div className="assignment-loading"><span className="loading-spinner" aria-hidden="true" /> Loading event assignments…</div></section>
  if (loadError) return <section className="assignment-page"><Link className="text-link assignment-back" to={returnToCalendar}>← Back to calendar</Link><div className="message error" role="alert">{loadError}</div><button className="primary-button" type="button" onClick={() => void refresh()} disabled={loading}>Retry</button></section>
  if (!data) return null

  return <section className="assignment-page">
    <Link className="text-link assignment-back" to={returnToCalendar}>← Back to {formatMonth(data.event.event_date)}</Link>
    <header className="assignment-heading">
      <div><p className="eyebrow">EVENT ASSIGNMENTS</p><h1>{data.event.title}</h1><p>{formatLongDate(data.event.event_date)} · {data.event.start_time ? formatTime(data.event.start_time) : 'No start time'} · {data.event.allow_overlap ? 'Overlap allowed' : 'No overlap'}</p></div>
      <span className="assignment-filled-count">{filledCount} of {data.slots.length} roles filled</span>
    </header>
    {data.event.allow_overlap && overlaps.length > 0 && <section className="assignment-overlap-summary" aria-label="Volunteers assigned to multiple roles"><h2>Overlapping assignments</h2><ul>{overlaps.map(({ volunteer, roleLabels }) => <li key={volunteer.id}><strong>{volunteer.name}</strong><span>{roleLabels.join(' · ')}</span></li>)}</ul></section>}
    {loadError && <div className="message error" role="alert">{loadError}<button type="button" onClick={() => void refresh()}>Retry</button></div>}
    {pageActionError && <div className="message error" role="alert">{pageActionError}</div>}
    {data.slots.length === 0 ? <div className="assignment-empty"><h2>This event has no roles yet.</h2><p>The ministry structure had no roles when this event was created.</p>{isAdmin && <button className="primary-button" type="button" onClick={() => void showMissingRoles()} disabled={busyAction}>Add missing roles from structure</button>}{isAdmin && missingRoles && <MissingRolesPreview roles={missingRoles} busy={busyAction} onCancel={() => setMissingRoles(null)} onConfirm={() => void confirmMissingRoles()} />}</div> : <>
      {(data.slots.some(canEdit) || canEditStructure) && <div className="assignment-toolbar"><button className="secondary-button" type="button" onClick={() => setAddRoleOpen((open) => !open)} disabled={!availableNodes.length || busyAction}>+ Add role</button>{isAdmin && <button className="secondary-button" type="button" onClick={() => void showMissingRoles()} disabled={busyAction}>Add missing roles from structure</button>}</div>}
      {addRoleOpen && <form className="assignment-inline-form" onSubmit={(event) => void submitAddRole(event)}><label htmlFor="add-event-role">Choose a tagged role from Structure</label><select id="add-event-role" value={selectedNodeId} onChange={(event) => setSelectedNodeId(event.target.value)} required><option value="">Select a role…</option>{availableNodes.map((node) => <option key={node.id} value={node.id}>{nodePath(node.id, nodeById).join(' > ')}</option>)}</select><button className="primary-button" type="submit" disabled={busyAction || !selectedNodeId}>{busyAction ? 'Adding…' : 'Add role'}</button><button className="cancel-button" type="button" onClick={() => setAddRoleOpen(false)}>Cancel</button>{!availableNodes.length && <p>No unlisted tagged roles are available in your assigned ministries.</p>}</form>}
      {isAdmin && missingRoles && <MissingRolesPreview roles={missingRoles} busy={busyAction} onCancel={() => setMissingRoles(null)} onConfirm={() => void confirmMissingRoles()} />}
      <div className="assignment-ministry-list">{groups.map((group) => <section className="assignment-ministry-card" key={group.id}>
        <header><p className="eyebrow">MINISTRY</p><h2>{group.name}</h2></header>
        {group.branches.map((branch) => <div className="assignment-branch" key={branch.name}>
          <h3>{branch.name}</h3>
          <div className="assignment-roles">{branch.roles.map((slot) => <AssignmentRole key={slot.id} slot={slot} data={data} editable={canEdit(slot)} rowState={rowState[slot.id]} onSearch={(value) => setRowState((current) => ({ ...current, [slot.id]: { ...(current[slot.id] ?? { saving: false, message: '', error: '' }), search: value } }))} onSave={(value) => void saveAssignment(slot, value)} onRemove={() => setRemoveRoleId(slot.id)} removing={removeRoleId === slot.id} removingBusy={busyAction} onConfirmRemove={() => void confirmRemove(slot)} onCancelRemove={() => setRemoveRoleId(null)} />)}</div>
        </div>)}
      </section>)}</div>
    </>}
  </section>
}

function AssignmentRole({ slot, data, editable, rowState, onSearch, onSave, onRemove, removing, removingBusy, onConfirmRemove, onCancelRemove }: {
  slot: EventSlot; data: PageData; editable: boolean; rowState?: { saving: boolean; message: string; error: string; search: string }; onSearch: (value: string) => void; onSave: (volunteerId: string | null) => void; onRemove: () => void; removing: boolean; removingBusy: boolean; onConfirmRemove: () => void; onCancelRemove: () => void
}) {
  const assignment = data.assignments.find((item) => item.slot_id === slot.id)
  const current = assignment ? data.volunteers.find((volunteer) => volunteer.id === assignment.volunteer_id) : undefined
  const tagName = data.tags.find((tag) => tag.id === slot.tag_id)?.name ?? 'unknown tag'
  const candidates = assignmentCandidates(data.volunteers, data.volunteerTags, slot.tag_id, assignment?.volunteer_id ?? null)
  const collisions = overlappingRoles(data.assignments, data.slots, slot.id)
  const query = rowState?.search ?? ''
  const shown = candidates.filter((volunteer) => volunteer.id === assignment?.volunteer_id || volunteer.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const currentCollision = assignment ? collisions.get(assignment.volunteer_id) ?? [] : []

  return <article className="assignment-role-row" id={`event-role-${slot.id}`}>
    <div className="assignment-role-info"><strong>{slot.label}</strong>{slot.tag_id ? <span>{tagName}</span> : <span className="assignment-no-tag"><Link to="/structure">This role has no tag. Set one on the Structure page.</Link></span>}</div>
    {editable ? <div className="assignment-role-control">
      <label className="visually-hidden" htmlFor={`search-${slot.id}`}>Search volunteers for {slot.label}</label><input id={`search-${slot.id}`} type="search" placeholder="Search volunteers" value={query} onChange={(event) => onSearch(event.target.value)} />
      <label className="visually-hidden" htmlFor={`volunteer-${slot.id}`}>Assign volunteer to {slot.label}</label>
      <select id={`volunteer-${slot.id}`} value={assignment?.volunteer_id ?? ''} disabled={rowState?.saving || (!candidates.length)} onChange={(event) => onSave(event.target.value || null)}>
        <option value="">{!slot.tag_id ? candidates.length ? 'Choose an active volunteer (no tag filter)' : 'No active volunteers available' : candidates.length ? 'Choose a volunteer…' : `No active volunteers have the tag ${tagName}`}</option>
        {shown.map((volunteer) => {
          const occupiedRoles = collisions.get(volunteer.id) ?? []
          return <option key={volunteer.id} value={volunteer.id} disabled={!data.event.allow_overlap && occupiedRoles.length > 0 && volunteer.id !== assignment?.volunteer_id}>{overlapOptionLabel(volunteer.name, occupiedRoles)}</option>
        })}
      </select>
      {slot.tag_id && candidates.length === 0 && <p className="assignment-empty-candidates">No active volunteers have the tag {tagName}. <Link to="/volunteers">Open Volunteers</Link></p>}
      {!slot.tag_id && candidates.length === 0 && <p className="assignment-empty-candidates">This role has no tag. Set one on the <Link to="/structure">Structure page</Link>.</p>}
      {!slot.tag_id && candidates.length > 0 && <p className="assignment-empty-candidates">All active volunteers are listed because this role has no tag. <Link to="/structure">Set a tag on Structure</Link></p>}
      {currentCollision.length > 0 && data.event.allow_overlap && <span className="assignment-overlap-warning" title={`Also assigned to: ${currentCollision.join('; ')}`} aria-label={`Overlap warning: ${currentCollision.join('; ')}`}>⚠ Assigned to another role</span>}
      <div className="assignment-save-state" aria-live="polite">{rowState?.saving && 'Saving…'}{!rowState?.saving && rowState?.message}{rowState?.error && <span role="alert">{rowState.error}</span>}</div>
      {assignment && <button className="small-action remove-action" type="button" onClick={() => onSave(null)} disabled={rowState?.saving}>Unassign</button>}
      {assignment && <button className="small-action" type="button" onClick={onRemove} disabled={rowState?.saving || removingBusy}>Remove role</button>}
      {removing && <div className="assignment-role-confirm"><p>Remove “{slot.label}” from this event? Its assignment will also be removed.</p><button className="danger-button" type="button" onClick={onConfirmRemove} disabled={removingBusy}>Remove role</button><button className="cancel-button" type="button" onClick={onCancelRemove} disabled={removingBusy}>Cancel</button></div>}
    </div> : <p className="assignment-readonly">{current?.name ?? 'Unassigned'} <span>Read-only — this role is outside your assigned ministries.</span></p>}
  </article>
}

function MissingRolesPreview({ roles, busy, onCancel, onConfirm }: { roles: Array<Pick<EventSlot, 'event_id' | 'node_id' | 'label' | 'tag_id' | 'sort_order' | 'group_label'>>; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  return <section className="missing-roles-preview"><h3>{roles.length ? `Add ${roles.length} missing ${roles.length === 1 ? 'role' : 'roles'}?` : 'No tagged structure roles are missing from this event.'}</h3>{roles.length > 0 && <ul>{roles.map((role) => <li key={role.node_id}>{[role.group_label, role.label].filter(Boolean).join(' > ')}</li>)}</ul>}<div>{roles.length > 0 && <button className="primary-button" type="button" onClick={onConfirm} disabled={busy}>{busy ? 'Adding…' : 'Confirm add'}</button>}<button className="cancel-button" type="button" onClick={onCancel} disabled={busy}>Close</button></div></section>
}

function isNodeWithinMinistries(nodeId: string | null, ministryIds: string[], byId: Map<string, MinistryNode>) {
  let node = nodeId ? byId.get(nodeId) : undefined
  const visited = new Set<string>()
  while (node && !visited.has(node.id)) {
    if (ministryIds.includes(node.id)) return true
    visited.add(node.id)
    node = node.parent_id ? byId.get(node.parent_id) : undefined
  }
  return false
}

function nodePath(nodeId: string, byId: Map<string, MinistryNode>) {
  const path: string[] = []
  let current = byId.get(nodeId)
  while (current) {
    path.unshift(current.name)
    current = current.parent_id ? byId.get(current.parent_id) : undefined
  }
  return path
}

function groupSlots(slots: EventSlot[], byId: Map<string, MinistryNode>) {
  const ministries = new Map<string, { id: string; name: string; branches: Map<string, EventSlot[]> }>()
  for (const slot of [...slots].sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label))) {
    const path = slot.node_id ? nodePath(slot.node_id, byId) : []
    const root = path[0] ?? slot.group_label?.split(' > ')[0] ?? 'Other ministries'
    const ministryId = slot.node_id ? path[0] : root
    const group = ministries.get(ministryId) ?? { id: ministryId, name: root, branches: new Map<string, EventSlot[]>() }
    const groupParts = slot.group_label?.split(' > ') ?? []
    const groupBranch = groupParts[0] === root ? groupParts.slice(1).join(' > ') : groupParts.join(' > ')
    const branch = groupBranch || (path.length > 2 ? path.slice(1, -1).join(' > ') : '') || 'Roles'
    const values = group.branches.get(branch) ?? []
    values.push(slot)
    group.branches.set(branch, values)
    ministries.set(ministryId, group)
  }
  return [...ministries.values()].sort((a, b) => a.name.localeCompare(b.name)).map((group) => ({ id: group.id, name: group.name, branches: [...group.branches].map(([name, roles]) => ({ name, roles })) }))
}

function getOverlapSummary(assignments: ScheduleImageAssignment[], slots: EventSlot[], volunteers: Map<string, Volunteer>) {
  const slotById = new Map(slots.map((slot) => [slot.id, slot]))
  const rolesByVolunteer = new Map<string, string[]>()
  for (const assignment of assignments) {
    const slot = slotById.get(assignment.slot_id)
    if (!slot) continue
    const roleLabels = rolesByVolunteer.get(assignment.volunteer_id) ?? []
    roleLabels.push([slot.group_label, slot.label].filter(Boolean).join(' > '))
    rolesByVolunteer.set(assignment.volunteer_id, roleLabels)
  }
  return [...rolesByVolunteer].filter(([, labels]) => labels.length > 1).map(([volunteerId, roleLabels]) => ({ volunteer: volunteers.get(volunteerId) ?? { id: volunteerId, name: 'Assigned volunteer', active: false, church_id: '', contact: null, notes: null }, roleLabels }))
}

function assignmentErrorMessage(error: unknown) {
  const value = error as { code?: string; message?: string }
  const detail = value?.message || errorMessage(error)
  if (value?.code === '23514') return `This volunteer does not have the role’s tag. ${detail}`
  if (value?.code === '23P01') return `This volunteer already has another role in this event, and the event’s overlap rule rejected the assignment. ${detail}`
  if (value?.code === '23505') return `This role was just filled by someone else. The latest data has been reloaded. ${detail}`
  return detail
}

function formatLongDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(year, month - 1, day))
}

function formatMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1))
}

function formatTime(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, hours, minutes))
}
