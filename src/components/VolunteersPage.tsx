import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import Papa from 'papaparse'
import { Link } from 'react-router-dom'
import {
  createPeopleStatus,
  createTag,
  createVolunteer,
  deletePeopleStatus,
  deleteVolunteer,
  importVolunteerRows,
  loadPeople,
  loadPeopleStatuses,
  loadPersonPastoralNotes,
  loadVolunteerWorkspace,
  renamePeopleStatus,
  updateVolunteer,
} from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import { useDialogAccessibility } from '../lib/useDialogAccessibility'
import type {
  ChurchTag,
  PeopleStatus,
  Person,
  PersonImportRow,
  PersonPastoralNote,
  Volunteer,
  VolunteerImportSummary,
  VolunteerInput,
  VolunteerWorkspace,
} from '../lib/types'
import { formatName, hasDuplicateName, nameKey } from '../lib/formatName'
import { duplicateNameMessage } from '../lib/nameErrors'
import { DirectionalIcon, StandardIcon } from './ui'

const emptyWorkspace: VolunteerWorkspace = { volunteers: [], tags: [], volunteerTags: [] }
type StatusFilter = 'all' | 'volunteers' | 'active' | 'inactive' | `status:${string}`
type CsvPreview = {
  rows: PersonImportRow[]
  duplicates: number
  errors: PersonImportRow[]
  unknownTags: string[]
  createCount: number
}

