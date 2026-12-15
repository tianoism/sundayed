import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  createScheduleEvent,
  deleteScheduleEvent,
  deleteScheduleSeries,
  loadScheduleRange,
  loadScheduleSeries,
  loadStructure,
  updateScheduleEvent,
} from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import type { EventSlot, ScheduleEvent, ScheduleEventInput } from '../lib/types'

type CalendarDate = { year: number; month: number; day: number }
type Recurrence = 'none' | 'weekly' | 'fortnightly'
type DateFailure = { date: string; message: string }

const eventTypes = ['Sunday Service', 'Youth Service', 'Worship Night', 'Rehearsal', 'Link Up', 'Special Event']
const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function SchedulePage() {
  const { church, role } = useAuth()
  const isAdmin = role === 'admin'
  const today = getTodayParts()
  const todayKey = dateKey(today)
  const [month, setMonth] = useState({ year: today.year, month: today.month })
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
    setSelectedDate(dateKey({ ...next, day: 1 }))
    setDayListDate(null)
  }

  function goToday() {
    const current = getTodayParts()
    setMonth({ year: current.year, month: current.month })
    setSelectedDate(dateKey(current))
    setDayListDate(null)
  }

  function selectDay(day: CalendarDate) {
    const key = dateKey(day)
    setSelectedDate(key)
    setDayListDate(null)
    if (isAdmin && (eventsByDate.get(key)?.length ?? 0) === 0) setCreatingDate(key)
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
        <div><p className="eyebrow"><span className="eyebrow-dot" /> YOUR CHURCH</p><h1>Schedule</h1><p>See what’s coming up in your community.</p></div>
        <div className="schedule-heading-actions"><Link className="secondary-button schedule-image-link" to={`/schedule/image?month=${month.year}-${String(month.month).padStart(2, '0')}`}>Schedule image</Link>{isAdmin && <button className="primary-button create-event-button" type="button" onClick={() => setCreatingDate(dateKey({ ...month, day: 1 }))}>+ Create event</button>}</div>
      </div>
      {!isAdmin && <div className="readonly-note"><span aria-hidden="true">◉</span> Your schedule is read-only.</div>}
      {error && <div className="message error schedule-error" role="alert"><span>{error}</span><button type="button" className="inline-retry" onClick={() => void refresh()} disabled={loading || busy}>Reload</button></div>}

      <section className="calendar-card">
        <div className="calendar-toolbar">
          <div className="calendar-title"><h2>{monthTitle}</h2>{loading && <span className="calendar-loading-label">Loading…</span>}</div>
          <div className="calendar-navigation"><button type="button" aria-label="Previous month" onClick={() => shiftMonth(-1)}>‹</button><button className="today-button" type="button" onClick={goToday}>Today</button><button type="button" aria-label="Next month" onClick={() => shiftMonth(1)}>›</button></div>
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
                  {event.start_time && <time>{formatTime(event.start_time)}</time>}<span>{event.title}</span>
                </button>)}
                {dayEvents.length > 3 && <button className="more-events" type="button" onClick={(click) => { click.stopPropagation(); setDayListDate(day.key) }}>+{dayEvents.length - 3} more</button>}
              </div>
              <div className="day-dots" aria-hidden="true">{dayEvents.slice(0, 5).map((event) => <i key={event.id} />)}{dayEvents.length > 5 && <b>+</b>}</div>
            </div>
          })}
        </div>
      </section>

      <section className="selected-day-events">
        <div className="selected-day-heading"><div><p className="eyebrow">SELECTED DAY</p><h2>{selectedLabel}</h2></div>{isAdmin && <button className="secondary-button selected-add-event" type="button" onClick={() => setCreatingDate(selectedDate)}>+ Add event</button>}</div>
        {selectedDayEvents.length === 0 ? <p className="selected-day-empty">No events for this day.</p> : <div className="selected-event-cards">{selectedDayEvents.map((event) => <button className="selected-event-card" key={event.id} type="button" onClick={() => setSelectedEvent(event)}><span className="selected-event-time">{event.start_time ? formatTime(event.start_time) : 'All day'}</span><span className="selected-event-main"><strong>{event.title}</strong><small>{event.event_type}</small></span><span className="selected-event-count">{filledCounts[event.id] ?? 0}/{slots.filter((slot) => slot.event_id === event.id).length} filled</span><span className="selected-event-arrow">›</span></button>)}</div>}
      </section>

      {creatingDate && <EventForm key={`create-${creatingDate}`} mode="create" churchId={church?.id ?? ''} initialDate={creatingDate} isAdmin={isAdmin} onClose={() => setCreatingDate(null)} onSaved={refresh} />}
      {editingEvent && <EventForm key={`edit-${editingEvent.id}`} mode="edit" churchId={church?.id ?? ''} initialDate={editingEvent.event_date} event={editingEvent} isAdmin={isAdmin} onClose={() => setEditingEvent(null)} onSaved={async () => { await refresh(); setEditingEvent(null); setSelectedEvent(null) }} />}
      {selectedEvent && <EventDetailsPanel event={selectedEvent} slots={slots.filter((slot) => slot.event_id === selectedEvent.id)} filledCount={filledCounts[selectedEvent.id] ?? 0} isAdmin={isAdmin} churchId={church?.id ?? ''} busy={busy} actionError={error} onClose={() => setSelectedEvent(null)} onEdit={() => { setEditingEvent(selectedEvent); setSelectedEvent(null) }} onDelete={() => void handleDelete(selectedEvent)} onDeleteSeries={() => void handleDeleteSeries(selectedEvent)} />}
      {dayListDate && <DayEventsPanel date={dayListDate} events={dayListEvents} filledCounts={filledCounts} slots={slots} onClose={() => setDayListDate(null)} onSelect={(event) => { setDayListDate(null); setSelectedEvent(event) }} />}
    </section>
  )
}

