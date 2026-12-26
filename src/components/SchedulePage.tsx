import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  createScheduleEvent,
  addMissingEventRoles,
  duplicateEvents,
  deleteScheduleEvent,
  deleteScheduleSeries,
  loadScheduleRange,
  loadScheduleEventsInRange,
  loadScheduleSeries,
  loadSlotAssignmentWorkspace,
  loadStructure,
  loadStructureSections,
  updateScheduleEvent,
} from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import { useDialogAccessibility } from '../lib/useDialogAccessibility'
import { DirectionalIcon, StandardIcon } from './ui'
import { isNodeWithinScope } from '../lib/ministryScope'
import type { EventSlot, MinistryNode, ScheduleEvent, ScheduleEventInput, StructureSection } from '../lib/types'

type CalendarDate = { year: number; month: number; day: number }
type Recurrence = 'none' | 'weekly' | 'fortnightly'
type DateFailure = { date: string; message: string }

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function SchedulePage() {
  const { church, role } = useAuth()
  const isAdmin = role === 'admin'
  const canCreateEvents = isAdmin || role === 'leader'
  const today = getTodayParts()
  const todayKey = dateKey(today)
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedMonth = parseMonthKey(searchParams.get('month'))
  const [month, setMonth] = useState(requestedMonth ?? { year: today.year, month: today.month })
  const [selectedDate, setSelectedDate] = useState(todayKey)
  const [events, setEvents] = useState<ScheduleEvent[]>([])
  const [slots, setSlots] = useState<EventSlot[]>([])
  const [filledCounts, setFilledCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selectedEvent, setSelectedEvent] = useState<ScheduleEvent | null>(null)
  const [dayListDate, setDayListDate] = useState<string | null>(null)
  const [creatingDate, setCreatingDate] = useState<string | null>(null)
  const [editingEvent, setEditingEvent] = useState<ScheduleEvent | null>(null)
  const [duplicatingEvents, setDuplicatingEvents] = useState(false)
  const [schedulingSections, setSchedulingSections] = useState<StructureSection[]>([])
  const [sectionsLoading, setSectionsLoading] = useState(true)
  const [sectionsError, setSectionsError] = useState('')

  const refreshSchedulingSections = useCallback(async () => {
    if (!church) return
    setSectionsLoading(true)
    setSectionsError('')
    try {
      const allSections = await loadStructureSections(church.id)
      setSchedulingSections(allSections.filter((section) => section.use_for_scheduling))
    } catch (loadError) {
      setSectionsError(errorMessage(loadError))
    } finally {
      setSectionsLoading(false)
    }
  }, [church])

  useEffect(() => {
    if (requestedMonth && (requestedMonth.year !== month.year || requestedMonth.month !== month.month)) {
      setMonth(requestedMonth)
      setSelectedDate(dateKey({ ...requestedMonth, day: 1 }))
    }
  }, [requestedMonth?.year, requestedMonth?.month])

  const calendarDays = useMemo(() => makeMonthGrid(month.year, month.month), [month])
  const rangeStart = calendarDays[0]?.key ?? dateKey({ ...month, day: 1 })
  const rangeEnd = calendarDays[calendarDays.length - 1]?.key ?? dateKey({ ...month, day: daysInMonth(month.year, month.month) })

  const refresh = useCallback(async () => {
    if (!church) return
    setLoading(true)
    setError('')
    try {
      const result = await loadScheduleRange(church.id, rangeStart, rangeEnd)
      setEvents(result.events)
      setSlots(result.slots)
      setFilledCounts(result.filledCounts)
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [church, rangeStart, rangeEnd])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { void refreshSchedulingSections() }, [refreshSchedulingSections])

  const eventsByDate = useMemo(() => {
    const map = new Map<string, ScheduleEvent[]>()
    for (const event of events) {
      const dayEvents = map.get(event.event_date) ?? []
      dayEvents.push(event)
      map.set(event.event_date, dayEvents)
    }
    for (const dayEvents of map.values()) dayEvents.sort(compareEventTime)
    return map
  }, [events])
  const selectedDayEvents = eventsByDate.get(selectedDate) ?? []
  const dayListEvents = dayListDate ? eventsByDate.get(dayListDate) ?? [] : []

  function shiftMonth(delta: number) {
    const next = shiftCalendarMonth(month.year, month.month, delta)
    setMonth(next)
    setSearchParams({ month: monthKey(next.year, next.month) })
    setSelectedDate(dateKey({ ...next, day: 1 }))
    setDayListDate(null)
  }

  function goToday() {
    const current = getTodayParts()
    setMonth({ year: current.year, month: current.month })
    setSearchParams({ month: monthKey(current.year, current.month) })
    setSelectedDate(dateKey(current))
    setDayListDate(null)
  }

  function selectDay(day: CalendarDate) {
    const key = dateKey(day)
    setSelectedDate(key)
    setDayListDate(null)
    if (canCreateEvents && (eventsByDate.get(key)?.length ?? 0) === 0) setCreatingDate(key)
  }

  async function handleDelete(event: ScheduleEvent) {
    if (!church) return
    setBusy(true)
    setError('')
    try {
      await deleteScheduleEvent(church.id, event)
      setSelectedEvent(null)
      await refresh()
    } catch (deleteError) {
      setError(errorMessage(deleteError))
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteSeries(event: ScheduleEvent) {
    if (!church) return
    setBusy(true)
    setError('')
    try {
      await deleteScheduleSeries(church.id, event)
      setSelectedEvent(null)
      await refresh()
    } catch (deleteError) {
      setError(errorMessage(deleteError))
    } finally {
      setBusy(false)
    }
  }

  const monthTitle = formatMonth(month.year, month.month)
  const selectedLabel = formatDateLabel(selectedDate, { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <section className="schedule-page">
      <div className="schedule-heading">
        <div>
          <p className="eyebrow"><span className="eyebrow-dot" /> YOUR CHURCH CALENDAR</p>
          <h1>Schedule</h1>
          <p>See what’s coming up in your community.</p>
        </div>
        <div className="schedule-heading-actions">
          <Link className="secondary-button schedule-image-link" to={`/schedule/image?month=${monthKey(month.year, month.month)}`}>Schedule image</Link>
          {isAdmin && (
            <button className="secondary-button duplicate-events-button" type="button" onClick={() => setDuplicatingEvents(true)}>Duplicate</button>
          )}
          {canCreateEvents && (
            <button className="primary-button create-event-button" type="button" onClick={() => setCreatingDate(dateKey({ ...month, day: 1 }))}>+ Create event</button>
          )}
        </div>
      </div>
      {!canCreateEvents && <div className="readonly-note"><StandardIcon name="eye" /> Your schedule is read-only.</div>}
      {error && <div className="message error schedule-error" role="alert"><span>{error}</span><button type="button" className="inline-retry" onClick={() => void refresh()} disabled={loading || busy}>Reload</button></div>}

      <section className="calendar-card">
        <div className="calendar-toolbar">
          <div className="calendar-title"><h2>{monthTitle}</h2>{loading && <span className="calendar-loading-label"><span className="loading-spinner" aria-hidden="true" /><span className="visually-hidden">Updating schedule</span></span>}</div>
          <div className="calendar-navigation"><button type="button" aria-label="Previous month" onClick={() => shiftMonth(-1)}><DirectionalIcon direction="previous" /></button><button className="today-button" type="button" onClick={goToday}>Today</button><button type="button" aria-label="Next month" onClick={() => shiftMonth(1)}><DirectionalIcon direction="next" /></button></div>
        </div>
        {events.length === 0 && !loading && <p className="month-empty-note">No events in this month view yet.</p>}
        <div className="calendar-grid">
          {weekDays.map((day) => <div className={`weekday-label ${day === 'Sun' ? 'weekday-sunday' : ''}`} key={day}>{day}</div>)}
          {calendarDays.map((day) => {
            const dayEvents = eventsByDate.get(day.key) ?? []
            const isSunday = weekday(day) === 0
            const isToday = day.key === todayKey
            const selected = day.key === selectedDate
            return <div key={day.key} className={`calendar-day ${day.month !== month.month ? 'other-month' : ''} ${isSunday ? 'sunday-day' : ''} ${isToday ? 'today-day' : ''} ${selected ? 'selected-day' : ''}`} role="button" tabIndex={0} aria-label={`${formatDateLabel(day.key, { month: 'long', day: 'numeric', year: 'numeric' })}${dayEvents.length ? `, ${dayEvents.length} events` : ''}`} onClick={() => selectDay(day)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectDay(day) } }}>
              <div className="day-number"><span>{day.day}</span>{isToday && <small>TODAY</small>}</div>
              <div className="day-event-list">
                {dayEvents.slice(0, 3).map((event) => <button key={event.id} className="calendar-event" type="button" onClick={(click) => { click.stopPropagation(); setSelectedEvent(event); setDayListDate(null) }} title={`${event.start_time ? `${formatTime(event.start_time)} · ` : ''}${event.title}`}>
                  {event.start_time && <time>{formatTime(event.start_time)}</time>}<span>{event.title}</span><small className="calendar-event-fill-count">{filledCounts[event.id] ?? 0}/{slots.filter((slot) => slot.event_id === event.id).length}</small>
                </button>)}
                {dayEvents.length > 3 && <button className="more-events" type="button" onClick={(click) => { click.stopPropagation(); setDayListDate(day.key) }}>+{dayEvents.length - 3} more</button>}
              </div>
              <div className="day-dots" aria-hidden="true">{dayEvents.slice(0, 5).map((event) => <i key={event.id} />)}{dayEvents.length > 5 && <b>+</b>}</div>
            </div>
          })}
        </div>
      </section>

      <section className="selected-day-events">
        <div className="selected-day-heading">
          <div><p className="eyebrow">SELECTED DAY</p><h2>{selectedLabel}</h2></div>
          {canCreateEvents && <button className="secondary-button selected-add-event" type="button" onClick={() => setCreatingDate(selectedDate)}>+ Add event</button>}
        </div>
        {selectedDayEvents.length === 0 ? <p className="selected-day-empty">No events for this day.</p> : <div className="selected-event-cards">{selectedDayEvents.map((event) => <button className="selected-event-card" key={event.id} type="button" onClick={() => setSelectedEvent(event)}><span className="selected-event-time">{event.start_time ? formatTime(event.start_time) : 'All day'}</span><span className="selected-event-main"><strong>{event.title}</strong><small>{event.event_type}</small></span><span className="selected-event-count">{filledCounts[event.id] ?? 0}/{slots.filter((slot) => slot.event_id === event.id).length} filled</span><span className="selected-event-arrow"><DirectionalIcon direction="next" size={16} /></span></button>)}</div>}
      </section>

      {creatingDate && canCreateEvents && (
        <EventForm
          key={`create-${creatingDate}`}
          mode="create"
          churchId={church?.id ?? ''}
          initialDate={creatingDate}
          canSubmit={canCreateEvents}
          schedulingSections={schedulingSections}
          sectionsLoading={sectionsLoading}
          sectionsError={sectionsError}
          onRetrySections={() => void refreshSchedulingSections()}
          onClose={() => setCreatingDate(null)}
          onSaved={refresh}
        />
      )}
      {duplicatingEvents && isAdmin && church && <DuplicateEventsDialog churchId={church.id} initialMonth={month} onClose={() => setDuplicatingEvents(false)} />}
      {editingEvent && isAdmin && (
        <EventForm
          key={`edit-${editingEvent.id}`}
          mode="edit"
          churchId={church?.id ?? ''}
          initialDate={editingEvent.event_date}
          event={editingEvent}
          canSubmit={isAdmin}
          schedulingSections={schedulingSections}
          sectionsLoading={sectionsLoading}
          sectionsError={sectionsError}
          onRetrySections={() => void refreshSchedulingSections()}
          onClose={() => setEditingEvent(null)}
          onSaved={async () => { await refresh(); setEditingEvent(null); setSelectedEvent(null) }}
        />
      )}
      {selectedEvent && <EventDetailsPanel event={selectedEvent} slots={slots.filter((slot) => slot.event_id === selectedEvent.id)} filledCount={filledCounts[selectedEvent.id] ?? 0} isAdmin={isAdmin} churchId={church?.id ?? ''} busy={busy} actionError={error} onClose={() => setSelectedEvent(null)} onEdit={() => { setEditingEvent(selectedEvent); setSelectedEvent(null) }} onDelete={() => void handleDelete(selectedEvent)} onDeleteSeries={() => void handleDeleteSeries(selectedEvent)} />}
      {dayListDate && <DayEventsPanel date={dayListDate} events={dayListEvents} filledCounts={filledCounts} slots={slots} onClose={() => setDayListDate(null)} onSelect={(event) => { setDayListDate(null); setSelectedEvent(event) }} />}
    </section>
  )
}

type DuplicateMode = 'week' | 'month'
type DuplicatePreviewRow = { event: ScheduleEvent; newDate: string | null; alreadyExists: boolean }

function DuplicateEventsDialog({ churchId, initialMonth, onClose }: { churchId: string; initialMonth: { year: number; month: number }; onClose: () => void }) {
  const today = getTodayParts()
  const initialAnchor = dateKey(today)
  const [mode, setMode] = useState<DuplicateMode>('week')
  const [sourceWeek, setSourceWeek] = useState(initialAnchor)
  const [targetWeek, setTargetWeek] = useState(addCalendarDays(initialAnchor, 7))
  const [sourceMonth, setSourceMonth] = useState(monthKey(initialMonth.year, initialMonth.month))
  const nextMonth = shiftCalendarMonth(initialMonth.year, initialMonth.month, 1)
  const [targetMonth, setTargetMonth] = useState(monthKey(nextMonth.year, nextMonth.month))
  const [events, setEvents] = useState<ScheduleEvent[]>([])
  const [existing, setExisting] = useState<ScheduleEvent[]>([])
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [copyAssignments, setCopyAssignments] = useState(true)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState({ created: 0, skipped: 0, copied: 0, assignmentsSkipped: 0 })
  const [hasRun, setHasRun] = useState(false)
  const [targetCalendarMonth, setTargetCalendarMonth] = useState('')
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)

  const sourceRange = mode === 'week' ? calendarWeekRange(sourceWeek) : calendarMonthRange(sourceMonth)
  const targetRange = mode === 'week' ? calendarWeekRange(targetWeek) : calendarMonthRange(targetMonth)
  const inputsValid = mode === 'week' ? isDateKey(sourceWeek) && isDateKey(targetWeek) : isMonthKey(sourceMonth) && isMonthKey(targetMonth)

  useEffect(() => {
    let active = true
    if (!inputsValid) {
      setLoading(false)
      setEvents([])
      setExisting([])
      setError('Choose both a source and destination date range.')
      return () => { active = false }
    }
    setLoading(true)
    setError('')
    setHasRun(false)
    Promise.all([
      loadScheduleEventsInRange(churchId, sourceRange.start, sourceRange.end),
      loadScheduleEventsInRange(churchId, targetRange.start, targetRange.end),
    ]).then(([sources, targets]) => {
      if (!active) return
      setEvents(sources)
      setExisting(targets)
      setSelected({})
    }).catch((loadError: unknown) => {
      if (active) { setEvents([]); setExisting([]); setError(errorMessage(loadError)) }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [churchId, sourceRange.start, sourceRange.end, targetRange.start, targetRange.end, inputsValid])

  const preview = useMemo(() => events.map((event): DuplicatePreviewRow => {
    const newDate = mode === 'week' ? moveByWeek(event.event_date, sourceWeek, targetWeek) : mapWeekdayOccurrence(event.event_date, targetMonth)
    return {
      event,
      newDate,
      alreadyExists: newDate !== null && existing.some((candidate) => candidate.event_date === newDate && candidate.title === event.title && timeKey(candidate.start_time) === timeKey(event.start_time)),
    }
  }), [events, existing, mode, sourceWeek, targetWeek, targetMonth])

  async function runDuplicate() {
    const chosen = preview.filter((row) => row.newDate && !row.alreadyExists && selected[row.event.id] !== false)
    if (!chosen.length) { setError('Select at least one event with a matching destination date.'); return }
    setRunning(true)
    setError('')
    setSummary({ created: 0, skipped: preview.filter((row) => row.alreadyExists).length, copied: 0, assignmentsSkipped: 0 })
    setTargetCalendarMonth(mode === 'week' ? targetWeek.slice(0, 7) : targetMonth)
    let totals = { created: 0, skipped: preview.filter((row) => row.alreadyExists).length, copied: 0, assignmentsSkipped: 0 }
    try {
      for (let start = 0; start < chosen.length; start += 60) {
        const batch = chosen.slice(start, start + 60)
        const result = await duplicateEvents(batch.map((row) => row.event.id), batch.map((row) => row.newDate!), copyAssignments)
        totals = {
          created: totals.created + result.created,
          skipped: totals.skipped + result.skipped_existing,
          copied: totals.copied + result.assignments_copied,
          assignmentsSkipped: totals.assignmentsSkipped + result.assignments_skipped,
        }
        setSummary(totals)
        setHasRun(true)
      }
    } catch (duplicateError) {
      setError(errorMessage(duplicateError))
      setHasRun(true)
    } finally {
      setRunning(false)
    }
  }

  return <div className="schedule-modal-backdrop" role="presentation" onMouseDown={(click) => { if (click.target === click.currentTarget && !running) onClose() }}>
    <section ref={dialogRef} tabIndex={-1} className="event-editor duplicate-editor" role="dialog" aria-modal="true" aria-labelledby="duplicate-heading">
      <div className="event-editor-heading"><div><p className="eyebrow">SCHEDULE</p><h2 id="duplicate-heading">Duplicate events</h2></div><button className="close-editor" type="button" aria-label="Close" onClick={onClose} disabled={running}><StandardIcon name="close" /></button></div>
      <div className="duplicate-mode-switch"><button className={mode === 'week' ? 'active' : ''} type="button" onClick={() => setMode('week')}>A week</button><button className={mode === 'month' ? 'active' : ''} type="button" onClick={() => setMode('month')}>A month</button></div>
      {mode === 'week' ? <div className="duplicate-date-fields"><label>Pick a date in the source week<input type="date" value={sourceWeek} onChange={(event) => setSourceWeek(event.target.value)} /></label><label>Pick a date in the target week<input type="date" value={targetWeek} onChange={(event) => setTargetWeek(event.target.value)} /></label></div> : <div className="duplicate-date-fields"><label>Source month<input type="month" value={sourceMonth} onChange={(event) => setSourceMonth(event.target.value)} /></label><label>Target month<input type="month" value={targetMonth} onChange={(event) => setTargetMonth(event.target.value)} /></label></div>}
      <p className="duplicate-week-note">Week mode uses Sunday through Saturday. Month mode matches each event’s weekday and its occurrence in the month.</p>
      {error && <p className="message error" role="alert">{error}</p>}
      {loading ? <p className="structure-check-loading"><span className="loading-spinner" aria-hidden="true" /> Loading source and destination events…</p> : preview.length === 0 ? <p className="selected-day-empty">No events fall in the selected source {mode}.</p> : <div className="duplicate-preview-wrap"><table className="duplicate-preview-table"><thead><tr><th>Include</th><th>Source date</th><th>Event</th><th>New date</th><th>Status</th></tr></thead><tbody>{preview.map((row) => {
        const unavailable = row.newDate === null || row.alreadyExists
        const checked = selected[row.event.id] ?? !unavailable
        return <tr key={row.event.id}><td><input aria-label={`Include ${row.event.title}`} type="checkbox" checked={checked} disabled={unavailable || running} onChange={(event) => setSelected((current) => ({ ...current, [row.event.id]: event.target.checked }))} /></td><td>{formatDateLabel(row.event.event_date, { month: 'short', day: 'numeric', year: 'numeric' })}</td><td>{row.event.title}{row.event.start_time ? ` · ${formatTime(row.event.start_time)}` : ''}</td><td>{row.newDate ? formatDateLabel(row.newDate, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</td><td>{row.newDate === null ? <span className="duplicate-no-match">No matching date</span> : row.alreadyExists ? <span className="duplicate-exists">Already exists</span> : 'Ready'}</td></tr>
      })}</tbody></table></div>}
      <label className="duplicate-copy-option"><input type="checkbox" checked={copyAssignments} onChange={(event) => setCopyAssignments(event.target.checked)} disabled={running} /><span><strong>Copy assignments</strong><small>Volunteers who are now inactive or no longer have the role’s tag are skipped.</small></span></label>
      {hasRun && <div className="duplicate-summary" role="status"><strong>{error ? 'Duplication stopped' : 'Duplication complete'}</strong><p>{summary.created} events created · {summary.skipped} events skipped · {summary.copied} assignments copied · {summary.assignmentsSkipped} assignments skipped</p>{targetCalendarMonth && <Link to={`/schedule?month=${targetCalendarMonth}`} onClick={onClose}>Open target month in calendar <DirectionalIcon /></Link>}</div>}
      <div className="event-editor-actions"><button className="primary-button" type="button" onClick={() => void runDuplicate()} disabled={!inputsValid || loading || running || preview.every((row) => row.newDate === null || row.alreadyExists)}>{running ? 'Duplicating…' : hasRun ? 'Retry selected events' : 'Duplicate selected events'}<DirectionalIcon /></button><button className="cancel-button" type="button" onClick={onClose} disabled={running}>Close</button></div>
    </section>
  </div>
}

function EventForm({
  mode,
  churchId,
  initialDate,
  event,
  canSubmit,
  schedulingSections,
  sectionsLoading,
  sectionsError,
  onRetrySections,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit'
  churchId: string
  initialDate: string
  event?: ScheduleEvent
  canSubmit: boolean
  schedulingSections: StructureSection[]
  sectionsLoading: boolean
  sectionsError: string
  onRetrySections: () => void
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [title, setTitle] = useState(event?.title ?? '')
  const [selectedSectionId, setSelectedSectionId] = useState<string>(event?.section_id ?? '')
  const [eventDate, setEventDate] = useState(event?.event_date ?? initialDate)
  const [startTime, setStartTime] = useState((event?.start_time ?? '').slice(0, 5))
  const [notes, setNotes] = useState(event?.notes ?? '')
  const [allowOverlap, setAllowOverlap] = useState(event?.allow_overlap ?? false)
  const [recurrence, setRecurrence] = useState<Recurrence>('none')
  const [occurrenceCount, setOccurrenceCount] = useState(4)
  const [structureLoading, setStructureLoading] = useState(mode === 'create')
  const [structureNodes, setStructureNodes] = useState<MinistryNode[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [oneSaved, setOneSaved] = useState(false)
  const [createdEventId, setCreatedEventId] = useState<string | null>(null)
  const [seriesId, setSeriesId] = useState<string | null>(null)
  const [failedDates, setFailedDates] = useState<DateFailure[]>([])
  const [createdDates, setCreatedDates] = useState<string[]>([])
  const [existingDates, setExistingDates] = useState<string[]>([])
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)

  useEffect(() => {
    if (mode === 'create' && !selectedSectionId && schedulingSections.length === 1) {
      setSelectedSectionId(schedulingSections[0].id)
    }
  }, [mode, selectedSectionId, schedulingSections])

  useEffect(() => {
    if (mode !== 'create' || !churchId) return
    let active = true
    loadStructure(churchId).then((structure) => {
      if (active) setStructureNodes(structure.nodes)
    }).catch((structureError: unknown) => {
      if (active) setError(errorMessage(structureError))
    }).finally(() => { if (active) setStructureLoading(false) })
    return () => { active = false }
  }, [churchId, mode])

  const schedulableSectionIds = useMemo(
    () => new Set(schedulingSections.map((section) => section.id)),
    [schedulingSections],
  )

  const hasSlots = useMemo(() => {
    if (mode === 'edit') return true
    return structureNodes.some((node) => {
      if (node.tag_id === null) return false
      if (selectedSectionId) return node.section_id === selectedSectionId
      return node.section_id ? schedulableSectionIds.has(node.section_id) : false
    })
  }, [mode, structureNodes, selectedSectionId, schedulableSectionIds])

  const selectedSectionName = schedulingSections.find((section) => section.id === selectedSectionId)?.name ?? ''
  const resolvedEventType = selectedSectionName || event?.event_type || 'All scheduling sections'

  const dates = useMemo(() => makeOccurrences(eventDate, recurrence, recurrence === 'none' ? 1 : occurrenceCount), [eventDate, recurrence, occurrenceCount])
  const editingFrozen = Boolean(seriesId)

  function eventInput(date: string, currentSeriesId: string | null): ScheduleEventInput {
    return {
      title: title.trim(),
      event_type: resolvedEventType,
      event_date: date,
      start_time: startTime || null,
      allow_overlap: allowOverlap,
      notes: notes.trim() || null,
      series_id: currentSeriesId,
      section_id: selectedSectionId || null,
    }
  }

  async function saveSingle() {
    setBusy(true)
    setError('')
    try {
      if (mode === 'edit' && event) { await updateScheduleEvent(churchId, event, eventInput(eventDate, event.series_id)); setCreatedEventId(event.id) }
      else setCreatedEventId(await createScheduleEvent(eventInput(eventDate, null)))
      setOneSaved(true)
      await onSaved()
    } catch (saveError) {
      setError(errorMessage(saveError))
    } finally {
      setBusy(false)
    }
  }

  async function saveSeries(datesToTry: string[]) {
    const currentSeriesId = seriesId ?? crypto.randomUUID()
    setSeriesId(currentSeriesId)
    setBusy(true)
    setError('')
    const nextCreated = new Set(createdDates)
    const nextExisting = new Set(existingDates)
    const failures: DateFailure[] = []
    let firstEventId: string | null = null
    try {
      const existing = await loadScheduleSeries(churchId, currentSeriesId)
      const knownDates = new Set(existing.map((item) => item.event_date))
      firstEventId = existing.sort((a, b) => a.event_date.localeCompare(b.event_date))[0]?.id ?? null
      for (const date of datesToTry) {
        if (knownDates.has(date)) {
          nextExisting.add(date)
          continue
        }
        try {
          const createdId = await createScheduleEvent(eventInput(date, currentSeriesId))
          if (!firstEventId) firstEventId = createdId
          knownDates.add(date)
          nextCreated.add(date)
        } catch (callError) {
          failures.push({ date, message: errorMessage(callError) })
        }
      }
    } catch (lookupError) {
      for (const date of datesToTry) failures.push({ date, message: errorMessage(lookupError) })
    }
    setCreatedDates([...nextCreated].sort())
    setExistingDates([...nextExisting].sort())
    setFailedDates(failures)
    setBusy(false)
    if (nextCreated.size || nextExisting.size) await onSaved()
    if (failures.length === 0 && nextCreated.size + nextExisting.size >= datesToTry.length) {
      setCreatedEventId(firstEventId)
      setOneSaved(true)
    }
  }

  async function submit(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault()
    if (!canSubmit) return
    if (!title.trim()) { setError('Enter an event title.'); return }
    if (mode === 'create' && schedulingSections.length === 0) {
      setError('Turn on "Use for scheduling" for at least one Structure section first.')
      return
    }
    if (mode === 'create' && !hasSlots) {
      setError('Add at least one tagged role to the selected scheduling structure before creating an event.')
      return
    }
    if (mode === 'edit') { await saveSingle(); return }
    if (recurrence === 'none') { await saveSingle(); return }
    await saveSeries(dates)
  }

  const canRetry = mode === 'create' && Boolean(seriesId) && failedDates.length > 0
  const inputsDisabled = busy || oneSaved || editingFrozen || !canSubmit

  return <div className="schedule-modal-backdrop" role="presentation">
    <aside ref={dialogRef} tabIndex={-1} className="event-editor" role="dialog" aria-modal="true" aria-labelledby="event-editor-heading">
      <div className="event-editor-heading"><div><p className="eyebrow">SCHEDULE</p><h2 id="event-editor-heading">{mode === 'edit' ? 'Edit event' : 'Create event'}</h2></div><button className="close-editor" type="button" aria-label="Close" onClick={onClose} disabled={busy}><StandardIcon name="close" /></button></div>
      {oneSaved ? <EventSaveSuccess mode={mode} title={title} eventType={resolvedEventType} date={eventDate} startTime={startTime} count={seriesId ? createdDates.length : 1} eventId={createdEventId} onClose={onClose} onCreateAnother={() => { setOneSaved(false); setTitle(''); setEventDate(nextSunday(eventDate)); setNotes(''); setAllowOverlap(false); setRecurrence('none'); setOccurrenceCount(4); setSeriesId(null); setCreatedDates([]); setExistingDates([]); setFailedDates([]); setCreatedEventId(null); setError('') }} /> : <>
      {mode === 'create' && structureLoading && <p className="structure-check-loading">Checking your church structure…</p>}
      {mode === 'create' && !structureLoading && !hasSlots && <div className="no-event-slots"><p>{schedulingSections.length === 0 ? 'No Structure section has "Use for scheduling" turned on yet.' : 'This scheduling structure has no tagged roles yet. Add tagged roles before creating an event.'}</p><Link to="/structure">Go to Structure <DirectionalIcon /></Link></div>}
      {error && <p className="message error event-form-error" role="alert">{error}</p>}
      <form className="event-form" onSubmit={(formEvent) => void submit(formEvent)}>
        <fieldset disabled={inputsDisabled || structureLoading}>
          <label htmlFor="event-title">Title</label><input id="event-title" autoComplete="off" value={title} onChange={(inputEvent) => setTitle(inputEvent.target.value)} maxLength={120} required />
          <label htmlFor="event-structure">Scheduling structure</label>
          <select id="event-structure" value={selectedSectionId} onChange={(inputEvent) => setSelectedSectionId(inputEvent.target.value)} disabled={inputsDisabled || sectionsLoading || schedulingSections.length === 0}>
            {schedulingSections.length > 1 && <option value="">All scheduling sections</option>}
            {schedulingSections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
          </select>
          {sectionsLoading ? <p className="event-type-help">Loading scheduling structures…</p> : sectionsError ? <p className="event-type-help error">Could not load structures: {sectionsError} <button type="button" onClick={onRetrySections}>Retry</button></p> : schedulingSections.length === 0 ? <p className="event-type-help">Turn on “Use for scheduling” in Structure first.</p> : null}
          <div className="event-form-pair"><div><label htmlFor="event-date">Date</label><input id="event-date" type="date" value={eventDate} onChange={(inputEvent) => setEventDate(inputEvent.target.value)} required /></div><div><label htmlFor="event-time">Start time <span>(optional)</span></label><input id="event-time" type="time" value={startTime} onChange={(inputEvent) => setStartTime(inputEvent.target.value)} /></div></div>
          <label htmlFor="event-notes">Notes</label><textarea id="event-notes" autoComplete="off" value={notes} onChange={(inputEvent) => setNotes(inputEvent.target.value)} rows={3} maxLength={2000} />
          <label className="event-overlap-toggle"><input type="checkbox" checked={allowOverlap} onChange={(inputEvent) => setAllowOverlap(inputEvent.target.checked)} /><span className="event-checkbox" /><span>Allow volunteers to overlap at this event</span></label>
          {mode === 'create' && <>
            <label htmlFor="event-recurrence">Repeat</label><select id="event-recurrence" value={recurrence} onChange={(inputEvent) => { setRecurrence(inputEvent.target.value as Recurrence); setFailedDates([]); setSeriesId(null); setCreatedDates([]); setExistingDates([]) }} disabled={editingFrozen}><option value="none">Does not repeat</option><option value="weekly">Every week</option><option value="fortnightly">Every 2 weeks</option></select>
            {recurrence !== 'none' && <><label htmlFor="occurrence-count">How many occurrences? <span>(max 26)</span></label><input id="occurrence-count" type="number" min={1} max={26} value={occurrenceCount} onChange={(inputEvent) => setOccurrenceCount(Math.max(1, Math.min(26, Number(inputEvent.target.value))))} disabled={editingFrozen} /><div className="date-preview"><strong>Dates to create</strong><ol>{dates.map((date) => <li key={date}>{formatDateLabel(date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</li>)}</ol></div></>}
          </>}
        </fieldset>
        {seriesId && <div className="series-create-results" role="status">
          {createdDates.length > 0 && <p><strong>Created:</strong> {createdDates.map((date) => formatDateLabel(date, { month: 'short', day: 'numeric', year: 'numeric' })).join(', ')}</p>}
          {existingDates.length > 0 && <p><strong>Already existed; no duplicate created:</strong> {existingDates.map((date) => formatDateLabel(date, { month: 'short', day: 'numeric', year: 'numeric' })).join(', ')}</p>}
          {failedDates.length > 0 && <><p><strong>Failed:</strong></p><ul>{failedDates.map((failure) => <li key={failure.date}>{formatDateLabel(failure.date, { month: 'short', day: 'numeric', year: 'numeric' })} — {failure.message}</li>)}</ul></>}
          {failedDates.length === 0 && createdDates.length + existingDates.length > 0 && <p className="series-all-created">All requested dates are accounted for.</p>}
        </div>}
        <div className="event-editor-actions">
          {!oneSaved && <button className="primary-button" type="submit" disabled={busy || structureLoading || !canSubmit || (mode === 'create' && !hasSlots) || (seriesId !== null && failedDates.length === 0)}>{busy ? 'Saving…' : canRetry ? 'Retry failed dates' : mode === 'edit' ? 'Save changes' : recurrence === 'none' ? 'Create event' : 'Create recurring events'}<DirectionalIcon /></button>}
          <button className="cancel-button" type="button" onClick={onClose} disabled={busy}>{oneSaved || (seriesId !== null && failedDates.length === 0) ? 'Done' : 'Cancel'}</button>
        </div>
      </form>
      </>}
    </aside>
  </div>
}

function EventSaveSuccess({ mode, title, eventType, date, startTime, count, eventId, onClose, onCreateAnother }: { mode: 'create' | 'edit'; title: string; eventType: string; date: string; startTime: string; count: number; eventId: string | null; onClose: () => void; onCreateAnother: () => void }) {
  const primary = useRef<HTMLAnchorElement | HTMLButtonElement>(null)
  useEffect(() => { primary.current?.focus() }, [])
  return <section className="event-success-state" role="status" aria-live="polite" tabIndex={-1}>
    <div className="event-success-icon"><StandardIcon name="check" /></div><h3>{mode === 'edit' ? 'Event updated' : 'Event created'}</h3>
    <dl className="event-success-summary"><div><dt>Title</dt><dd>{title}</dd></div><div><dt>Type</dt><dd>{eventType}</dd></div><div><dt>Date</dt><dd>{date}</dd></div><div><dt>Time</dt><dd>{startTime || 'All day'}</dd></div>{count > 1 && <div><dt>Events created</dt><dd>{count}</dd></div>}</dl>
    <div className="event-success-actions">{mode === 'edit' ? <button ref={primary as React.RefObject<HTMLButtonElement>} className="primary-button" type="button" onClick={onClose}>Close</button> : <><Link ref={primary as React.RefObject<HTMLAnchorElement>} className="primary-button" to={eventId ? `/schedule/event/${eventId}?month=${date.slice(0, 7)}` : '/schedule'}>Assign volunteers <DirectionalIcon /></Link><button className="secondary-button" type="button" onClick={onCreateAnother}>Create another</button><button className="ghost-button" type="button" onClick={onClose}>Close</button></>}</div>
  </section>
}

function EventDetailsPanel({ event, slots, filledCount, isAdmin, churchId, busy, actionError, onClose, onEdit, onDelete, onDeleteSeries }: { event: ScheduleEvent; slots: EventSlot[]; filledCount: number; isAdmin: boolean; churchId: string; busy: boolean; actionError: string; onClose: () => void; onEdit: () => void; onDelete: () => void; onDeleteSeries: () => void }) {
  const { membership, role } = useAuth()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [assignmentData, setAssignmentData] = useState<Awaited<ReturnType<typeof loadSlotAssignmentWorkspace>> | null>(null)
  const [assignmentError, setAssignmentError] = useState('')
  const [assignmentBusy, setAssignmentBusy] = useState(false)
  const [seriesCount, setSeriesCount] = useState<number | null>(null)
  const [seriesCountLoading, setSeriesCountLoading] = useState(false)
  const [seriesError, setSeriesError] = useState('')
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)
  const reloadAssignments = useCallback(() => {
    setAssignmentError('')
    return loadSlotAssignmentWorkspace(churchId, event.id, membership?.id ?? null).then((data) => {
      setAssignmentData(data)
      if (!data.assignments.length) console.warn(`[Sundayed] Event ${event.id}: 0 assignments loaded`)
      if (!data.volunteers.length) console.warn(`[Sundayed] Event ${event.id}: 0 active volunteers loaded`)
      if (!slots.length) console.warn(`[Sundayed] Event ${event.id}: 0 roles loaded`)
      const candidateCount = slots.reduce((count, slot) => count + data.volunteers.filter((volunteer) => slot.tag_id && data.volunteerTags.some((tag) => tag.volunteer_id === volunteer.id && tag.tag_id === slot.tag_id)).length, 0)
      if (slots.length && !candidateCount) console.warn(`[Sundayed] Event ${event.id}: 0 role candidates loaded`)
    }).catch((error: unknown) => setAssignmentError(errorMessage(error)))
  }, [churchId, event.id, membership?.id, slots.length])
  useEffect(() => { void reloadAssignments() }, [reloadAssignments])
  const groups = useMemo(() => groupEventSlotsByMinistry(slots, assignmentData?.nodes ?? [], assignmentData?.assignments ?? []), [slots, assignmentData?.nodes, assignmentData?.assignments])
  const [expandedMinistries, setExpandedMinistries] = useState<Set<string>>(new Set())
  const hasEditableRoles = Boolean(assignmentData && (isAdmin || slots.some((slot) => {
    return isNodeWithinScope(slot.node_id, assignmentData.ministryNodeIds, assignmentData.nodes)
  })))
  const assignmentHref = `/schedule/event/${event.id}?month=${event.event_date.slice(0, 7)}`

  async function restoreRoles() {
    setAssignmentBusy(true)
    setAssignmentError('')
    try { await addMissingEventRoles(churchId, event.id); await reloadAssignments() }
    catch (error) { setAssignmentError(errorMessage(error)); setAssignmentBusy(false) }
  }

  async function prepareSeriesDelete() {
    if (!event.series_id) return
    setSeriesCountLoading(true)
    setSeriesError('')
    try {
      const series = await loadScheduleSeries(churchId, event.series_id)
      setSeriesCount(series.filter((item) => item.event_date >= event.event_date).length)
    } catch (error) {
      setSeriesError(errorMessage(error))
    } finally {
      setSeriesCountLoading(false)
    }
  }

  return <div className="schedule-modal-backdrop" role="presentation" onMouseDown={(click) => { if (click.target === click.currentTarget && !busy) onClose() }}>
    <aside ref={dialogRef} tabIndex={-1} className="event-detail-panel" role="dialog" aria-modal="true" aria-labelledby="event-detail-title">
      <div className="event-editor-heading event-detail-heading"><div><p className="eyebrow">EVENT DETAILS</p><h2 id="event-detail-title">{event.title}</h2><div className="event-detail-status"><span className="event-type-chip">{event.event_type}</span>{event.series_id && <span className="event-series-chip"><StandardIcon name="refresh" /> Recurring series</span>}</div></div><button className="close-editor" type="button" aria-label="Close" onClick={onClose} disabled={busy}><StandardIcon name="close" /></button></div>
      <dl className="event-detail-grid event-detail-facts"><div><dt>Date</dt><dd>{formatDateLabel(event.event_date, { month: 'short', day: 'numeric', year: 'numeric' })}</dd></div><div><dt>Time</dt><dd>{event.start_time ? formatTime(event.start_time) : 'All day'}</dd></div><div><dt>Overlap</dt><dd>{event.allow_overlap ? 'Allowed' : 'No overlap'}</dd></div><div><dt>Roles filled</dt><dd>{filledCount}/{slots.length}</dd></div></dl>
      <div className="event-detail-actions">
        {(isAdmin || role === 'leader') && <Link className="primary-button event-assign-link" to={assignmentHref}>{hasEditableRoles ? 'Assign volunteers' : 'View assignments'}<DirectionalIcon /></Link>}
        {isAdmin && <><button className="secondary-button event-edit-button" type="button" onClick={onEdit} disabled={busy}>Edit event</button><details className="event-more-menu"><summary aria-label="More event actions" title="More actions">…</summary><div role="menu"><button role="menuitem" type="button" onClick={(click) => { click.currentTarget.closest('details')?.removeAttribute('open'); setConfirmDelete(true); setSeriesCount(null); setSeriesError('') }}>Delete this event</button>{event.series_id && <button role="menuitem" type="button" onClick={(click) => { click.currentTarget.closest('details')?.removeAttribute('open'); setConfirmDelete(false); setSeriesCount(null); void prepareSeriesDelete() }}>{seriesCountLoading ? 'Counting series…' : 'Delete this and all later events in the series'}</button>}</div></details></>}
      </div>
      {event.notes && <div className="event-notes event-detail-notes"><h3>Notes</h3><p>{event.notes}</p></div>}
      <div className="event-slots-section">
        <h3>Roles · {filledCount}/{slots.length} filled</h3>
        {assignmentError ? <p className="message error" role="alert">{assignmentError} <button type="button" onClick={() => void reloadAssignments()}>Retry</button></p>
          : !assignmentData ? <p>Loading roles and volunteers…</p>
          : groups.length === 0 ? <div className="no-event-slot-rows"><p>This event has no roles yet. The ministry structure had no roles when the event was created.</p>{isAdmin && <><button className="primary-button" type="button" onClick={() => void restoreRoles()} disabled={assignmentBusy}>Add missing roles from structure</button><Link to="/structure">Open Structure</Link></>}</div>
          : groups.map((ministry) => <section className="event-ministry-group" key={ministry.id}><button type="button" className="event-ministry-toggle" aria-expanded={expandedMinistries.has(ministry.id)} onClick={() => setExpandedMinistries((current) => { const next = new Set(current); if (next.has(ministry.id)) next.delete(ministry.id); else next.add(ministry.id); return next })}><span>{ministry.name}</span><span>{ministry.filled}/{ministry.slots.length}</span><span aria-hidden="true"><DirectionalIcon direction={expandedMinistries.has(ministry.id) ? 'down' : 'next'} size={16} /></span></button>{expandedMinistries.has(ministry.id) && <div className="event-ministry-content">{ministry.direct.length > 0 && <ul>{ministry.direct.map((slot) => renderEventRole(slot, assignmentData, assignmentHref))}</ul>}{ministry.branches.map((branch) => <div className="event-branch-group" key={branch.label}><h4>{branch.label}</h4><ul>{branch.slots.map((slot) => renderEventRole(slot, assignmentData, assignmentHref))}</ul></div>)}</div>}</section>)}
      </div>
      {seriesError && <p className="message error" role="alert">{seriesError}</p>}
      {actionError && <p className="message error" role="alert">{actionError}</p>}
      {confirmDelete && isAdmin && <div className="event-confirm-box"><p>Delete <strong>{event.title}</strong>? Its assignments will be removed.</p><button className="danger-button" type="button" onClick={onDelete} disabled={busy}>{busy ? 'Deleting…' : 'Delete event'}</button><button className="cancel-button" type="button" onClick={() => setConfirmDelete(false)} disabled={busy}>Cancel</button></div>}
      {seriesCount !== null && isAdmin && <div className="event-confirm-box series-confirm-box"><p>Delete this event and all later events in this series? <strong>{seriesCount} {seriesCount === 1 ? 'event' : 'events'}</strong> will be deleted, and their assignments will be removed.</p><button className="danger-button" type="button" onClick={onDeleteSeries} disabled={busy}>{busy ? 'Deleting…' : `Delete ${seriesCount} events`}</button><button className="cancel-button" type="button" onClick={() => setSeriesCount(null)} disabled={busy}>Cancel</button></div>}
    </aside>
  </div>
}

type EventMinistryGroup = {
  id: string
  name: string
  order: number
  slots: EventSlot[]
  direct: EventSlot[]
  branches: { label: string; order: number; slots: EventSlot[] }[]
  filled: number
}

function groupEventSlotsByMinistry(slots: EventSlot[], nodes: MinistryNode[], assignments: { slot_id: string }[] = []): EventMinistryGroup[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const groups = new Map<string, EventMinistryGroup>()
  for (const slot of [...slots].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))) {
    const chain: MinistryNode[] = []
    let current = slot.node_id ? byId.get(slot.node_id) : undefined
    while (current) {
      chain.unshift(current)
      current = current.parent_id ? byId.get(current.parent_id) : undefined
    }
    const root = chain[0]
    const labelParts = (slot.group_label ?? '').split(' > ').map((part) => part.trim()).filter(Boolean)
    const ministryName = root?.name ?? labelParts[0] ?? 'Other roles'
    const ministryId = root?.id ?? `fallback:${ministryName}`
    let group = groups.get(ministryId)
    if (!group) {
      group = { id: ministryId, name: ministryName, order: root?.sort_order ?? Number.MAX_SAFE_INTEGER, slots: [], direct: [], branches: [], filled: 0 }
      groups.set(ministryId, group)
    }
    group.slots.push(slot)
    if (assignments.some((assignment) => assignment.slot_id === slot.id)) group.filled += 1
    const treeBranches = chain.slice(1, -1).filter((node) => node.tag_id === null)
    const savedBranchPath = labelParts[0]?.toLocaleLowerCase() === ministryName.toLocaleLowerCase() ? labelParts.slice(1).join(' > ') : labelParts.join(' > ')
    const branchLabel = savedBranchPath || treeBranches.map((node) => node.name).join(' > ')
    if (!branchLabel) {
      group.direct.push(slot)
      continue
    }
    let branch = group.branches.find((item) => item.label === branchLabel)
    if (!branch) {
      branch = { label: branchLabel, order: treeBranches[0]?.sort_order ?? slot.sort_order, slots: [] }
      group.branches.push(branch)
    }
    branch.slots.push(slot)
  }
  return [...groups.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)).map((group) => ({
    ...group,
    branches: group.branches.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)),
  }))
}

function renderEventRole(slot: EventSlot, data: Awaited<ReturnType<typeof loadSlotAssignmentWorkspace>>, assignmentHref: string) {
  const current = data.assignments.find((item) => item.slot_id === slot.id)
  const assignedName = current ? data.volunteers.find((volunteer) => volunteer.id === current.volunteer_id)?.name ?? 'Assigned volunteer' : 'Open'
  return <li key={slot.id}><Link className="event-role-link" to={`${assignmentHref}&role=${encodeURIComponent(slot.id)}`}><strong>{slot.label}</strong><span className={current ? '' : 'event-role-open'}>{assignedName}</span></Link></li>
}

function DayEventsPanel({ date, events, filledCounts, slots, onClose, onSelect }: { date: string; events: ScheduleEvent[]; filledCounts: Record<string, number>; slots: EventSlot[]; onClose: () => void; onSelect: (event: ScheduleEvent) => void }) {
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)
  return <div className="schedule-modal-backdrop" role="presentation" onMouseDown={(click) => { if (click.target === click.currentTarget) onClose() }}><aside ref={dialogRef} tabIndex={-1} className="event-detail-panel day-events-panel" role="dialog" aria-modal="true" aria-labelledby="day-events-title">
    <div className="event-editor-heading"><div><p className="eyebrow">DAY EVENTS</p><h2 id="day-events-title">{formatDateLabel(date, { weekday: 'long', month: 'long', day: 'numeric' })}</h2></div><button className="close-editor" type="button" aria-label="Close" onClick={onClose}><StandardIcon name="close" /></button></div>
    <div className="day-modal-list">{events.map((event) => <button className="selected-event-card" key={event.id} type="button" onClick={() => onSelect(event)}><span className="selected-event-time">{event.start_time ? formatTime(event.start_time) : 'All day'}</span><span className="selected-event-main"><strong>{event.title}</strong><small>{event.event_type}</small></span><span className="selected-event-count">{filledCounts[event.id] ?? 0}/{slots.filter((slot) => slot.event_id === event.id).length} filled</span><span className="selected-event-arrow"><DirectionalIcon direction="next" size={16} /></span></button>)}</div>
  </aside></div>
}

function makeOccurrences(startDate: string, recurrence: Recurrence, count: number) {
  if (!startDate) return []
  const interval = recurrence === 'weekly' ? 7 : recurrence === 'fortnightly' ? 14 : 0
  const total = Math.max(1, Math.min(26, count))
  return Array.from({ length: recurrence === 'none' ? 1 : total }, (_, index) => addCalendarDays(startDate, interval * index))
}

function makeMonthGrid(year: number, month: number) {
  const first = { year, month, day: 1 }
  const start = addCalendarDays(dateKey(first), -weekday(first))
  const cells = Math.ceil((weekday(first) + daysInMonth(year, month)) / 7) * 7
  return Array.from({ length: cells }, (_, index) => {
    const key = addCalendarDays(start, index)
    return { ...dateParts(key), key }
  })
}

function addCalendarDays(key: string, amount: number) {
  let { year, month, day } = dateParts(key)
  const direction = amount < 0 ? -1 : 1
  for (let step = 0; step < Math.abs(amount); step += 1) {
    day += direction
    if (direction > 0 && day > daysInMonth(year, month)) {
      day = 1
      month += 1
      if (month > 12) { month = 1; year += 1 }
    } else if (direction < 0 && day < 1) {
      month -= 1
      if (month < 1) { month = 12; year -= 1 }
      day = daysInMonth(year, month)
    }
  }
  return dateKey({ year, month, day })
}

function dateParts(value: string): CalendarDate {
  const [year, month, day] = value.split('-').map(Number)
  return { year, month, day }
}

function dateKey(date: CalendarDate) {
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`
}

function getTodayParts(): CalendarDate {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

function nextSunday(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  const current = new Date(Date.UTC(year, month - 1, day))
  const daysForward = 7 - current.getUTCDay()
  current.setUTCDate(current.getUTCDate() + daysForward)
  return `${current.getUTCFullYear()}-${String(current.getUTCMonth() + 1).padStart(2, '0')}-${String(current.getUTCDate()).padStart(2, '0')}`
}

function weekday(date: CalendarDate) {
  return new Date(date.year, date.month - 1, date.day).getDay()
}

function daysInMonth(year: number, month: number) {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

function shiftCalendarMonth(year: number, month: number, delta: number) {
  let nextMonth = month + delta
  let nextYear = year
  while (nextMonth < 1) { nextMonth += 12; nextYear -= 1 }
  while (nextMonth > 12) { nextMonth -= 12; nextYear += 1 }
  return { year: nextYear, month: nextMonth }
}

function formatMonth(year: number, month: number) {
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1))
}

function formatDateLabel(value: string, options: Intl.DateTimeFormatOptions) {
  const { year, month, day } = dateParts(value)
  return new Intl.DateTimeFormat(undefined, options).format(new Date(year, month - 1, day))
}

function formatTime(value: string) {
  const [hourText, minuteText = '00'] = value.split(':')
  const hour = Number(hourText)
  const minute = Number(minuteText)
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const twelveHour = hour % 12 || 12
  return `${twelveHour}:${String(minute).padStart(2, '0')} ${suffix}`
}

function compareEventTime(a: ScheduleEvent, b: ScheduleEvent) {
  const first = a.start_time?.slice(0, 5) ?? '99:99'
  const second = b.start_time?.slice(0, 5) ?? '99:99'
  return first.localeCompare(second) || a.title.localeCompare(b.title)
}

function monthKey(year: number, month: number) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
}

function parseMonthKey(value: string | null) {
  const match = value?.match(/^(\d{4})-(\d{2})$/)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  return month >= 1 && month <= 12 ? { year, month } : null
}

function calendarWeekRange(value: string) {
  if (!isDateKey(value)) return { start: '', end: '' }
  const sunday = addCalendarDays(value, -weekday(dateParts(value)))
  return { start: sunday, end: addCalendarDays(sunday, 6) }
}

function calendarMonthRange(value: string) {
  if (!isMonthKey(value)) return { start: '', end: '' }
  const [year, month] = value.split('-').map(Number)
  return { start: `${value}-01`, end: `${value}-${String(daysInMonth(year, month)).padStart(2, '0')}` }
}

function isDateKey(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return false
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3])
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)
}

function isMonthKey(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})$/)
  if (!match) return false
  const month = Number(match[2])
  return month >= 1 && month <= 12
}

function moveByWeek(eventDate: string, sourceAnchor: string, targetAnchor: string) {
  const sourceStart = calendarWeekRange(sourceAnchor).start
  const targetStart = calendarWeekRange(targetAnchor).start
  return addCalendarDays(targetStart, dateOrdinal(eventDate) - dateOrdinal(sourceStart))
}

function mapWeekdayOccurrence(eventDate: string, targetMonth: string) {
  const { year, month, day } = dateParts(eventDate)
  const [targetYear, targetMonthNumber] = targetMonth.split('-').map(Number)
  const targetFirst = { year: targetYear, month: targetMonthNumber, day: 1 }
  const weekdayIndex = weekday({ year, month, day })
  const occurrence = Math.floor((day - 1) / 7)
  const matchedDay = 1 + ((weekdayIndex - weekday(targetFirst) + 7) % 7) + occurrence * 7
  if (matchedDay > daysInMonth(targetYear, targetMonthNumber)) return null
  return dateKey({ year: targetYear, month: targetMonthNumber, day: matchedDay })
}

function dateOrdinal(value: string) {
  const { year, month, day } = dateParts(value)
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

function timeKey(value: string | null) {
  return value?.slice(0, 5) ?? ''
}