export default function VolunteersPage() {
  const { church, role } = useAuth()
  const isAdmin = role === 'admin'
  const [workspace, setWorkspace] = useState<VolunteerWorkspace>(emptyWorkspace)
  const [people, setPeople] = useState<Person[]>([])
  const [statuses, setStatuses] = useState<PeopleStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [viewingVolunteer, setViewingVolunteer] = useState<Volunteer | null>(null)
  const [editingVolunteer, setEditingVolunteer] = useState<Volunteer | null | undefined>(undefined)
  const [managingStatuses, setManagingStatuses] = useState(false)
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
      const [ws, peopleRows, statusRows] = await Promise.all([
        loadVolunteerWorkspace(church.id),
        loadPeople(church.id).catch(() => [] as Person[]),
        loadPeopleStatuses(church.id).catch(() => [] as PeopleStatus[]),
      ])
      setWorkspace(ws)
      setPeople(peopleRows)
      setStatuses(statusRows)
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
  const statusById = useMemo(() => new Map(statuses.map((status) => [status.id, status])), [statuses])

  const personById = useMemo(() => {
    const map = new Map<string, Person>()
    for (const person of people) map.set(person.id, person)
    return map
  }, [people])

  const volunteerPersonIds = useMemo(() => {
    const ids = new Set<string>()
    for (const link of workspace.volunteerTags) {
      ids.add(link.volunteer_id)
    }
    return ids
  }, [workspace.volunteerTags])

  const sortedVolunteers = useMemo(() => [...workspace.volunteers].sort((a, b) => a.name.localeCompare(b.name)), [workspace.volunteers])

  const filteredVolunteers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return sortedVolunteers.filter((volunteer) => {
      const person = personById.get(volunteer.id)
      const statusId = volunteer.status_id ?? person?.status_id ?? null
      if (statusFilter === 'active' && !volunteer.active) return false
      if (statusFilter === 'inactive' && volunteer.active) return false
      if (statusFilter === 'volunteers' && !volunteerPersonIds.has(volunteer.id)) return false
      if (statusFilter.startsWith('status:')) {
        const targetStatusId = statusFilter.slice('status:'.length)
        if (statusId !== targetStatusId) return false
      }
      if (query) {
        const haystack = `${volunteer.name} ${volunteer.contact ?? ''}`.toLocaleLowerCase()
        if (!haystack.includes(query)) return false
      }
      if (tagFilter && !(tagIdsByVolunteer.get(volunteer.id) ?? []).includes(tagFilter)) return false
      return true
    })
  }, [sortedVolunteers, personById, statusFilter, volunteerPersonIds, search, tagFilter, tagIdsByVolunteer])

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
    const person = personById.get(volunteer.id)
    const input: VolunteerInput = {
      name: volunteer.name,
      contact: volunteer.contact ?? '',
      birthday: volunteer.birthday ?? person?.birthday ?? '',
      notes: volunteer.notes ?? '',
      active: false,
      status_id: volunteer.status_id ?? person?.status_id ?? null,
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

  async function removeTagFromVolunteer(volunteer: Volunteer, tagId: string) {
    if (!church) return
    const person = personById.get(volunteer.id)
    const currentTagIds = tagIdsByVolunteer.get(volunteer.id) ?? []
    const nextTagIds = currentTagIds.filter((id) => id !== tagId)
    const input: VolunteerInput = {
      name: volunteer.name,
      contact: volunteer.contact ?? '',
      birthday: volunteer.birthday ?? person?.birthday ?? '',
      notes: volunteer.notes ?? '',
      active: volunteer.active,
      status_id: volunteer.status_id ?? person?.status_id ?? null,
      tagIds: nextTagIds,
    }
    await withAction(async () => {
      await updateVolunteer(church.id, volunteer, input, currentTagIds)
    })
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
      const rows: PersonImportRow[] = parsed.data
        .map((record, index) => ({
          rowNumber: index + 2,
          name: record.name ?? '',
          contact: record.contact ?? '',
          notes: record.notes ?? '',
          tagNames: (record.tags ?? '').split(';').map((tag) => tag.trim()).filter(Boolean),
          statusSlug: record.status ? record.status.trim().toLocaleLowerCase() : undefined,
        }))
        .filter((row) => row.name || row.contact || row.notes || row.tagNames.length > 0 || row.statusSlug)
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
        <div>
          <p className="eyebrow"><span className="eyebrow-dot" /> DIRECTORY</p>
          <h1>People</h1>
          <p>Your church’s people directory and ministry roles.</p>
        </div>
        <div className="volunteer-heading-actions">
          <button className="secondary-button" type="button" onClick={() => downloadCsvTemplate()} disabled={busy}>Download template</button>
          <button className="secondary-button" type="button" onClick={() => exportPeople(filteredVolunteers, tagIdsByVolunteer, tagById, personById, statusById, volunteerPersonIds)} disabled={busy}>Export CSV</button>
          {isAdmin && (
            <button className="secondary-button" type="button" onClick={() => setManagingStatuses(true)} disabled={busy}>
              Manage status
            </button>
          )}
          <button className="primary-button" type="button" onClick={() => setEditingVolunteer(null)} disabled={busy}>+ Add person</button>
        </div>
      </div>

      {error && (
        <div className="message error volunteer-error" role="alert">
          <span>{error}</span>
          <button type="button" className="inline-retry" onClick={() => void refresh()} disabled={loading}>Reload</button>
        </div>
      )}
      {workspace.tags.length === 0 && (
        <div className="volunteer-tags-note">
          <StandardIcon name="sparkles" />
          <p>No tags yet. An admin must create tags on the <Link to="/structure">Structure page</Link> first.</p>
        </div>
      )}

      <section className="volunteer-list-card">
        <div className="volunteer-list-heading">
          <div>
            <h2>Directory</h2>
            <p>{filteredVolunteers.length} shown <span>·</span> {workspace.volunteers.length} total</p>
          </div>
          <button className="refresh-volunteers" type="button" onClick={() => void refresh()} disabled={loading || busy}>
            {loading ? <><span className="loading-spinner" aria-hidden="true" />Refreshing</> : <><StandardIcon name="refresh" /> Refresh</>}
          </button>
        </div>

        <div className="volunteer-filters">
          <label className="volunteer-search">
            <StandardIcon name="search" />
            <input type="search" autoComplete="off" placeholder="Search name or contact" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label>
            <span className="sr-only">Filter by status</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
              <option value="all">All</option>
              <option value="volunteers">Volunteers</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              {statuses.map((status) => (
                <option key={status.id} value={`status:${status.id}`}>{status.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">Filter by tag</span>
            <select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}>
              <option value="">All tags</option>
              {workspace.tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
            </select>
          </label>
        </div>

        {loading && workspace.volunteers.length === 0 ? (
          <div className="volunteer-loading"><span className="loading-mark"><StandardIcon name="sparkles" /></span><p>Loading people…</p></div>
        ) : filteredVolunteers.length === 0 ? (
          <div className="volunteer-empty">
            <div className="empty-illustration"><StandardIcon name="users" size={24} /></div>
            <h3>{workspace.volunteers.length === 0 ? 'No people yet' : 'No people match'}</h3>
            <p>{workspace.volunteers.length === 0 ? 'Add a person to start your church directory.' : 'Try changing your search or filters.'}</p>
            {workspace.volunteers.length === 0 && (
              <button className="primary-button" type="button" onClick={() => setEditingVolunteer(null)}>Add a person <DirectionalIcon /></button>
            )}
          </div>
        ) : (
          <>
            <div className="volunteer-table-wrap">
              <table className="volunteer-table">
                <thead>
                  <tr>
                    <th>Name <StandardIcon name="sortUp" size={16} /></th>
                    <th>Tags / Roles</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {filteredVolunteers.map((volunteer) => {
                    const person = personById.get(volunteer.id)
                    const statusId = volunteer.status_id ?? person?.status_id ?? null
                    const statusLabel = statusId ? statusById.get(statusId)?.name : undefined
                    return (
                      <PersonTableRow
                        key={volunteer.id}
                        volunteer={volunteer}
                        tagIds={tagIdsByVolunteer.get(volunteer.id) ?? []}
                        tagById={tagById}
                        statusLabel={statusLabel}
                        busy={busy}
                        onView={() => setViewingVolunteer(volunteer)}
                        onEdit={() => setEditingVolunteer(volunteer)}
                        onArchive={() => void saveInactive(volunteer)}
                        onDelete={() => setDeleteTarget(volunteer)}
                        onRemoveTag={(tagId) => void removeTagFromVolunteer(volunteer, tagId)}
                      />
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="volunteer-cards">
              {filteredVolunteers.map((volunteer) => {
                const person = personById.get(volunteer.id)
                const statusId = volunteer.status_id ?? person?.status_id ?? null
                const statusLabel = statusId ? statusById.get(statusId)?.name : undefined
                return (
                  <PersonCard
                    key={volunteer.id}
                    volunteer={volunteer}
                    tagIds={tagIdsByVolunteer.get(volunteer.id) ?? []}
                    tagById={tagById}
                    statusLabel={statusLabel}
                    busy={busy}
                    onView={() => setViewingVolunteer(volunteer)}
                    onEdit={() => setEditingVolunteer(volunteer)}
                    onArchive={() => void saveInactive(volunteer)}
                    onDelete={() => setDeleteTarget(volunteer)}
                    onRemoveTag={(tagId) => void removeTagFromVolunteer(volunteer, tagId)}
                  />
                )
              })}
            </div>
          </>
        )}
      </section>

      <section className="csv-import-card">
        <div className="csv-import-intro">
          <div>
            <p className="eyebrow">BULK ADD</p>
            <h2>Import from CSV</h2>
            <p>Upload a spreadsheet with <strong>name, contact, notes, tags</strong> (optional <strong>status</strong>). Separate multiple tags with semicolons.</p>
          </div>
          <span className="csv-icon"><StandardIcon name="upload" size={20} /></span>
        </div>
        <div className="csv-upload-row">
          <label className="secondary-button file-picker">
            Choose CSV file
            <input type="file" accept=".csv,text/csv" onChange={(event) => void handleCsvFile(event)} />
          </label>
          {csvFileName && <span className="csv-filename">{csvFileName}</span>}
        </div>
        {csvError && <p className="message error csv-error" role="alert">{csvError}</p>}
        {csvPreview && (
          <div className="csv-preview">
            <div className="preview-counts">
              <span><strong>{csvPreview.createCount}</strong> to create</span>
              <span><strong>{csvPreview.duplicates}</strong> duplicates skipped</span>
              <span><strong>{csvPreview.errors.length}</strong> rows with errors</span>
            </div>
            {csvPreview.errors.length > 0 && (
              <div className="csv-error-rows"><strong>Rows missing a name:</strong> {csvPreview.errors.map((row) => row.rowNumber).join(', ')}</div>
            )}
            {csvPreview.unknownTags.length > 0 && (
              <div className="unknown-tags">
                <strong>Unknown tags:</strong> {csvPreview.unknownTags.join(', ')}.
                {isAdmin ? (
                  <label className="create-tags-option">
                    <input type="checkbox" checked={createMissingTags} onChange={(event) => setCreateMissingTags(event.target.checked)} /> Create missing tags
                  </label>
                ) : (
                  <span className="skip-unknown-note"> These tags will be skipped; ask an admin to add them on Structure.</span>
                )}
              </div>
            )}
            <div className="csv-preview-table-wrap">
              <table className="csv-preview-table">
                <thead>
                  <tr><th>Row</th><th>Name</th><th>Contact</th><th>Tags</th><th>Preview</th></tr>
                </thead>
                <tbody>
                  {csvPreview.rows.slice(0, 12).map((row) => (
                    <tr key={`${row.rowNumber}-${row.name}`}>
                      <td>{row.rowNumber}</td>
                      <td>{row.name || '—'}</td>
                      <td>{row.contact || '—'}</td>
                      <td>{row.tagNames.join('; ') || '—'}</td>
                      <td>{row.name ? isDuplicateInFile(row, csvPreview, workspace.volunteers) ? 'Duplicate' : 'Create' : 'Missing name'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {csvPreview.rows.length > 12 && <p className="preview-more">Showing first 12 of {csvPreview.rows.length} rows.</p>}
            {importUnknownTags.length > 0 && <p className="skip-unknown-note">Skipped unknown tags: {importUnknownTags.join(', ')}</p>}
            {importSummary && (
              <div className="import-summary" role="status">
                <strong>Import finished.</strong> Created {importSummary.created}, skipped {importSummary.duplicates} duplicates, and found {importSummary.errors} rows with errors.
                {importSummary.tagsCreated > 0 ? ` Created ${importSummary.tagsCreated} missing tags.` : ''}
                {importSummary.unknownTagsSkipped.length > 0 ? ` Skipped unknown tags: ${importSummary.unknownTagsSkipped.join(', ')}.` : ''}
              </div>
            )}
            <button className="primary-button import-button" type="button" onClick={() => void importCsv()} disabled={importing || busy || csvPreview.createCount === 0}>
              {importing ? 'Importing…' : importSummary ? 'Import again' : 'Import people'}
              <DirectionalIcon />
            </button>
          </div>
        )}
      </section>

      {viewingVolunteer && (
        <ViewPersonPanel
          churchId={church?.id ?? ''}
          volunteer={viewingVolunteer}
          birthday={viewingVolunteer.birthday ?? personById.get(viewingVolunteer.id)?.birthday ?? null}
          statusLabel={(() => {
            const statusId = viewingVolunteer.status_id ?? personById.get(viewingVolunteer.id)?.status_id ?? null
            return statusId ? statusById.get(statusId)?.name : undefined
          })()}
          tagIds={tagIdsByVolunteer.get(viewingVolunteer.id) ?? []}
          tagById={tagById}
          isAdmin={isAdmin}
          onClose={() => setViewingVolunteer(null)}
          onEdit={() => {
            const target = viewingVolunteer
            setViewingVolunteer(null)
            setEditingVolunteer(target)
          }}
        />
      )}

      {editingVolunteer !== undefined && (
        <PersonEditor
          churchId={church?.id ?? ''}
          volunteer={editingVolunteer}
          tags={workspace.tags}
          statuses={statuses}
          initialStatusId={editingVolunteer ? (editingVolunteer.status_id ?? personById.get(editingVolunteer.id)?.status_id ?? null) : null}
          initialBirthday={editingVolunteer ? (editingVolunteer.birthday ?? personById.get(editingVolunteer.id)?.birthday ?? '') : ''}
          tagIds={editingVolunteer ? tagIdsByVolunteer.get(editingVolunteer.id) ?? [] : []}
          volunteers={workspace.volunteers}
          isAdmin={isAdmin}
          busy={busy}
          onClose={() => setEditingVolunteer(undefined)}
          onSave={saveVolunteer}
          onCreateTag={addTagFromEditor}
        />
      )}

      {managingStatuses && isAdmin && church && (
        <ManageStatusesPanel
          churchId={church.id}
          statuses={statuses}
          busy={busy}
          onClose={() => setManagingStatuses(false)}
          onChanged={refresh}
        />
      )}

      {deleteTarget && (
        <DeletePersonPanel
          volunteer={deleteTarget}
          isAdmin={isAdmin}
          busy={busy}
          onClose={() => setDeleteTarget(null)}
          onArchive={() => void saveInactive(deleteTarget)}
          onDelete={() => void removeVolunteer(deleteTarget)}
        />
      )}

      <span className="sr-only">{loading ? 'Refreshing people list' : ''}</span>
    </section>
  )
}

function PersonTableRow({
  volunteer,
  tagIds,
  tagById,
  statusLabel,
  busy,
  onView,
  onEdit,
  onArchive,
  onDelete,
  onRemoveTag,
}: {
  volunteer: Volunteer
  tagIds: string[]
  tagById: Map<string, ChurchTag>
  statusLabel?: string
  busy: boolean
  onView: () => void
  onEdit: () => void
  onArchive: () => void
  onDelete: () => void
  onRemoveTag: (tagId: string) => void
}) {
  return (
    <tr>
      <td className="volunteer-name-cell">{volunteer.name}</td>
      <td><PersonTagChips tagIds={tagIds} tagById={tagById} onRemoveTag={onRemoveTag} disabled={busy} /></td>
      <td><StatusChip active={volunteer.active} statusLabel={statusLabel} /></td>
      <td>
        <div className="row-actions">
          <button type="button" onClick={onView}>View</button>
          <button type="button" onClick={onEdit}>Edit</button>
          {volunteer.active && <button type="button" onClick={onArchive}>Archive</button>}
          <button type="button" className="row-delete" onClick={onDelete}>Delete</button>
        </div>
      </td>
    </tr>
  )
}

function PersonCard({
  volunteer,
  tagIds,
  tagById,
  statusLabel,
  busy,
  onView,
  onEdit,
  onArchive,
  onDelete,
  onRemoveTag,
}: {
  volunteer: Volunteer
  tagIds: string[]
  tagById: Map<string, ChurchTag>
  statusLabel?: string
  busy: boolean
  onView: () => void
  onEdit: () => void
  onArchive: () => void
  onDelete: () => void
  onRemoveTag: (tagId: string) => void
}) {
  return (
    <article className="volunteer-card">
      <div className="volunteer-card-heading">
        <div>
          <h3>{volunteer.name}</h3>
        </div>
        <StatusChip active={volunteer.active} statusLabel={statusLabel} />
      </div>
      <PersonTagChips tagIds={tagIds} tagById={tagById} onRemoveTag={onRemoveTag} disabled={busy} />
      <div className="volunteer-card-actions">
        <button type="button" onClick={onView}>View</button>
        <button type="button" onClick={onEdit}>Edit</button>
        {volunteer.active && <button type="button" onClick={onArchive}>Archive</button>}
        <button type="button" className="row-delete" onClick={onDelete}>Delete</button>
      </div>
    </article>
  )
}

function PersonTagChips({
  tagIds,
  tagById,
  onRemoveTag,
  disabled = false,
}: {
  tagIds: string[]
  tagById: Map<string, ChurchTag>
  onRemoveTag?: (tagId: string) => void
  disabled?: boolean
}) {
  const tags = tagIds
    .map((id) => tagById.get(id))
    .filter((tag): tag is ChurchTag => Boolean(tag))

  if (tags.length === 0) {
    return (
      <div className="volunteer-tag-chips">
        <span className="no-volunteer-tags">—</span>
      </div>
    )
  }

  return (
    <div className="volunteer-tag-chips">
      {tags.map((tag) => (
        <span className="volunteer-tag-chip" key={tag.id}>
          {tag.name}
          {onRemoveTag && (
            <button
              type="button"
              className="tag-chip-remove"
              aria-label={`Remove ${tag.name}`}
              title={`Remove ${tag.name}`}
              disabled={disabled}
              onClick={() => onRemoveTag(tag.id)}
            >
              ×
            </button>
          )}
        </span>
      ))}
    </div>
  )
}

function StatusChip({ active, statusLabel }: { active: boolean; statusLabel?: string }) {
  const text = statusLabel ?? (active ? 'Active' : 'Inactive')
  return <span className={`volunteer-status ${active ? 'volunteer-active' : 'volunteer-inactive'}`}><span />{text}</span>
}

function ViewPersonPanel({
  churchId,
  volunteer,
  birthday,
  statusLabel,
  tagIds,
  tagById,
  isAdmin,
  onClose,
  onEdit,
}: {
  churchId: string
  volunteer: Volunteer
  birthday: string | null
  statusLabel?: string
  tagIds: string[]
  tagById: Map<string, ChurchTag>
  isAdmin: boolean
  onClose: () => void
  onEdit: () => void
}) {
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)
  const [pastoralNotes, setPastoralNotes] = useState<PersonPastoralNote[]>([])
  const [pastoralLoading, setPastoralLoading] = useState(false)

  useEffect(() => {
    if (!isAdmin || !churchId) {
      setPastoralNotes([])
      return
    }
    let cancelled = false
    setPastoralLoading(true)
    loadPersonPastoralNotes(churchId, volunteer.id)
      .then((rows) => { if (!cancelled) setPastoralNotes(rows) })
      .catch(() => { if (!cancelled) setPastoralNotes([]) })
      .finally(() => { if (!cancelled) setPastoralLoading(false) })
    return () => { cancelled = true }
  }, [isAdmin, churchId, volunteer.id])

  return (
    <div
      className="volunteer-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <aside ref={dialogRef} tabIndex={-1} className="volunteer-editor" role="dialog" aria-modal="true" aria-labelledby="view-person-title">
        <div className="editor-top">
          <div>
            <p className="eyebrow">PERSON DETAILS</p>
            <h2 id="view-person-title">{volunteer.name}</h2>
          </div>
          <button type="button" className="close-editor" aria-label="Close" onClick={onClose}><StandardIcon name="close" /></button>
        </div>
        <div className="volunteer-form">
          <div>
            <label>Status</label>
            <div style={{ marginTop: 4 }}><StatusChip active={volunteer.active} statusLabel={statusLabel} /></div>
          </div>
          <div>
            <label>Birthday</label>
            <p>{birthday ? new Date(`${birthday}T00:00:00`).toLocaleDateString() : '—'}</p>
          </div>
          <div>
            <label>Contact</label>
            <p>{volunteer.contact || '—'}</p>
          </div>
          <div>
            <label>Tags / Roles</label>
            <div style={{ marginTop: 6 }}><PersonTagChips tagIds={tagIds} tagById={tagById} /></div>
          </div>
          <div>
            <label>Notes</label>
            <p>{volunteer.notes || '—'}</p>
          </div>
          {isAdmin && (
            <div className="pastoral-notes-section">
              <div className="form-tag-heading"><label>Pastoral notes (Admin only)</label><span>{pastoralNotes.length}</span></div>
              {pastoralLoading ? (
                <p className="form-no-tags">Loading pastoral notes…</p>
              ) : pastoralNotes.length === 0 ? (
                <p className="form-no-tags">No pastoral notes recorded.</p>
              ) : (
                <ul className="pastoral-notes-list">
                  {pastoralNotes.map((note) => (
                    <li key={note.id}>
                      <p>{note.body}</p>
                      <small>{new Date(note.created_at).toLocaleDateString()}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="editor-footer">
            <button type="button" className="primary-button" onClick={onEdit}>Edit</button>
            <button type="button" className="cancel-button" onClick={onClose}>Close</button>
          </div>
        </div>
      </aside>
    </div>
  )
}

function PersonEditor({
  churchId,
  volunteer,
  tags,
  statuses,
  initialStatusId,
  initialBirthday,
  tagIds,
  volunteers,
  isAdmin,
  busy,
  onClose,
  onSave,
  onCreateTag,
}: {
  churchId: string
  volunteer: Volunteer | null
  tags: ChurchTag[]
  statuses: PeopleStatus[]
  initialStatusId: string | null
  initialBirthday: string
  tagIds: string[]
  volunteers: Volunteer[]
  isAdmin: boolean
  busy: boolean
  onClose: () => void
  onSave: (input: VolunteerInput) => Promise<boolean>
  onCreateTag: (name: string) => Promise<ChurchTag>
}) {
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)

  const [name, setName] = useState(volunteer?.name ?? '')
  const [contact, setContact] = useState(volunteer?.contact ?? '')
  const [birthday, setBirthday] = useState(initialBirthday)
  const [notes, setNotes] = useState(volunteer?.notes ?? '')
  const [active, setActive] = useState(volunteer?.active ?? true)
  const [statusId, setStatusId] = useState<string>(initialStatusId ?? '')
  const [selected, setSelected] = useState<Set<string>>(new Set(tagIds))
  const [tagSearch, setTagSearch] = useState('')
  const [newTagName, setNewTagName] = useState('')
  const [tagError, setTagError] = useState('')
  const [tagSaving, setTagSaving] = useState(false)
  const [pastoralNotes, setPastoralNotes] = useState<PersonPastoralNote[]>([])
  const [pastoralLoading, setPastoralLoading] = useState(false)
  const volunteerTag = useMemo(
    () => tags.find((tag) => nameKey(tag.name) === nameKey('Volunteer')) ?? null,
    [tags]
  )

  useEffect(() => {
    if (!isAdmin || !volunteer || !churchId) {
      setPastoralNotes([])
      return
    }
    let cancelled = false
    setPastoralLoading(true)
    loadPersonPastoralNotes(churchId, volunteer.id)
      .then((rows) => { if (!cancelled) setPastoralNotes(rows) })
      .catch(() => { if (!cancelled) setPastoralNotes([]) })
      .finally(() => { if (!cancelled) setPastoralLoading(false) })
    return () => { cancelled = true }
  }, [isAdmin, volunteer, churchId])

  const duplicate = hasDuplicateName(name, volunteers, volunteer?.id)
  const duplicateTag = hasDuplicateName(newTagName, tags)
  const filteredTags = tags.filter((tag) => tag.name.toLocaleLowerCase().includes(tagSearch.trim().toLocaleLowerCase()))

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await onSave({
      name: formatName(name),
      contact,
      birthday,
      notes,
      active,
      status_id: statusId || null,
      tagIds: [...selected],
    })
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
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
        if (volunteerTag && id !== volunteerTag.id) {
          next.add(volunteerTag.id)
        }
      }
      return next
    })
  }

  return (
    <div className="volunteer-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
      <aside ref={dialogRef} tabIndex={-1} className="volunteer-editor" role="dialog" aria-modal="true" aria-labelledby="volunteer-editor-title">
        <div className="editor-top">
          <div>
            <p className="eyebrow">PERSON DETAILS</p>
            <h2 id="volunteer-editor-title">{volunteer ? 'Edit person' : 'Add person'}</h2>
          </div>
          <button type="button" className="close-editor" aria-label="Close" onClick={onClose} disabled={busy}><StandardIcon name="close" /></button>
        </div>
        <form className="volunteer-form" onSubmit={(event) => void save(event)}>
          <label htmlFor="volunteer-name">Name <span>*</span></label>
          <input id="volunteer-name" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} onBlur={(event) => setName(formatName(event.target.value))} maxLength={120} required autoFocus />
          {duplicate && <p className="inline-field-error" role="status">{duplicateNameMessage('volunteer', name)}</p>}
          <label htmlFor="volunteer-birthday">Birthday</label>
          <input id="volunteer-birthday" type="date" value={birthday} onChange={(event) => setBirthday(event.target.value)} />
          <label htmlFor="volunteer-contact">Contact</label>
          <input id="volunteer-contact" autoComplete="off" value={contact} onChange={(event) => setContact(event.target.value)} maxLength={180} placeholder="Phone or email" />
          <label htmlFor="volunteer-status">Status</label>
          <select id="volunteer-status" value={statusId} onChange={(event) => setStatusId(event.target.value)}>
            <option value="">Unspecified</option>
            {statuses.map((status) => (
              <option key={status.id} value={status.id}>{status.name}</option>
            ))}
          </select>
          <label htmlFor="volunteer-notes">Notes</label>
          <textarea id="volunteer-notes" autoComplete="off" value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} maxLength={2000} />
          <label className="active-toggle">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span className="toggle-track" />
            <span>Active</span>
          </label>
          <div className="form-tag-heading"><label>Tags</label><span>{selected.size} selected</span></div>
          <label className="tag-search">
            <StandardIcon name="search" />
            <input type="search" autoComplete="off" placeholder="Find a tag" value={tagSearch} onChange={(event) => setTagSearch(event.target.value)} />
          </label>
          {tags.length === 0 ? (
            <p className="form-no-tags">No tags available. An admin can create tags on the <Link to="/structure">Structure page</Link>.</p>
          ) : (
            <div className="form-tag-list">
              {filteredTags.length ? filteredTags.map((tag) => (
                <label key={tag.id} className="form-tag-option">
                  <input type="checkbox" checked={selected.has(tag.id)} onChange={() => toggleTag(tag.id)} />
                  <span className="checkmark" aria-hidden="true" />
                  {tag.name}
                </label>
              )) : <p className="form-no-tags">No tags match that search.</p>}
            </div>
          )}
          {isAdmin && (
            <div className="shortcut-tag-form">
              <input autoComplete="off" aria-label="New tag" value={newTagName} onChange={(event) => setNewTagName(event.target.value)} onBlur={(event) => setNewTagName(formatName(event.target.value))} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void addTag() } }} placeholder="Create a tag…" maxLength={60} />
              <button type="button" onClick={() => void addTag()} disabled={tagSaving || busy || !newTagName.trim() || duplicateTag}>{tagSaving ? 'Adding…' : 'Create tag'}</button>
            </div>
          )}
          {duplicateTag && <p className="inline-field-error" role="status">{duplicateNameMessage('tag', newTagName)}</p>}
          {tagError && <p className="message error tag-shortcut-error" role="alert">{tagError}</p>}

          {isAdmin && volunteer && (
            <div className="pastoral-notes-section">
              <div className="form-tag-heading"><label>Pastoral notes (Admin only)</label><span>{pastoralNotes.length}</span></div>
              {pastoralLoading ? (
                <p className="form-no-tags">Loading pastoral notes…</p>
              ) : pastoralNotes.length === 0 ? (
                <p className="form-no-tags">No pastoral notes recorded.</p>
              ) : (
                <ul className="pastoral-notes-list">
                  {pastoralNotes.map((note) => (
                    <li key={note.id}>
                      <p>{note.body}</p>
                      <small>{new Date(note.created_at).toLocaleDateString()}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="editor-footer">
            <button className="primary-button" type="submit" disabled={busy || tagSaving || !name.trim() || duplicate}>{busy ? 'Saving…' : volunteer ? 'Save changes' : 'Add person'}</button>
            <button type="button" className="cancel-button" onClick={onClose} disabled={busy}>Cancel</button>
          </div>
        </form>
      </aside>
    </div>
  )
}

function ManageStatusesPanel({
  churchId,
  statuses,
  busy,
  onClose,
  onChanged,
}: {
  churchId: string
  statuses: PeopleStatus[]
  busy: boolean
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [saving, setSaving] = useState(false)
  const [panelError, setPanelError] = useState('')

  const duplicateNew = hasDuplicateName(newName, statuses)
  const duplicateEdit = editingId ? hasDuplicateName(editingName, statuses, editingId) : false

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const clean = formatName(newName)
    if (!clean || duplicateNew) return
    setSaving(true)
    setPanelError('')
    try {
      const nextOrder = statuses.reduce((max, item) => Math.max(max, item.sort_order), 0) + 10
      await createPeopleStatus(churchId, clean, nextOrder)
      setNewName('')
      await onChanged()
    } catch (err) {
      setPanelError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleRename(status: PeopleStatus) {
    const clean = formatName(editingName)
    if (!clean || duplicateEdit) return
    setSaving(true)
    setPanelError('')
    try {
      await renamePeopleStatus(churchId, status.id, clean)
      setEditingId(null)
      setEditingName('')
      await onChanged()
    } catch (err) {
      setPanelError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(status: PeopleStatus) {
    setSaving(true)
    setPanelError('')
    try {
      await deletePeopleStatus(churchId, status.id)
      if (editingId === status.id) setEditingId(null)
      await onChanged()
    } catch (err) {
      setPanelError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="volunteer-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving && !busy) onClose()
      }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="delete-volunteer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-statuses-title"
      >
        <div className="editor-top">
          <div>
            <p className="eyebrow">CUSTOMIZABLE STATUSES</p>
            <h2 id="manage-statuses-title">Manage status</h2>
          </div>
          <button type="button" className="close-editor" aria-label="Close" onClick={onClose} disabled={saving || busy}>
            <StandardIcon name="close" />
          </button>
        </div>
        <p>Add, rename, or remove statuses for your directory. Deleting a status keeps all people records and sets them to Unspecified.</p>
        {panelError && <p className="message error" role="alert">{panelError}</p>}

        <form className="shortcut-tag-form" onSubmit={(event) => void handleAdd(event)}>
          <input
            autoComplete="off"
            aria-label="New status name"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            onBlur={(event) => setNewName(formatName(event.target.value))}
            placeholder="e.g. Member, Visitor, Regular…"
            maxLength={60}
            autoFocus
          />
          <button type="submit" disabled={saving || busy || !newName.trim() || duplicateNew}>
            {saving ? 'Adding…' : 'Add status'}
          </button>
        </form>
        {duplicateNew && <p className="inline-field-error" role="status">A status with that name already exists.</p>}

        <div className="manage-status-list">
          {statuses.length === 0 ? (
            <p className="form-no-tags">No statuses yet. Add your first status above.</p>
          ) : (
            statuses.map((status) => (
              <div key={status.id} className="manage-status-row">
                {editingId === status.id ? (
                  <>
                    <input
                      autoComplete="off"
                      value={editingName}
                      onChange={(event) => setEditingName(event.target.value)}
                      onBlur={(event) => setEditingName(formatName(event.target.value))}
                      maxLength={60}
                      autoFocus
                    />
                    <div className="row-actions">
                      <button type="button" onClick={() => void handleRename(status)} disabled={saving || !editingName.trim() || duplicateEdit}>Save</button>
                      <button type="button" onClick={() => setEditingId(null)} disabled={saving}>Cancel</button>
                    </div>
                  </>
                ) : (
                  <>
                    <span>{status.name}</span>
                    <div className="row-actions">
                      <button type="button" onClick={() => { setEditingId(status.id); setEditingName(status.name) }} disabled={saving || busy}>Rename</button>
                      <button type="button" className="row-delete" onClick={() => void handleDelete(status)} disabled={saving || busy}>Delete</button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
        {duplicateEdit && <p className="inline-field-error" role="status">A status with that name already exists.</p>}
      </section>
    </div>
  )
}

function DeletePersonPanel({
  volunteer,
  isAdmin,
  busy,
  onClose,
  onArchive,
  onDelete,
}: {
  volunteer: Volunteer
  isAdmin: boolean
  busy: boolean
  onClose: () => void
  onArchive: () => void
  onDelete: () => void
}) {
  const dialogRef = useDialogAccessibility<HTMLElement>(onClose)
  return (
    <div className="volunteer-modal-backdrop" role="presentation">
      <section ref={dialogRef} tabIndex={-1} className="delete-volunteer-panel" role="dialog" aria-modal="true" aria-labelledby="delete-volunteer-title">
        <div className="editor-top">
          <div>
            <p className="eyebrow">ARCHIVE OR REMOVE</p>
            <h2 id="delete-volunteer-title">Archive {volunteer.name}?</h2>
          </div>
          <button type="button" className="close-editor" aria-label="Close" onClick={onClose} disabled={busy}><StandardIcon name="close" /></button>
        </div>
        <p>Archiving keeps historical schedules intact. Permanent deletion also removes this person’s past and future assignments.</p>
        <div className="delete-volunteer-actions">
          <button type="button" className="primary-button" onClick={onArchive} disabled={busy}>{busy ? 'Archiving…' : 'Archive person'}</button>
          {isAdmin && (
            <button type="button" className="danger-button" onClick={onDelete} disabled={busy}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
          )}
        </div>
      </section>
    </div>
  )
}

function buildCsvPreview(rows: PersonImportRow[], volunteers: Volunteer[], tags: ChurchTag[]): CsvPreview {
  const formattedRows = rows.map((row) => ({ ...row, name: formatName(row.name), tagNames: row.tagNames.map(formatName).filter(Boolean) }))
  const existingNames = new Set(volunteers.map((volunteer) => nameKey(volunteer.name)))
  const seenNames = new Set(existingNames)
  const errors: PersonImportRow[] = []
  let duplicates = 0
  const eligible: PersonImportRow[] = []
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

function isDuplicateInFile(row: PersonImportRow, preview: CsvPreview, volunteers: Volunteer[]) {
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
  downloadFile('sundayed-people-template.csv', 'name,contact,birthday,notes,tags,status\r\n')
}

function exportPeople(
  volunteers: Volunteer[],
  tagIdsByVolunteer: Map<string, string[]>,
  tagById: Map<string, ChurchTag>,
  personById: Map<string, Person>,
  statusById: Map<string, PeopleStatus>,
  volunteerPersonIds: Set<string>
) {
  const rows = volunteers.map((volunteer) => {
    const person = personById.get(volunteer.id)
    const statusId = volunteer.status_id ?? person?.status_id ?? null
    return {
      name: volunteer.name,
      contact: volunteer.contact ?? '',
      birthday: volunteer.birthday ?? person?.birthday ?? '',
      notes: volunteer.notes ?? '',
      active: volunteer.active,
      volunteer: volunteerPersonIds.has(volunteer.id),
      status: statusId ? statusById.get(statusId)?.name ?? '' : '',
      tags: (tagIdsByVolunteer.get(volunteer.id) ?? [])
        .map((id) => tagById.get(id)?.name)
        .filter((name): name is string => Boolean(name))
        .join('; '),
    }
  })
  const csv = Papa.unparse({
    fields: ['name', 'contact', 'birthday', 'notes', 'active', 'volunteer', 'status', 'tags'],
    data: rows,
  })
  downloadFile('sundayed-people.csv', csv)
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
