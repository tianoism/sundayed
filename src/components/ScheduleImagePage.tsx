import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { loadScheduleImageData } from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import { drawScheduleImage, waitForScheduleFonts, type ScheduleImageModel } from '../lib/scheduleImage'
import { filterRowsByBranch, splitScheduleGroupLabel } from '../lib/scheduleImageRows'
import type { EventSlot, ScheduleImageData, ScheduleImageEvent } from '../lib/types'
import { DirectionalIcon, StandardIcon } from './ui'

type ViewMode = 'all' | 'ministry' | 'branch' | 'event'
type ImageRow = {
  key: string
  ministryId: string | null
  ministryName: string
  ministryOrder: number[]
  sortOrder: number[]
  branchPath: string
  branchIds: string[]
  label: string
}
type BranchOption = { id: string; label: string; sortOrder: number[] }

export default function ScheduleImagePage() {
  const { church } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const today = todayParts()
  const month = parseMonth(searchParams.get('month')) ?? { year: today.year, month: today.month }
  const monthKey = `${month.year}-${String(month.month).padStart(2, '0')}`
  const monthStart = `${monthKey}-01`
  const monthEnd = `${monthKey}-${String(daysInMonth(month.year, month.month)).padStart(2, '0')}`
  const [data, setData] = useState<ScheduleImageData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<ViewMode>('all')
  const [ministryId, setMinistryId] = useState('')
  const [branchId, setBranchId] = useState('')
  const [eventId, setEventId] = useState('')
  const [hideEventsWithoutAssignments, setHideEventsWithoutAssignments] = useState(true)
  const [hideRowsWithoutAssignments, setHideRowsWithoutAssignments] = useState(false)

  const load = useCallback(async () => {
    if (!church) return
    setLoading(true)
    setError('')
    try {
      setData(await loadScheduleImageData(church.id, monthStart, monthEnd))
    } catch (loadError) {
      setError(errorMessage(loadError))
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [church, monthStart, monthEnd])

  useEffect(() => {
    void load()
  }, [load])

  const sortedEvents = useMemo(() => [...(data?.events ?? [])].sort(compareEvents), [data?.events])
  const assignmentNames = useMemo(() => {
    const names = new Map((data?.volunteers ?? []).map((volunteer) => [volunteer.id, volunteer.name]))
    const bySlot = new Map<string, string[]>()
    for (const assignment of data?.assignments ?? []) {
      const list = bySlot.get(assignment.slot_id) ?? []
      const label = assignment.volunteer_id
        ? (names.get(assignment.volunteer_id) ?? 'Assigned')
        : (assignment.custom_name?.trim() || 'Guest')
      list.push(label)
      bySlot.set(assignment.slot_id, list)
    }
    return bySlot
  }, [data])
  const assignedEvents = useMemo(() => new Set((data?.assignments ?? []).map((assignment) => assignment.event_id)), [data?.assignments])
  const monthMinistries = useMemo(() => topLevelMinistries(data?.ministryNodes ?? []), [data?.ministryNodes])
  const branchOptions = useMemo(() => (data ? buildBranchOptions(data) : []), [data])
  const effectiveMinistryId = monthMinistries.some((item) => item.id === ministryId) ? ministryId : monthMinistries[0]?.id ?? ''
  const effectiveBranchId = branchOptions.some((item) => item.id === branchId) ? branchId : branchOptions[0]?.id ?? ''
  const candidateEvents = useMemo(
    () => (hideEventsWithoutAssignments ? sortedEvents.filter((event) => assignedEvents.has(event.id)) : sortedEvents),
    [sortedEvents, hideEventsWithoutAssignments, assignedEvents]
  )
  const effectiveEventId = candidateEvents.some((event) => event.id === eventId) ? eventId : candidateEvents[0]?.id ?? ''

  const viewEvents = useMemo(() => {
    if (mode === 'event') return candidateEvents.filter((event) => event.id === effectiveEventId)
    if (mode === 'branch' && !effectiveBranchId) return []
    if (mode === 'branch' && data && effectiveBranchId) {
      const nodeById = new Map(data.ministryNodes.map((node) => [node.id, node]))
      const branchEvents = new Set(
        data.slots
          .filter((slot) => slot.node_id && getBranchIds(slot.node_id, nodeById).includes(effectiveBranchId))
          .map((slot) => slot.event_id)
      )
      return candidateEvents.filter((event) => branchEvents.has(event.id))
    }
    return candidateEvents
  }, [mode, candidateEvents, effectiveEventId, data, effectiveBranchId])

  const allRows = useMemo(() => (data ? buildRows(data, viewEvents) : []), [data, viewEvents])
  const viewRows = useMemo(() => {
    let rows = allRows
    if (mode === 'ministry' && effectiveMinistryId) rows = rows.filter((row) => row.ministryId === effectiveMinistryId)
    if (mode === 'branch') rows = effectiveBranchId ? filterRowsByBranch(rows, effectiveBranchId) : []
    if (hideRowsWithoutAssignments && data) {
      const activeSlotIds = new Set(
        data.slots
          .filter((slot) => viewEvents.some((event) => event.id === slot.event_id))
          .filter((slot) => assignmentNames.has(slot.id))
          .map((slot) => slot.id)
      )
      const rowKeysWithAssignments = new Set<string>()
      const index = createSlotRowIndex(data, viewEvents)
      for (const slotId of activeSlotIds) {
        const key = index.get(slotId)
        if (key) rowKeysWithAssignments.add(key)
      }
      rows = rows.filter((row) => rowKeysWithAssignments.has(row.key))
    }
    return rows
  }, [allRows, mode, effectiveMinistryId, effectiveBranchId, hideRowsWithoutAssignments, data, viewEvents, assignmentNames])

  const viewTitle = useMemo(() => {
    if (mode === 'ministry') return `By ministry · ${monthMinistries.find((item) => item.id === effectiveMinistryId)?.name ?? 'Choose a ministry'}`
    if (mode === 'branch') return branchOptions.find((item) => item.id === effectiveBranchId)?.label ?? 'Choose a branch'
    if (mode === 'event') return `By event · ${candidateEvents.find((event) => event.id === effectiveEventId)?.title ?? 'Choose an event'}`
    return 'All ministries'
  }, [mode, effectiveMinistryId, monthMinistries, branchOptions, effectiveBranchId, candidateEvents, effectiveEventId])

  // Single full-month image (no 6-event splitting / no Part 1 of 2)
  const imageModel = useMemo(() => {
    if (!viewEvents.length || !viewRows.length || !data || !church) return null
    return makeImageModel(
      church.name,
      formatMonth(month.year, month.month),
      viewTitle,
      null,
      viewEvents,
      viewRows,
      data,
      assignmentNames
    )
  }, [viewEvents, viewRows, data, church, month.year, month.month, viewTitle, assignmentNames])

  function changeMonth(delta: number) {
    const next = shiftMonth(month.year, month.month, delta)
    setSearchParams({ month: `${next.year}-${String(next.month).padStart(2, '0')}` })
  }

  function goToday() {
    const current = todayParts()
    setSearchParams({ month: `${current.year}-${String(current.month).padStart(2, '0')}` })
  }

  const emptyMessage = !sortedEvents.length
    ? 'There are no events this month yet.'
    : !candidateEvents.length
      ? 'No events match these view settings.'
      : !viewEvents.length
        ? 'No events match this view.'
        : 'No schedule rows match these filters.'

  return (
    <section className="schedule-image-page">
      <Link className="secondary-button back-to-schedule" to="/schedule">
        <DirectionalIcon direction="left" /> Back to Schedule
      </Link>
      <div className="schedule-image-page-heading">
        <div>
          <p className="eyebrow"><span className="eyebrow-dot" /> SHARE YOUR MONTH</p>
          <h1>Schedule image</h1>
          <p>Make a clear, shareable view of your volunteer schedule.</p>
        </div>
      </div>

      <section className="schedule-image-controls">
        <div className="image-month-controls">
          <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>
            <DirectionalIcon direction="previous" />
          </button>
          <h2>{formatMonth(month.year, month.month)}</h2>
          <button type="button" aria-label="Next month" onClick={() => changeMonth(1)}>
            <DirectionalIcon direction="next" />
          </button>
          <button type="button" className="image-today-button" onClick={goToday}>
            Today
          </button>
        </div>
        <div className="image-view-controls">
          <label>
            View
            <select value={mode} onChange={(event) => setMode(event.target.value as ViewMode)}>
              <option value="all">All ministries</option>
              <option value="ministry">By ministry</option>
              <option value="branch">By branch</option>
              <option value="event">By event</option>
            </select>
          </label>
          {mode === 'ministry' && (
            <label>
              Ministry
              <select value={effectiveMinistryId} onChange={(event) => setMinistryId(event.target.value)}>
                <option value="">Choose ministry…</option>
                {monthMinistries.map((ministry) => (
                  <option key={ministry.id} value={ministry.id}>{ministry.name}</option>
                ))}
              </select>
            </label>
          )}
          {mode === 'branch' && (
            <label>
              Branch
              <select value={effectiveBranchId} onChange={(event) => setBranchId(event.target.value)}>
                <option value="">Choose branch…</option>
                {branchOptions.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.label}</option>
                ))}
              </select>
            </label>
          )}
          {mode === 'event' && (
            <label>
              Event
              <select value={effectiveEventId} onChange={(event) => setEventId(event.target.value)}>
                <option value="">Choose event…</option>
                {candidateEvents.map((event) => (
                  <option key={event.id} value={event.id}>
                    {formatEventShortDate(event.event_date)} · {event.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="image-check">
            <input
              type="checkbox"
              checked={hideEventsWithoutAssignments}
              onChange={(event) => setHideEventsWithoutAssignments(event.target.checked)}
            />
            <span className="small-check" />
            Hide events with no assignments
          </label>
          <label className="image-check">
            <input
              type="checkbox"
              checked={hideRowsWithoutAssignments}
              onChange={(event) => setHideRowsWithoutAssignments(event.target.checked)}
            />
            <span className="small-check" />
            Hide rows with no assignments
          </label>
        </div>
      </section>

      {error && (
        <div className="message error schedule-image-error" role="alert">
          <span>{error}</span>
          <button className="inline-retry" type="button" onClick={() => void load()} disabled={loading}>
            Retry
          </button>
        </div>
      )}
      {loading ? (
        <div className="schedule-image-loading">
          <span className="loading-mark"><StandardIcon name="sparkles" /></span>
          <p>Loading this month’s events, roles, and assignments…</p>
        </div>
      ) : !imageModel ? (
        <div className="schedule-image-empty">
          <div className="empty-illustration" aria-hidden="true"><StandardIcon name="table" size={24} /></div>
          <h2>No schedule to show</h2>
          <p>{emptyMessage}</p>
          <Link className="primary-button" to="/schedule">Back to Schedule <DirectionalIcon /></Link>
        </div>
      ) : (
        <div className="schedule-image-previews">
          <ScheduleImagePreview key={viewTitle} model={imageModel} monthKey={monthKey} viewMode={mode} />
        </div>
      )}
    </section>
  )
}

function ScheduleImagePreview({
  model,
  monthKey,
  viewMode,
}: {
  model: ScheduleImageModel
  monthKey: string
  viewMode: ViewMode
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [drawError, setDrawError] = useState('')
  const [message, setMessage] = useState('')
  const [zoomed, setZoomed] = useState(false)
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 })
  const canCopy = typeof ClipboardItem !== 'undefined' && Boolean(navigator.clipboard && 'write' in navigator.clipboard)

  useEffect(() => {
    let active = true
    const canvas = canvasRef.current
    if (!canvas) return
    waitForScheduleFonts()
      .then(() => {
        if (!active) return
        const size = drawScheduleImage(canvas, model, 1)
        setDimensions(size)
        setDrawError('')
      })
      .catch((renderError: unknown) => {
        if (active) setDrawError(errorMessage(renderError))
      })
    return () => {
      active = false
    }
  }, [model])

  async function renderPng() {
    await waitForScheduleFonts()
    const canvas = document.createElement('canvas')
    drawScheduleImage(canvas, model, 2)
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not export this image.'))),
        'image/png'
      )
    })
  }

  function fileName() {
    const branchSlug = model.viewTitle.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    const slug =
      viewMode === 'all'
        ? 'all-ministries'
        : viewMode === 'ministry'
          ? 'by-ministry'
          : viewMode === 'branch'
            ? `branch-${branchSlug}`
            : 'by-event'
    return `sundayed-${monthKey}-${slug}.png`
  }

  async function download() {
    setMessage('')
    try {
      const blob = await renderPng()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName()
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      setMessage('PNG downloaded.')
    } catch (exportError) {
      setMessage(errorMessage(exportError))
    }
  }

  async function copyImage() {
    setMessage('')
    try {
      const blob = await renderPng()
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setMessage('Image copied to clipboard.')
    } catch (copyError) {
      setMessage(errorMessage(copyError))
    }
  }

  return (
    <article className="schedule-image-preview-card">
      <div className="image-preview-toolbar">
        <div>
          <strong>{model.viewTitle}</strong>
          <span>{dimensions.width ? `${dimensions.width} × ${dimensions.height}` : 'Drawing preview…'}</span>
        </div>
        <div className="image-preview-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={() => setZoomed((value) => !value)}
            disabled={!dimensions.width}
          >
            {zoomed ? 'Fit preview' : 'Full size'}
          </button>
          <button className="primary-button" type="button" onClick={() => void download()} disabled={!dimensions.width}>
            Download PNG
          </button>
          {canCopy && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => void copyImage()}
              disabled={!dimensions.width}
            >
              Copy image
            </button>
          )}
        </div>
      </div>
      {drawError && <p className="message error" role="alert">{drawError}</p>}
      {message && (
        <p className={`image-copy-message ${message.includes('could not') ? 'image-copy-error' : ''}`} role="status">
          {message}
        </p>
      )}
      <div
        className={`schedule-image-canvas-viewport ${zoomed ? 'canvas-zoomed' : 'canvas-fit'}`}
        style={{ '--canvas-width': `${dimensions.width}px` } as React.CSSProperties}
      >
        <canvas ref={canvasRef} aria-label={`Volunteer schedule image preview for ${model.monthTitle}`} />
      </div>
    </article>
  )
}

