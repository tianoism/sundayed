import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import Papa from 'papaparse'
import { Link } from 'react-router-dom'
import { createTag, createVolunteer, deleteVolunteer, importVolunteerRows, loadVolunteerWorkspace, updateVolunteer } from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import { useDialogAccessibility } from '../lib/useDialogAccessibility'
import type { ChurchTag, Volunteer, VolunteerImportRow, VolunteerImportSummary, VolunteerInput, VolunteerWorkspace } from '../lib/types'
import { formatName, hasDuplicateName, nameKey } from '../lib/formatName'
import { duplicateNameMessage } from '../lib/nameErrors'
import { DirectionalIcon, StandardIcon } from './ui'

const emptyWorkspace: VolunteerWorkspace = { volunteers: [], tags: [], volunteerTags: [] }
type StatusFilter = 'active' | 'inactive' | 'all'
type CsvPreview = {
  rows: VolunteerImportRow[]
  duplicates: number
  errors: VolunteerImportRow[]
  unknownTags: string[]
  createCount: number
}

export default function VolunteersPage() {
  const { church, role } = useAuth()
  const isAdmin = role === 'admin'
  const [workspace, setWorkspace] = useState<VolunteerWorkspace>(emptyWorkspace)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')
  const [editingVolunteer, setEditingVolunteer] = useState<Volunteer | null | undefined>(undefined)
  const [deleteTarget, setDeleteTarget] = useState<Volunteer | null>(null)
  const [csvFileName, setCsvFileName] = useState('')
  const [csvPreview, setCsvPreview] = useState<CsvPreview | null>(null)
  const [csvError, setCsvError] = useState('')
  const [createMissingTags, setCreateMissingTags] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importSummary, setImportSummary] = useState<VolunteerImportSummary | null>(null)
  const [importUnknownTags, setImportUnknownTags] = useState<string[]>([])

  const refresh = useCallback(async () => {
    if (!church) return
    setLoading(true)
    setError('')
    try {
      setWorkspace(await loadVolunteerWorkspace(church.id))
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [church])

  useEffect(() => { void refresh() }, [refresh])

  const tagIdsByVolunteer = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const link of workspace.volunteerTags) {
      const ids = map.get(link.volunteer_id) ?? []
      ids.push(link.tag_id)
      map.set(link.volunteer_id, ids)
    }
    return map
  }, [workspace.volunteerTags])
  const tagById = useMemo(() => new Map(workspace.tags.map((tag) => [tag.id, tag])), [workspace.tags])
  const sortedVolunteers = useMemo(() => [...workspace.volunteers].sort((a, b) => a.name.localeCompare(b.name)), [workspace.volunteers])
  const filteredVolunteers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return sortedVolunteers.filter((volunteer) => {
      if (statusFilter === 'active' && !volunteer.active) return false
      if (statusFilter === 'inactive' && volunteer.active) return false
      if (query && !`${volunteer.name} ${volunteer.contact ?? ''}`.toLocaleLowerCase().includes(query)) return false
      if (tagFilter && !(tagIdsByVolunteer.get(volunteer.id) ?? []).includes(tagFilter)) return false
      return true
    })
  }, [sortedVolunteers, search, statusFilter, tagFilter, tagIdsByVolunteer])

  async function withAction(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
      await refresh()
      return true
    } catch (actionError) {
      setError(errorMessage(actionError))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveVolunteer(input: VolunteerInput) {
    if (!church) return false
    const current = editingVolunteer ?? null
    const normalizedInput = { ...input, name: formatName(input.name) }
    if (hasDuplicateName(normalizedInput.name, workspace.volunteers, current?.id)) return false
    const success = await withAction(async () => {
      if (current) await updateVolunteer(church.id, current, normalizedInput, tagIdsByVolunteer.get(current.id) ?? [])
      else await createVolunteer(church.id, normalizedInput)
    })
    if (success) setEditingVolunteer(undefined)
    return success
  }

  async function addTagFromEditor(name: string): Promise<ChurchTag> {
    if (!church) throw new Error('Your church could not be loaded.')
    const cleanName = formatName(name)
    if (hasDuplicateName(cleanName, workspace.tags)) throw new Error(duplicateNameMessage('tag', cleanName))
    setBusy(true)
    setError('')
    try {
      const tag = await createTag(church.id, cleanName)
      setWorkspace((current) => ({ ...current, tags: [...current.tags, tag].sort((a, b) => a.name.localeCompare(b.name)) }))
      return tag
    } catch (tagError) {
      setError(errorMessage(tagError))
      throw tagError
    } finally {
      setBusy(false)
    }
  }

  async function saveInactive(volunteer: Volunteer) {
    if (!church) return
    const input: VolunteerInput = {
      name: volunteer.name,
      contact: volunteer.contact ?? '',
      notes: volunteer.notes ?? '',
      active: false,
      tagIds: tagIdsByVolunteer.get(volunteer.id) ?? [],
    }
    const success = await withAction(async () => { await updateVolunteer(church.id, volunteer, input, input.tagIds) })
    if (success) setDeleteTarget(null)
  }

  async function removeVolunteer(volunteer: Volunteer) {
    if (!church) return
    const success = await withAction(async () => { await deleteVolunteer(church.id, volunteer, tagIdsByVolunteer.get(volunteer.id) ?? []) })
    if (success) setDeleteTarget(null)
  }

  async function handleCsvFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setCsvError('')
    setCsvPreview(null)
    setImportSummary(null)
    setImportUnknownTags([])
    setCreateMissingTags(false)
    if (!file) return
    setCsvFileName(file.name)
    try {
      const content = (await file.text()).replace(/^\uFEFF/, '')
      const parsed = Papa.parse<Record<string, string>>(content, {
        header: true,
        skipEmptyLines: false,
        transformHeader: (header) => header.trim().replace(/^\uFEFF/, '').toLocaleLowerCase(),
        transform: (cell) => cell.trim(),
      })
      const parseError = parsed.errors.find((item) => item.code !== 'TooFewFields')
      if (parseError) {
        setCsvError(parseError.message || 'Could not read this CSV file.')
        return
      }
      const fields = parsed.meta.fields ?? []
      if (!fields.includes('name')) {
        setCsvError('The CSV needs a “name” column. Use Download template to get the expected columns.')
        return
      }
      const rows = parsed.data.map((record, index) => ({
        rowNumber: index + 2,
        name: record.name ?? '',
        contact: record.contact ?? '',
        notes: record.notes ?? '',
        tagNames: (record.tags ?? '').split(';').map((tag) => tag.trim()).filter(Boolean),
      })).filter((row) => row.name || row.contact || row.notes || row.tagNames.length > 0)
      setCsvPreview(buildCsvPreview(rows, workspace.volunteers, workspace.tags))
    } catch (parseError) {
      setCsvError(errorMessage(parseError))
    }
  }

  async function importCsv() {
    if (!church || !csvPreview || importing) return
    setImporting(true)
    setCsvError('')
    setImportSummary(null)
    try {
      const summary = await importVolunteerRows(church.id, csvPreview.rows, isAdmin && createMissingTags)
      setImportSummary(summary)
      setImportUnknownTags(summary.unknownTagsSkipped)
      await refresh()
    } catch (importError) {
      setCsvError(errorMessage(importError))
    } finally {
      setImporting(false)
    }
  }

  return (
    <section className="volunteers-page">
      <div className="volunteers-heading">
        <div><p className="eyebrow"><span className="eyebrow-dot" /> VOLUNTEER CARE</p><h1>Volunteers</h1><p>Your church’s volunteer masterlist.</p></div>
        <div className="volunteer-heading-actions"><button className="secondary-button" type="button" onClick={() => downloadCsvTemplate()} disabled={busy}>Download template</button><button className="secondary-button" type="button" onClick={() => exportVolunteers(filteredVolunteers, tagIdsByVolunteer, tagById)} disabled={busy}>Export CSV</button><button className="primary-button" type="button" onClick={() => setEditingVolunteer(null)} disabled={busy}>+ Add volunteer</button></div>
      </div>

      {error && <div className="message error volunteer-error" role="alert"><span>{error}</span><button type="button" className="inline-retry" onClick={() => void refresh()} disabled={loading}>Reload</button></div>}
      {workspace.tags.length === 0 && <div className="volunteer-tags-note"><StandardIcon name="sparkles" /><p>No tags yet. An admin must create tags on the <Link to="/structure">Structure page</Link> first.</p></div>}

      <section className="volunteer-list-card">
        <div className="volunteer-list-heading"><div><h2>Masterlist</h2><p>{filteredVolunteers.length} shown <span>·</span> {workspace.volunteers.length} total</p></div><button className="refresh-volunteers" type="button" onClick={() => void refresh()} disabled={loading || busy}>{loading ? <><span className="loading-spinner" aria-hidden="true" />Refreshing</> : <><StandardIcon name="refresh" /> Refresh</>}</button></div>
        <div className="volunteer-filters">
          <label className="volunteer-search"><StandardIcon name="search" /><input type="search" autoComplete="off" placeholder="Search name or contact" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <label><span className="sr-only">Filter by tag</span><select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}><option value="">All tags</option>{workspace.tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}</select></label>
          <label><span className="sr-only">Filter by status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All statuses</option></select></label>
        </div>
        {loading && workspace.volunteers.length === 0 ? <div className="volunteer-loading"><span className="loading-mark"><StandardIcon name="sparkles" /></span><p>Loading volunteers…</p></div> : filteredVolunteers.length === 0 ? <div className="volunteer-empty"><div className="empty-illustration"><StandardIcon name="users" size={24} /></div><h3>{workspace.volunteers.length === 0 ? 'No volunteers yet' : 'No volunteers match'}</h3><p>{workspace.volunteers.length === 0 ? 'Add a volunteer to start your church masterlist.' : 'Try changing your search or filters.'}</p>{workspace.volunteers.length === 0 && <button className="primary-button" type="button" onClick={() => setEditingVolunteer(null)}>Add a volunteer <DirectionalIcon /></button>}</div> : <>
          <div className="volunteer-table-wrap"><table className="volunteer-table"><thead><tr><th>Name <StandardIcon name="sortUp" size={16} /></th><th>Contact</th><th>Tags</th><th>Status</th><th aria-label="Actions" /></tr></thead><tbody>{filteredVolunteers.map((volunteer) => <VolunteerTableRow key={volunteer.id} volunteer={volunteer} tagIds={tagIdsByVolunteer.get(volunteer.id) ?? []} tagById={tagById} onEdit={() => setEditingVolunteer(volunteer)} onDelete={() => setDeleteTarget(volunteer)} />)}</tbody></table></div>
          <div className="volunteer-cards">{filteredVolunteers.map((volunteer) => <VolunteerCard key={volunteer.id} volunteer={volunteer} tagIds={tagIdsByVolunteer.get(volunteer.id) ?? []} tagById={tagById} onEdit={() => setEditingVolunteer(volunteer)} onDelete={() => setDeleteTarget(volunteer)} />)}</div>
        </>}
      </section>

      <section className="csv-import-card">
        <div className="csv-import-intro"><div><p className="eyebrow">BULK ADD</p><h2>Import from CSV</h2><p>Upload a spreadsheet with <strong>name, contact, notes, tags</strong>. Separate multiple tags with semicolons.</p></div><span className="csv-icon"><StandardIcon name="upload" size={20} /></span></div>
        <div className="csv-upload-row"><label className="secondary-button file-picker">Choose CSV file<input type="file" accept=".csv,text/csv" onChange={(event) => void handleCsvFile(event)} /></label>{csvFileName && <span className="csv-filename">{csvFileName}</span>}</div>
        {csvError && <p className="message error csv-error" role="alert">{csvError}</p>}
        {csvPreview && <div className="csv-preview">
          <div className="preview-counts"><span><strong>{csvPreview.createCount}</strong> to create</span><span><strong>{csvPreview.duplicates}</strong> duplicates skipped</span><span><strong>{csvPreview.errors.length}</strong> rows with errors</span></div>
          {csvPreview.errors.length > 0 && <div className="csv-error-rows"><strong>Rows missing a name:</strong> {csvPreview.errors.map((row) => row.rowNumber).join(', ')}</div>}
          {csvPreview.unknownTags.length > 0 && <div className="unknown-tags"><strong>Unknown tags:</strong> {csvPreview.unknownTags.join(', ')}.{isAdmin ? <label className="create-tags-option"><input type="checkbox" checked={createMissingTags} onChange={(event) => setCreateMissingTags(event.target.checked)} /> Create missing tags</label> : <span className="skip-unknown-note"> These tags will be skipped; ask an admin to add them on Structure.</span>}</div>}
          <div className="csv-preview-table-wrap"><table className="csv-preview-table"><thead><tr><th>Row</th><th>Name</th><th>Contact</th><th>Tags</th><th>Preview</th></tr></thead><tbody>{csvPreview.rows.slice(0, 12).map((row) => <tr key={`${row.rowNumber}-${row.name}`}><td>{row.rowNumber}</td><td>{row.name || '—'}</td><td>{row.contact || '—'}</td><td>{row.tagNames.join('; ') || '—'}</td><td>{row.name ? isDuplicateInFile(row, csvPreview, workspace.volunteers) ? 'Duplicate' : 'Create' : 'Missing name'}</td></tr>)}</tbody></table></div>
          {csvPreview.rows.length > 12 && <p className="preview-more">Showing first 12 of {csvPreview.rows.length} rows.</p>}
          {importUnknownTags.length > 0 && <p className="skip-unknown-note">Skipped unknown tags: {importUnknownTags.join(', ')}</p>}
          {importSummary && <div className="import-summary" role="status"><strong>Import finished.</strong> Created {importSummary.created}, skipped {importSummary.duplicates} duplicates, and found {importSummary.errors} rows with errors.{importSummary.tagsCreated > 0 ? ` Created ${importSummary.tagsCreated} missing tags.` : ''}{importSummary.unknownTagsSkipped.length > 0 ? ` Skipped unknown tags: ${importSummary.unknownTagsSkipped.join(', ')}.` : ''}</div>}
          <button className="primary-button import-button" type="button" onClick={() => void importCsv()} disabled={importing || busy || csvPreview.createCount === 0}>{importing ? 'Importing…' : importSummary ? 'Import again' : 'Import volunteers'}<DirectionalIcon /></button>
        </div>}
      </section>

      {editingVolunteer !== undefined && <VolunteerEditor volunteer={editingVolunteer} tags={workspace.tags} tagIds={editingVolunteer ? tagIdsByVolunteer.get(editingVolunteer.id) ?? [] : []} volunteers={workspace.volunteers} isAdmin={isAdmin} busy={busy} onClose={() => setEditingVolunteer(undefined)} onSave={saveVolunteer} onCreateTag={addTagFromEditor} />}
      {deleteTarget && <DeleteVolunteerPanel volunteer={deleteTarget} busy={busy} onClose={() => setDeleteTarget(null)} onInactive={() => void saveInactive(deleteTarget)} onDelete={() => void removeVolunteer(deleteTarget)} />}

      <span className="sr-only">{loading ? 'Refreshing volunteer list' : ''}</span>
    </section>
  )
}