function EventForm({ mode, churchId, initialDate, event, isAdmin, onClose, onSaved }: { mode: 'create' | 'edit'; churchId: string; initialDate: string; event?: ScheduleEvent; isAdmin: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [title, setTitle] = useState(event?.title ?? '')
  const [eventType, setEventType] = useState(event?.event_type ?? '')
  const [eventDate, setEventDate] = useState(event?.event_date ?? initialDate)
  const [startTime, setStartTime] = useState((event?.start_time ?? '').slice(0, 5))
  const [notes, setNotes] = useState(event?.notes ?? '')
  const [allowOverlap, setAllowOverlap] = useState(event?.allow_overlap ?? false)
  const [recurrence, setRecurrence] = useState<Recurrence>('none')
  const [occurrenceCount, setOccurrenceCount] = useState(4)
  const [structureLoading, setStructureLoading] = useState(mode === 'create')
  const [hasSlots, setHasSlots] = useState(mode === 'edit')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [oneSaved, setOneSaved] = useState(false)
  const [seriesId, setSeriesId] = useState<string | null>(null)
  const [failedDates, setFailedDates] = useState<DateFailure[]>([])
  const [createdDates, setCreatedDates] = useState<string[]>([])
  const [existingDates, setExistingDates] = useState<string[]>([])

  useEffect(() => {
    if (mode !== 'create' || !churchId) return
    let active = true
    loadStructure(churchId).then((structure) => {
      if (active) setHasSlots(structure.nodes.some((node) => node.tag_id !== null))
    }).catch((structureError: unknown) => {
      if (active) setError(errorMessage(structureError))
    }).finally(() => { if (active) setStructureLoading(false) })
    return () => { active = false }
  }, [churchId, mode])

  const dates = useMemo(() => makeOccurrences(eventDate, recurrence, recurrence === 'none' ? 1 : occurrenceCount), [eventDate, recurrence, occurrenceCount])
  const editingFrozen = Boolean(seriesId)

  function eventInput(date: string, currentSeriesId: string | null): ScheduleEventInput {
    return {
      title: title.trim(),
      event_type: eventType.trim(),
      event_date: date,
      start_time: startTime || null,
      allow_overlap: allowOverlap,
      notes: notes.trim() || null,
      series_id: currentSeriesId,
    }
  }

  async function saveSingle() {
    setBusy(true)
    setError('')
    try {
      if (mode === 'edit' && event) await updateScheduleEvent(churchId, event, eventInput(eventDate, event.series_id))
      else await createScheduleEvent(eventInput(eventDate, null))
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
    try {
      const existing = await loadScheduleSeries(churchId, currentSeriesId)
      const knownDates = new Set(existing.map((item) => item.event_date))
      for (const date of datesToTry) {
        if (knownDates.has(date)) {
          nextExisting.add(date)
          continue
        }
        try {
          await createScheduleEvent(eventInput(date, currentSeriesId))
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
  }

  async function submit(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault()
    if (!isAdmin) return
    if (!title.trim() || !eventType.trim()) { setError('Enter an event title and type.'); return }
    if (mode === 'create' && !hasSlots) { setError('Add at least one slot to your church structure before creating an event.'); return }
    if (mode === 'edit') { await saveSingle(); return }
    if (recurrence === 'none') { await saveSingle(); return }
    await saveSeries(dates)
  }

  const canRetry = mode === 'create' && Boolean(seriesId) && failedDates.length > 0
  const inputsDisabled = busy || oneSaved || editingFrozen || !isAdmin

  return <div className="schedule-modal-backdrop" role="presentation">
    <aside className="event-editor" role="dialog" aria-modal="true" aria-labelledby="event-editor-heading">
      <div className="event-editor-heading"><div><p className="eyebrow">SCHEDULE</p><h2 id="event-editor-heading">{mode === 'edit' ? 'Edit event' : 'Create event'}</h2></div><button className="close-editor" type="button" aria-label="Close" onClick={onClose} disabled={busy}>×</button></div>
      {mode === 'create' && structureLoading && <p className="structure-check-loading">Checking your church structure…</p>}
      {mode === 'create' && !structureLoading && !hasSlots && <div className="no-event-slots"><p>This church has no slots in its structure yet. Add tagged slots before creating an event.</p><Link to="/structure">Go to Structure <span aria-hidden="true">→</span></Link></div>}
      {error && <p className="message error event-form-error" role="alert">{error}</p>}
      {oneSaved && <p className="message success event-form-success" role="status">{mode === 'edit' ? 'Event changes saved.' : 'Event created.'}</p>}
      <form className="event-form" onSubmit={(formEvent) => void submit(formEvent)}>
        <fieldset disabled={inputsDisabled || structureLoading || (mode === 'create' && !hasSlots)}>
          <label htmlFor="event-title">Title</label><input id="event-title" value={title} onChange={(inputEvent) => setTitle(inputEvent.target.value)} maxLength={120} required />
          <label htmlFor="event-type">Type</label><input id="event-type" list="event-type-suggestions" value={eventType} onChange={(inputEvent) => setEventType(inputEvent.target.value)} maxLength={80} required /><datalist id="event-type-suggestions">{eventTypes.map((type) => <option key={type} value={type} />)}</datalist>
          <div className="event-form-pair"><div><label htmlFor="event-date">Date</label><input id="event-date" type="date" value={eventDate} onChange={(inputEvent) => setEventDate(inputEvent.target.value)} required /></div><div><label htmlFor="event-time">Start time <span>(optional)</span></label><input id="event-time" type="time" value={startTime} onChange={(inputEvent) => setStartTime(inputEvent.target.value)} /></div></div>
          <label htmlFor="event-notes">Notes</label><textarea id="event-notes" value={notes} onChange={(inputEvent) => setNotes(inputEvent.target.value)} rows={3} maxLength={2000} />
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
          {!oneSaved && <button className="primary-button" type="submit" disabled={busy || structureLoading || (mode === 'create' && !hasSlots) || (seriesId !== null && failedDates.length === 0)}>{busy ? 'Saving…' : canRetry ? 'Retry failed dates' : mode === 'edit' ? 'Save changes' : recurrence === 'none' ? 'Create event' : 'Create recurring events'}<span aria-hidden="true">→</span></button>}
          <button className="cancel-button" type="button" onClick={onClose} disabled={busy}>{oneSaved || (seriesId !== null && failedDates.length === 0) ? 'Done' : 'Cancel'}</button>
        </div>
      </form>
    </aside>
  </div>
}

function EventDetailsPanel({ event, slots, filledCount, isAdmin, churchId, busy, actionError, onClose, onEdit, onDelete, onDeleteSeries }: { event: ScheduleEvent; slots: EventSlot[]; filledCount: number; isAdmin: boolean; churchId: string; busy: boolean; actionError: string; onClose: () => void; onEdit: () => void; onDelete: () => void; onDeleteSeries: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [seriesCount, setSeriesCount] = useState<number | null>(null)
  const [seriesCountLoading, setSeriesCountLoading] = useState(false)
  const [seriesError, setSeriesError] = useState('')
  const groups = useMemo(() => {
    const map = new Map<string, EventSlot[]>()
    for (const slot of [...slots].sort((a, b) => a.sort_order - b.sort_order)) {
      const label = slot.group_label?.trim() || 'Other slots'
      const group = map.get(label) ?? []
      group.push(slot)
      map.set(label, group)
    }
    return [...map.entries()]
  }, [slots])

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
    <aside className="event-detail-panel" role="dialog" aria-modal="true" aria-labelledby="event-detail-title">
      <div className="event-editor-heading"><div><p className="eyebrow">EVENT DETAILS</p><h2 id="event-detail-title">{event.title}</h2></div><button className="close-editor" type="button" aria-label="Close" onClick={onClose} disabled={busy}>×</button></div>
      <div className="event-type-chip">{event.event_type}</div>
      <dl className="event-detail-grid"><div><dt>Date</dt><dd>{formatDateLabel(event.event_date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</dd></div><div><dt>Time</dt><dd>{event.start_time ? formatTime(event.start_time) : 'No start time'}</dd></div><div><dt>Overlap</dt><dd>{event.allow_overlap ? 'Overlap allowed' : 'No overlap'}</dd></div><div><dt>Slots</dt><dd>{slots.length} total · {filledCount} filled</dd></div></dl>
      {event.series_id && <p className="series-note">↻ Part of a recurring series</p>}
      {event.notes && <div className="event-notes"><h3>Notes</h3><p>{event.notes}</p></div>}
      <div className="event-slots-section"><h3>Event slots</h3>{groups.length === 0 ? <p className="no-event-slot-rows">No slots are attached to this event.</p> : groups.map(([group, groupSlots]) => <div className="event-slot-group" key={group}><h4>{group}</h4><ul>{groupSlots.map((slot) => <li key={slot.id}>{slot.label}</li>)}</ul></div>)}</div>
      {seriesError && <p className="message error" role="alert">{seriesError}</p>}
      {actionError && <p className="message error" role="alert">{actionError}</p>}
      {isAdmin && <div className="event-detail-actions"><button className="secondary-button" type="button" onClick={onEdit} disabled={busy}>Edit event</button><button className="danger-button" type="button" onClick={() => { setConfirmDelete(true); setSeriesCount(null); setSeriesError('') }} disabled={busy}>Delete this event</button>{event.series_id && <button className="series-delete-button" type="button" onClick={() => { setConfirmDelete(false); setSeriesCount(null); void prepareSeriesDelete() }} disabled={busy || seriesCountLoading}>{seriesCountLoading ? 'Counting series…' : 'Delete this and all later events in the series'}</button>}</div>}
      {confirmDelete && isAdmin && <div className="event-confirm-box"><p>Delete <strong>{event.title}</strong>? Its assignments will be removed.</p><button className="danger-button" type="button" onClick={onDelete} disabled={busy}>{busy ? 'Deleting…' : 'Delete event'}</button><button className="cancel-button" type="button" onClick={() => setConfirmDelete(false)} disabled={busy}>Cancel</button></div>}
      {seriesCount !== null && isAdmin && <div className="event-confirm-box series-confirm-box"><p>Delete this event and all later events in this series? <strong>{seriesCount} {seriesCount === 1 ? 'event' : 'events'}</strong> will be deleted, and their assignments will be removed.</p><button className="danger-button" type="button" onClick={onDeleteSeries} disabled={busy}>{busy ? 'Deleting…' : `Delete ${seriesCount} events`}</button><button className="cancel-button" type="button" onClick={() => setSeriesCount(null)} disabled={busy}>Cancel</button></div>}
    </aside>
  </div>
}

function DayEventsPanel({ date, events, filledCounts, slots, onClose, onSelect }: { date: string; events: ScheduleEvent[]; filledCounts: Record<string, number>; slots: EventSlot[]; onClose: () => void; onSelect: (event: ScheduleEvent) => void }) {
  return <div className="schedule-modal-backdrop" role="presentation" onMouseDown={(click) => { if (click.target === click.currentTarget) onClose() }}><aside className="event-detail-panel day-events-panel" role="dialog" aria-modal="true" aria-labelledby="day-events-title">
    <div className="event-editor-heading"><div><p className="eyebrow">DAY EVENTS</p><h2 id="day-events-title">{formatDateLabel(date, { weekday: 'long', month: 'long', day: 'numeric' })}</h2></div><button className="close-editor" type="button" aria-label="Close" onClick={onClose}>×</button></div>
    <div className="day-modal-list">{events.map((event) => <button className="selected-event-card" key={event.id} type="button" onClick={() => onSelect(event)}><span className="selected-event-time">{event.start_time ? formatTime(event.start_time) : 'All day'}</span><span className="selected-event-main"><strong>{event.title}</strong><small>{event.event_type}</small></span><span className="selected-event-count">{filledCounts[event.id] ?? 0}/{slots.filter((slot) => slot.event_id === event.id).length} filled</span><span className="selected-event-arrow">›</span></button>)}</div>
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