function buildRows(data: ScheduleImageData, events: ScheduleImageEvent[]): ImageRow[] {
  const nodes = data.ministryNodes
  const nodeById = new Map(nodes.map((node) => [node.id, node]))

  // Build exact 1:1 pre-order DFS index from the Structure tree
  const childrenByParent = new Map<string | null, typeof nodes>()
  for (const node of nodes) {
    const parentKey = node.parent_id && nodeById.has(node.parent_id) ? node.parent_id : null
    const siblings = childrenByParent.get(parentKey) ?? []
    siblings.push(node)
    childrenByParent.set(parentKey, siblings)
  }
  for (const siblings of childrenByParent.values()) {
    siblings.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  }

  const treeOrder = new Map<string, number>()
  let cursor = 0
  const visit = (parentId: string | null) => {
    for (const node of childrenByParent.get(parentId) ?? []) {
      treeOrder.set(node.id, cursor)
      cursor += 1
      visit(node.id)
    }
  }
  visit(null)

  const rows = new Map<string, ImageRow>()
  const slotsByEvent = new Map<string, EventSlot[]>()
  for (const slot of data.slots) {
    const current = slotsByEvent.get(slot.event_id) ?? []
    current.push(slot)
    slotsByEvent.set(slot.event_id, current)
  }

  for (const event of events) {
    const duplicateCounts = new Map<string, number>()
    const eventSlots = [...(slotsByEvent.get(event.id) ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id)
    )
    for (const slot of eventSlots) {
      const baseKey = slot.node_id
        ? `node:${slot.node_id}\u0000${slot.label}`
        : `fallback:${slot.group_label ?? ''}\u0000${slot.label}`
      const occurrence = (duplicateCounts.get(baseKey) ?? 0) + 1
      duplicateCounts.set(baseKey, occurrence)
      const key = `${baseKey}\u0000${occurrence}`
      if (rows.has(key)) continue

      const path = slot.node_id ? nodePath(slot.node_id, nodeById) : []
      const root = path[0]
      const branchNodes = path.slice(1, -1).filter((node) => node.tag_id === null)
      const branchPathFromTree = branchNodes.map((node) => node.name).join(' > ')
      const split = splitScheduleGroupLabel(slot.group_label, root?.name, branchPathFromTree)
      const ministryName = root?.name ?? split.ministryName
      const ministryId = root?.id ?? null
      const branchIds = branchNodes.map((node) => node.id)

      const rootTreeIndex = root ? (treeOrder.get(root.id) ?? 1_000_000) : 1_000_000
      const nodeTreeIndex = slot.node_id ? (treeOrder.get(slot.node_id) ?? 1_000_000) : 1_000_000

      const ministryOrder = [rootTreeIndex]
      const sortOrder = [rootTreeIndex, nodeTreeIndex, slot.sort_order, occurrence]

      rows.set(key, {
        key,
        ministryId,
        ministryName,
        ministryOrder,
        sortOrder,
        branchPath: branchPathFromTree || split.branchPath,
        branchIds,
        label: slot.label,
      })
    }
  }

  const grouped = new Map<string, ImageRow[]>()
  for (const row of rows.values()) {
    const groupKey = row.ministryId ?? `fallback:${row.ministryName}`
    const group = grouped.get(groupKey) ?? []
    group.push(row)
    grouped.set(groupKey, group)
  }

  const result: ImageRow[] = []
  const groups = [...grouped.entries()].sort(
    ([, first], [, second]) =>
      compareOrder(first[0].ministryOrder, second[0].ministryOrder) ||
      first[0].ministryName.localeCompare(second[0].ministryName)
  )
  for (const [, group] of groups) {
    result.push(...group.sort((a, b) => compareOrder(a.sortOrder, b.sortOrder) || a.label.localeCompare(b.label)))
  }
  return result
}
function buildBranchOptions(data: ScheduleImageData): BranchOption[] {
  const nodeById = new Map(data.ministryNodes.map((node) => [node.id, node]))
  const rolesByBranch = new Map<string, BranchOption>()
  for (const slot of data.slots) {
    if (!slot.node_id) continue
    const path = nodePath(slot.node_id, nodeById)
    const root = path[0]
    if (!root) continue
    const branches = path.slice(1, -1).filter((node) => node.tag_id === null)
    for (let index = 0; index < branches.length; index += 1) {
      const branch = branches[index]
      const parentPath = path.slice(0, path.indexOf(branch) + 1)
      rolesByBranch.set(branch.id, {
        id: branch.id,
        label: parentPath.map((node) => node.name).join(' > '),
        sortOrder: parentPath.map((node) => node.sort_order),
      })
    }
  }
  return [...rolesByBranch.values()].sort(
    (a, b) => compareOrder(a.sortOrder, b.sortOrder) || a.label.localeCompare(b.label)
  )
}