function VolunteerTableRow({ volunteer, tagIds, tagById, onEdit, onDelete }: { volunteer: Volunteer; tagIds: string[]; tagById: Map<string, ChurchTag>; onEdit: () => void; onDelete: () => void }) {
  return <tr><td className="volunteer-name-cell">{volunteer.name}</td><td>{volunteer.contact || '—'}</td><td><VolunteerTagChips tagIds={tagIds} tagById={tagById} /></td><td><StatusChip active={volunteer.active} /></td><td><div className="row-actions"><button type="button" onClick={onEdit}>Edit</button><button type="button" className="row-delete" onClick={onDelete}>Delete</button></div></td></tr>
}

function VolunteerCard({ volunteer, tagIds, tagById, onEdit, onDelete }: { volunteer: Volunteer; tagIds: string[]; tagById: Map<string, ChurchTag>; onEdit: () => void; onDelete: () => void }) {
  return <article className="volunteer-card"><div className="volunteer-card-heading"><div><h3>{volunteer.name}</h3><p>{volunteer.contact || 'No contact provided'}</p></div><StatusChip active={volunteer.active} /></div><VolunteerTagChips tagIds={tagIds} tagById={tagById} /><div className="volunteer-card-actions"><button type="button" onClick={onEdit}>Edit</button><button type="button" className="row-delete" onClick={onDelete}>Delete</button></div></article>
}

