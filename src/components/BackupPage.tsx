import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { loadBackupData } from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import type { BackupData } from '../lib/types'
import { DirectionalIcon, StandardIcon } from './ui'

type BackupFile = { name: string; rows: string[][] }

export default function BackupPage() {
  const { church, role } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState<BackupFile[] | null>(null)

  if (role !== 'admin') return <Navigate to="/schedule" replace />

  async function downloadBackup() {
    if (!church) return
    setLoading(true)
    setError('')
    setSummary(null)
    try {
      const data = await loadBackupData(church.id)
      const files = makeBackupFiles(data)
      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()
      for (const file of files) zip.file(file.name, `\uFEFF${csvText(file.rows)}`)
      const blob = await zip.generateAsync({ type: 'blob' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `sundayed-backup-${localDateKey()}.zip`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      setSummary(files)
    } catch (backupError) {
      setError(errorMessage(backupError))
    } finally {
      setLoading(false)
    }
  }

  return <section className="backup-page">
    <div className="backup-heading"><div><p className="eyebrow"><span className="eyebrow-dot" /> YOUR CHURCH</p><h1>Data backup</h1><p>Download a private copy of your church data.</p></div><Link className="secondary-button" to="/schedule"><DirectionalIcon direction="left" /> Schedule</Link></div>
    <article className="backup-card">
      <div className="backup-card-icon"><StandardIcon name="download" /></div>
      <h2>Full data backup</h2>
      <p>The ZIP includes volunteers, tags, structure, events, assignments, and member ministry access.</p>
      <p className="backup-privacy-note">Keep this file private. It contains names and contact details of your volunteers.</p>
      {error && <p className="message error" role="alert">{error}</p>}
      <button className="primary-button" type="button" onClick={() => void downloadBackup()} disabled={loading || !church}>{loading ? 'Preparing backup…' : 'Download backup (.zip)'}<StandardIcon name="download" /></button>
      {loading && <p className="backup-loading" role="status"><span className="loading-spinner" aria-hidden="true" /> Loading all records and building the ZIP…</p>}
      {summary && <div className="backup-summary" role="status"><strong>Backup downloaded</strong><p>Rows included:</p><ul>{summary.map((file) => <li key={file.name}><span>{file.name}</span><span>{file.rows.length - 1}</span></li>)}</ul></div>}
    </article>
  </section>
}

function makeBackupFiles(data: BackupData): BackupFile[] {
  const tagName = new Map(data.tags.map((tag) => [tag.id, tag.name]))
  const volunteerTags = new Map<string, string[]>()
  for (const volunteer of data.volunteers) volunteerTags.set(volunteer.id, volunteer.tags)

  const nodeById = new Map(data.nodes.map((node) => [node.id, node]))
  const childNodes = new Map<string | null, typeof data.nodes>()
  for (const node of data.nodes) {
    const siblings = childNodes.get(node.parent_id) ?? []
    siblings.push(node)
    childNodes.set(node.parent_id, siblings)
  }
  for (const siblings of childNodes.values()) siblings.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
  const orderedNodes: typeof data.nodes = []
  const visit = (parentId: string | null) => {
    for (const node of childNodes.get(parentId) ?? []) {
      orderedNodes.push(node)
      visit(node.id)
    }
  }
  visit(null)
  const nodePath = (nodeId: string) => {
    const names: string[] = []
    let node = nodeById.get(nodeId)
    while (node) {
      names.unshift(node.name)
      node = node.parent_id ? nodeById.get(node.parent_id) : undefined
    }
    return names.join(' > ')
  }

  const eventById = new Map(data.events.map((event) => [event.id, event]))
  const slotById = new Map(data.slots.map((slot) => [slot.id, slot]))
  const volunteerName = new Map(data.volunteerNames.map((volunteer) => [volunteer.id, volunteer.name]))
  const membershipAssignments = new Map<string, string[]>()
  for (const assignment of data.membershipMinistries) {
    const paths = membershipAssignments.get(assignment.membership_id) ?? []
    paths.push(nodePath(assignment.node_id))
    membershipAssignments.set(assignment.membership_id, paths)
  }

  return [
    { name: 'volunteers.csv', rows: [['name', 'contact', 'notes', 'active', 'tags'], ...data.volunteers.map((item) => [item.name, item.contact ?? '', item.notes ?? '', item.active ? 'true' : 'false', (volunteerTags.get(item.id) ?? []).join('; ')])] },
    { name: 'tags.csv', rows: [['name'], ...data.tags.map((tag) => [tag.name])] },
    { name: 'structure.csv', rows: [['path', 'name', 'tag', 'type', 'sort_order'], ...orderedNodes.map((node) => [nodePath(node.id), node.name, node.tag_id ? tagName.get(node.tag_id) ?? '' : '', node.tag_id ? 'role' : 'branch', String(node.sort_order)])] },
    { name: 'events.csv', rows: [['date', 'start_time', 'title', 'type', 'allow_overlap', 'notes'], ...data.events.map((event) => [event.event_date, event.start_time?.slice(0, 5) ?? '', event.title, event.event_type, event.allow_overlap ? 'true' : 'false', event.notes ?? ''])] },
    { name: 'assignments.csv', rows: [['date', 'start_time', 'event_title', 'branch', 'role', 'volunteer_name'], ...data.assignments.flatMap((assignment) => {
      const event = eventById.get(assignment.event_id)
      const slot = slotById.get(assignment.slot_id)
      if (!event || !slot) return []
      return [[event.event_date, event.start_time?.slice(0, 5) ?? '', event.title, slot.group_label ?? '', slot.label, volunteerName.get(assignment.volunteer_id) ?? '']]
    })] },
    { name: 'members.csv', rows: [['email', 'role', 'ministries'], ...data.members.map((member) => [member.email, member.role, (membershipAssignments.get(member.id) ?? []).sort((a, b) => a.localeCompare(b)).join('; ')])] },
  ]
}

function csvText(rows: string[][]) {
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n'
}

function escapeCsvCell(input: string) {
  // Quote every value and neutralize spreadsheet formulas before placing data in CSV files.
  const safe = /^[=+\-@]/.test(input) ? `'${input}` : input
  return `"${safe.replace(/"/g, '""')}"`
}

function localDateKey() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