function getBranchIds(nodeId: string, nodeById: Map<string, ScheduleImageData['ministryNodes'][number]>) {
  return nodePath(nodeId, nodeById)
    .slice(1, -1)
    .filter((node) => node.tag_id === null)
    .map((node) => node.id)
}

function createSlotRowIndex(data: ScheduleImageData, events: ScheduleImageEvent[]) {
  const index = new Map<string, string>()
  const byEvent = new Map<string, EventSlot[]>()
  for (const slot of data.slots) {
    const list = byEvent.get(slot.event_id) ?? []
    list.push(slot)
    byEvent.set(slot.event_id, list)
  }
  for (const event of events) {
    const counts = new Map<string, number>()
    const slots = [...(byEvent.get(event.id) ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id)
    )
    for (const slot of slots) {
      const base = slot.node_id
        ? `node:${slot.node_id}\u0000${slot.label}`
        : `fallback:${slot.group_label ?? ''}\u0000${slot.label}`
      const occurrence = (counts.get(base) ?? 0) + 1
      counts.set(base, occurrence)
      index.set(slot.id, `${base}\u0000${occurrence}`)
    }
  }
  return index
}

function makeImageModel(
  churchName: string,
  monthTitle: string,
  viewTitle: string,
  partLabel: string | null,
  events: ScheduleImageEvent[],
  rows: ImageRow[],
  data: ScheduleImageData,
  assignmentNames: Map<string, string[]>
): ScheduleImageModel {
  const slotRows = createSlotRowIndex(data, events)
  const visibleRowKeys = new Set(rows.map((row) => row.key))
  const cellValues = new Map<string, string>()
  const slotsByEvent = new Map<string, EventSlot[]>()
  for (const slot of data.slots) {
    if (!events.some((event) => event.id === slot.event_id)) continue
    const list = slotsByEvent.get(slot.event_id) ?? []
    list.push(slot)
    slotsByEvent.set(slot.event_id, list)
  }
  let openSlots = 0
  for (const event of events) {
    for (const slot of slotsByEvent.get(event.id) ?? []) {
      const names = assignmentNames.get(slot.id) ?? []
      if (!names.length && visibleRowKeys.has(slotRows.get(slot.id) ?? '')) openSlots += 1
      else {
        const rowKey = slotRows.get(slot.id)
        if (rowKey) cellValues.set(`${event.id}\u0000${rowKey}`, names.join(' · '))
      }
    }
  }

  const groupedRows = new Map<string, { name: string; rows: ImageRow[]; branches: Map<string, ImageRow[]> }>()
  for (const row of rows) {
    const key = row.ministryId ?? `fallback:${row.ministryName}`
    const group = groupedRows.get(key) ?? {
      name: row.ministryName,
      rows: [],
      branches: new Map<string, ImageRow[]>(),
    }
    if (!row.branchPath) group.rows.push(row)
    else {
      const branch = group.branches.get(row.branchPath) ?? []
      branch.push(row)
      group.branches.set(row.branchPath, branch)
    }
    groupedRows.set(key, group)
  }
  return {
    churchName,
    monthTitle,
    viewTitle,
    partLabel,
    events: events.map((event) => ({
      id: event.id,
      date: event.event_date,
      time: event.start_time,
      title: event.title,
      cells: Object.fromEntries(rows.map((row) => [row.key, cellValues.get(`${event.id}\u0000${row.key}`) ?? ''])),
    })),
    ministries: [...groupedRows.values()].map((group) => ({
      name: group.name,
      rows: group.rows.map((row) => ({ key: row.key, label: row.label })),
      branches: [...group.branches].map(([name, branchRows]) => ({
        name,
        rows: branchRows.map((row) => ({ key: row.key, label: row.label })),
      })),
    })),
    openSlots,
  }
}