function VolunteerTagChips({ tagIds, tagById }: { tagIds: string[]; tagById: Map<string, ChurchTag> }) {
  const tags = tagIds.map((id) => tagById.get(id)).filter((tag): tag is ChurchTag => Boolean(tag))
  return <div className="volunteer-tag-chips">{tags.length ? tags.map((tag) => <span className="volunteer-tag-chip" key={tag.id}>{tag.name}</span>) : <span className="no-volunteer-tags">—</span>}</div>
}

function StatusChip({ active }: { active: boolean }) {
  return <span className={`volunteer-status ${active ? 'volunteer-active' : 'volunteer-inactive'}`}><span />{active ? 'Active' : 'Inactive'}</span>
}

function VolunteerEditor({ volunteer, tags, tagIds, volunteers, isAdmin, busy, onClose, onSave, onCreateTag }: {
  volunteer: Volunteer | null; tags: ChurchTag[]; tagIds: string[]; volunteers: Volunteer[]; isAdmin: boolean; busy: boolean; onClose: () => void
  onSave: (input: VolunteerInput) => Promise<boolean>; onCreateTag: (name: string) => Promise<ChurchTag>
}) {
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)
  const [name, setName] = useState(volunteer?.name ?? '')
  const [contact, setContact] = useState(volunteer?.contact ?? '')
  const [notes, setNotes] = useState(volunteer?.notes ?? '')
  const [active, setActive] = useState(volunteer?.active ?? true)
  const [selected, setSelected] = useState<Set<string>>(new Set(tagIds))
  const [tagSearch, setTagSearch] = useState('')
  const [newTagName, setNewTagName] = useState('')
  const [tagError, setTagError] = useState('')
  const [tagSaving, setTagSaving] = useState(false)
  const duplicate = hasDuplicateName(name, volunteers, volunteer?.id)
  const duplicateTag = hasDuplicateName(newTagName, tags)
  const filteredTags = tags.filter((tag) => tag.name.toLocaleLowerCase().includes(tagSearch.trim().toLocaleLowerCase()))

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await onSave({ name: formatName(name), contact, notes, active, tagIds: [...selected] })
  }

  async function addTag() {
    if (!newTagName.trim()) return
    setTagSaving(true)
    setTagError('')
    try {
      const tag = await onCreateTag(formatName(newTagName))
      setSelected((current) => new Set(current).add(tag.id))
      setNewTagName('')
    } catch (error) {
      setTagError(errorMessage(error))
    } finally {
      setTagSaving(false)
    }
  }

  function toggleTag(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return <div className="volunteer-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <aside ref={dialogRef} tabIndex={-1} className="volunteer-editor" role="dialog" aria-modal="true" aria-labelledby="volunteer-editor-title">
      <div className="editor-top"><div><p className="eyebrow">VOLUNTEER DETAILS</p><h2 id="volunteer-editor-title">{volunteer ? 'Edit volunteer' : 'Add volunteer'}</h2></div><button type="button" className="close-editor" aria-label="Close" onClick={onClose} disabled={busy}><StandardIcon name="close" /></button></div>
      <form className="volunteer-form" onSubmit={(event) => void save(event)}>
        <label htmlFor="volunteer-name">Name <span>*</span></label><input id="volunteer-name" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} onBlur={(event) => setName(formatName(event.target.value))} maxLength={120} required autoFocus />
        {duplicate && <p className="inline-field-error" role="status">{duplicateNameMessage('volunteer', name)}</p>}
        <label htmlFor="volunteer-contact">Contact</label><input id="volunteer-contact" autoComplete="off" value={contact} onChange={(event) => setContact(event.target.value)} maxLength={180} placeholder="Phone or email" />
        <label htmlFor="volunteer-notes">Notes</label><textarea id="volunteer-notes" autoComplete="off" value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} maxLength={2000} />
        <label className="active-toggle"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /><span className="toggle-track" /><span>Active volunteer</span></label>
        <div className="form-tag-heading"><label>Tags</label><span>{selected.size} selected</span></div>
        <label className="tag-search"><StandardIcon name="search" /><input type="search" autoComplete="off" placeholder="Find a tag" value={tagSearch} onChange={(event) => setTagSearch(event.target.value)} /></label>
        {tags.length === 0 ? <p className="form-no-tags">No tags available. An admin can create tags on the <Link to="/structure">Structure page</Link>.</p> : <div className="form-tag-list">{filteredTags.length ? filteredTags.map((tag) => <label key={tag.id} className="form-tag-option"><input type="checkbox" checked={selected.has(tag.id)} onChange={() => toggleTag(tag.id)} /><span className="checkmark" aria-hidden="true" />{tag.name}</label>) : <p className="form-no-tags">No tags match that search.</p>}</div>}
        {isAdmin && <div className="shortcut-tag-form"><input autoComplete="off" aria-label="New tag" value={newTagName} onChange={(event) => setNewTagName(event.target.value)} onBlur={(event) => setNewTagName(formatName(event.target.value))} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void addTag() } }} placeholder="Create a tag…" maxLength={60} /><button type="button" onClick={() => void addTag()} disabled={tagSaving || busy || !newTagName.trim() || duplicateTag}>{tagSaving ? 'Adding…' : 'Create tag'}</button></div>}
        {duplicateTag && <p className="inline-field-error" role="status">{duplicateNameMessage('tag', newTagName)}</p>}
        {tagError && <p className="message error tag-shortcut-error" role="alert">{tagError}</p>}
        <div className="editor-footer"><button className="primary-button" type="submit" disabled={busy || tagSaving || !name.trim() || duplicate}>{busy ? 'Saving…' : volunteer ? 'Save changes' : 'Add volunteer'}</button><button type="button" className="cancel-button" onClick={onClose} disabled={busy}>Cancel</button></div>
      </form>
    </aside>
  </div>
}

function DeleteVolunteerPanel({ volunteer, busy, onClose, onInactive, onDelete }: { volunteer: Volunteer; busy: boolean; onClose: () => void; onInactive: () => void; onDelete: () => void }) {
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)
  return <div className="volunteer-modal-backdrop" role="presentation"><section ref={dialogRef} tabIndex={-1} className="delete-volunteer-panel" role="dialog" aria-modal="true" aria-labelledby="delete-volunteer-title">
    <div className="editor-top"><div><p className="eyebrow">REMOVE VOLUNTEER</p><h2 id="delete-volunteer-title">Delete {volunteer.name}?</h2></div><button type="button" className="close-editor" aria-label="Close" onClick={onClose} disabled={busy}><StandardIcon name="close" /></button></div>
    <p>We recommend marking this volunteer <strong>Inactive</strong> instead. Deleting also removes the volunteer’s future and past assignments.</p>
    <div className="delete-volunteer-actions"><button type="button" className="secondary-button" onClick={onInactive} disabled={busy}>{busy ? 'Saving…' : 'Mark inactive'}</button><button type="button" className="danger-button" onClick={onDelete} disabled={busy}>{busy ? 'Deleting…' : 'Delete anyway'}</button></div>
  </section></div>
}

function buildCsvPreview(rows: VolunteerImportRow[], volunteers: Volunteer[], tags: ChurchTag[]): CsvPreview {
  const formattedRows = rows.map((row) => ({ ...row, name: formatName(row.name), tagNames: row.tagNames.map(formatName).filter(Boolean) }))
  const existingNames = new Set(volunteers.map((volunteer) => nameKey(volunteer.name)))
  const seenNames = new Set(existingNames)
  const errors: VolunteerImportRow[] = []
  let duplicates = 0
  const eligible: VolunteerImportRow[] = []
  for (const row of formattedRows) {
    if (!row.name) { errors.push(row); continue }
    const normalized = nameKey(row.name)
    if (seenNames.has(normalized)) { duplicates += 1; continue }
    seenNames.add(normalized)
    eligible.push(row)
  }
  const knownTags = new Set(tags.map((tag) => nameKey(tag.name)))
  const unknownByName = new Map<string, string>()
  for (const name of eligible.flatMap((row) => row.tagNames)) {
    const normalized = nameKey(name)
    if (!knownTags.has(normalized) && !unknownByName.has(normalized)) unknownByName.set(normalized, name)
  }
  const unknownTags = [...unknownByName.values()]
  return { rows: formattedRows, duplicates, errors, unknownTags, createCount: eligible.length }
}