function topLevelMinistries(nodes: ScheduleImageData['ministryNodes']) {
  return nodes
    .filter((node) => node.parent_id === null)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
}

function nodePath(id: string, nodeById: Map<string, ScheduleImageData['ministryNodes'][number]>) {
  const path: ScheduleImageData['ministryNodes'][number][] = []
  let node = nodeById.get(id)
  while (node) {
    path.unshift(node)
    node = node.parent_id ? nodeById.get(node.parent_id) : undefined
  }
  return path
}

function compareOrder(a: number[], b: number[]) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const difference = (a[i] ?? -1) - (b[i] ?? -1)
    if (difference) return difference
  }
  return 0
}

function compareEvents(first: ScheduleImageEvent, second: ScheduleImageEvent) {
  return (
    first.event_date.localeCompare(second.event_date) ||
    (first.start_time ?? '99:99').localeCompare(second.start_time ?? '99:99') ||
    first.title.localeCompare(second.title)
  )
}

function parseMonth(value: string | null) {
  const match = value?.match(/^(\d{4})-(\d{2})$/)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  return month >= 1 && month <= 12 ? { year, month } : null
}

function todayParts() {
  const today = new Date()
  return { year: today.getFullYear(), month: today.getMonth() + 1 }
}

function formatMonth(year: number, month: number) {
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1))
}

function formatEventShortDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day))
}

function daysInMonth(year: number, month: number) {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

function shiftMonth(year: number, month: number, delta: number) {
  let nextMonth = month + delta
  let nextYear = year
  if (nextMonth < 1) {
    nextMonth = 12
    nextYear -= 1
  }
  if (nextMonth > 12) {
    nextMonth = 1
    nextYear += 1
  }
  return { year: nextYear, month: nextMonth }
}