function isDuplicateInFile(row: VolunteerImportRow, preview: CsvPreview, volunteers: Volunteer[]) {
  if (!row.name) return false
  const normalized = nameKey(row.name)
  if (volunteers.some((volunteer) => nameKey(volunteer.name) === normalized)) return true
  let seen = false
  for (const candidate of preview.rows) {
    if (!candidate.name || candidate.rowNumber >= row.rowNumber) continue
    if (nameKey(candidate.name) === normalized) seen = true
  }
  return seen
}

function downloadCsvTemplate() {
  downloadFile('sundayed-volunteers-template.csv', 'name,contact,notes,tags\r\n')
}

function exportVolunteers(volunteers: Volunteer[], tagIdsByVolunteer: Map<string, string[]>, tagById: Map<string, ChurchTag>) {
  const rows = volunteers.map((volunteer) => ({
    name: volunteer.name,
    contact: volunteer.contact ?? '',
    notes: volunteer.notes ?? '',
    active: volunteer.active,
    tags: (tagIdsByVolunteer.get(volunteer.id) ?? []).map((id) => tagById.get(id)?.name).filter((name): name is string => Boolean(name)).join('; '),
  }))
  const csv = Papa.unparse({ fields: ['name', 'contact', 'notes', 'active', 'tags'], data: rows })
  downloadFile('sundayed-volunteers.csv', csv)
}

function downloadFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

/* Fix overlapping white box on "Find a tag" search bar in light mode */
.volunteer-editor .tag-search {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background: var(--color-field);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.volunteer-editor .tag-search input[type="search"] {
  background: transparent;
  border: 0;
  box-shadow: none;
  outline: none;
  color: var(--color-field-text);
  width: 100%;
  min-width: 0;
}
