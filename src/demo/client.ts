import type { AuthChangeEvent, Session, SupabaseClient, User } from '@supabase/supabase-js'

const churchId = uuid(1)
const currentUserId = uuid(2)
const adminMembershipId = uuid(3)
const headMembershipId = uuid(4)
const otherHeadMembershipId = uuid(5)
const createdAt = '2026-01-01T09:00:00.000Z'
const church = { id: churchId, name: 'Sundayed Demo Church' }
const user: User = {
  id: currentUserId, aud: 'authenticated', role: 'authenticated', email: 'admin@sundayed.demo',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {},
  created_at: createdAt, updated_at: createdAt,
} as User

let session: Session | null = makeSession(user)
let listeners: ((event: AuthChangeEvent, value: Session | null) => void)[] = []
let generatedId = 90000
export const demoBundleCheckMarker = 'SUNDAYED_DEMO_ONLY_MARKER_6729'

const structure_sections: any[] = [
  {
    id: uuid(50),
    church_id: churchId,
    name: 'Ministries & Roles',
    sort_order: 0,
    use_for_scheduling: true,
    created_at: createdAt,
  },
]

const tags = ['Drums', 'Bass', 'Acoustic Guitar', 'Electric Guitar', 'Keys', 'Singer', 'Dancer', 'Photographer', 'Videographer', 'Presenter', 'Sound', 'Livestream']
  .map((name, index) => ({ id: uuid(100 + index), church_id: churchId, name }))
const tagByName = new Map(tags.map((tag) => [tag.name, tag.id]))
const nodes: any[] = []
function addNode(name: string, parent_id: string | null, tagName: string | null = null) {
  const siblings = nodes.filter((node) => node.parent_id === parent_id)
  const node = {
    id: uuid(200 + nodes.length),
    church_id: churchId,
    parent_id,
    name,
    tag_id: tagName ? tagByName.get(tagName) : null,
    sort_order: siblings.length,
    section_id: structure_sections[0].id,
    level_label: null,
  }
  nodes.push(node)
  return node
}
const worship = addNode('Worship Team', null)
const musicians = addNode('Musicians', worship.id)
for (const [name, tag] of [['Drums', 'Drums'], ['Bass', 'Bass'], ['Acoustic Guitar', 'Acoustic Guitar'], ['Electric Guitar', 'Electric Guitar'], ['Keys', 'Keys']]) addNode(name, musicians.id, tag)
const singers = addNode('Singers', worship.id)
for (const name of ['Worship Leader', 'Backup 1', 'Backup 2', 'Backup 3']) addNode(name, singers.id, 'Singer')
const dancers = addNode('Dancers', worship.id)
for (const name of ['Dancer 1', 'Dancer 2']) addNode(name, dancers.id, 'Dancer')
const media = addNode('Multi-Media Team', null)
const documentation = addNode('Documentation', media.id)
addNode('Photographer', documentation.id, 'Photographer')
const video = addNode('Video', media.id)
addNode('Videographer', video.id, 'Videographer')
const presentation = addNode('Presentation', media.id)
addNode('Presenter', presentation.id, 'Presenter')
addNode('Sound Engineer', media.id, 'Sound')
addNode('Livestream Operator', media.id, 'Livestream')

const firstNames = ['Alex', 'Jamie', 'Morgan', 'Riley', 'Taylor', 'Jordan', 'Sam', 'Cameron', 'Avery', 'Casey', 'Drew', 'Emerson', 'Finley', 'Harper', 'Kendall', 'Logan', 'Micah', 'Noel', 'Parker', 'Quinn', 'Reese', 'Skyler', 'Toni', 'Val', 'Wes', 'Zion', 'Bea', 'Carlo', 'Dani', 'Eli', 'Faith', 'Gio', 'Hope', 'Isaac', 'Jules', 'Kai', 'Luz', 'Mina', 'Nico', 'Owen']
const surnames = ['Santos', 'Reyes', 'Cruz', 'Garcia', 'Mendoza', 'Rivera', 'Flores', 'Bautista', 'Gonzales', 'Aquino']
const volunteers: any[] = firstNames.map((first, index) => ({
  id: uuid(400 + index), church_id: churchId,
  name: index === 0 ? 'Alexandria Blessed-And-Gracious Santos Rivera' : `${first} ${surnames[index % surnames.length]}`,
  contact: index % 2 ? `${first.toLowerCase()}@example.demo` : `09${String(100000000 + index).slice(-9)}`,
  notes: index === 0 ? 'Long name sample to check wrapping on small screens.' : '',
  active: ![8, 17, 31].includes(index),
}))

const people_statuses: any[] = [
  { id: uuid(510), church_id: churchId, name: 'Member', slug: 'member', sort_order: 10, is_system: true },
  { id: uuid(511), church_id: churchId, name: 'Visitor', slug: 'visitor', sort_order: 20, is_system: true },
  { id: uuid(512), church_id: churchId, name: 'Inactive', slug: 'inactive', sort_order: 30, is_system: true },
]
const households: any[] = []
const people: any[] = volunteers.map((volunteer) => ({
  ...volunteer,
  status_id: volunteer.active ? people_statuses[0].id : people_statuses[2].id,
  household_id: null,
  household_role: null,
  created_at: createdAt,
}))
const person_pastoral_notes: any[] = []
const structure_members: any[] = []
const people_custom_fields: any[] = []
const people_custom_field_values: any[] = []

const volunteer_tags: any[] = []
const tagNames = tags.map((tag) => tag.name)
volunteers.forEach((volunteer, index) => {
  const primary = tagNames[index % tagNames.length]
  volunteer_tags.push({ volunteer_id: volunteer.id, tag_id: tagByName.get(primary), church_id: churchId })
  if (index % 4 === 0) volunteer_tags.push({ volunteer_id: volunteer.id, tag_id: tagByName.get('Singer'), church_id: churchId })
  if (index % 9 === 0) volunteer_tags.push({ volunteer_id: volunteer.id, tag_id: tagByName.get('Dancer'), church_id: churchId })
})

const memberships: any[] = [
  { id: adminMembershipId, church_id: churchId, user_id: currentUserId, role: 'admin', email: user.email },
  { id: headMembershipId, church_id: churchId, user_id: uuid(6), role: 'leader', email: 'worship.head@example.demo' },
  { id: otherHeadMembershipId, church_id: churchId, user_id: uuid(7), role: 'leader', email: 'media.head@example.demo' },
]
const membership_ministries: any[] = [
  { membership_id: headMembershipId, node_id: worship.id, church_id: churchId },
  { membership_id: otherHeadMembershipId, node_id: media.id, church_id: churchId },
]
const invites: any[] = [
  { id: uuid(8), church_id: churchId, email: 'new.singer@example.demo', role: 'leader', ministry_node_ids: [singers.id], token: uuid(9), status: 'pending', created_at: '2026-12-02T10:00:00.000Z' },
  { id: uuid(10), church_id: churchId, email: 'new.media@example.demo', role: 'leader', ministry_node_ids: [media.id], token: uuid(11), status: 'pending', created_at: '2026-12-10T10:00:00.000Z' },
]
const events: any[] = []
const event_slots: any[] = []
const assignments: any[] = []
const activity_log: any[] = []
const seriesId = uuid(12)
const eventSeeds = [
  ['2026-11-01', 'Sunday Service', 'Sunday Service', null, false],
  ['2026-11-08', 'Sunday Service', 'Sunday Service', null, false],
  ['2026-11-15', 'Sunday Service', 'Sunday Service', null, false],
  ['2026-11-22', 'Worship Night', 'Worship Night', null, true],
  ['2026-11-29', 'Sunday Service', 'Sunday Service', null, false],
  ['2026-12-06', 'Sunday Service', 'Sunday Service', null, false],
  ['2026-12-13', 'Sunday Service', 'Sunday Service', null, false],
  ['2026-12-20', 'Sunday Service', 'Sunday Service', null, false],
  ['2026-12-20', 'Youth Service', 'Youth Service', null, false],
  ['2026-12-30', 'Worship Night', 'Worship Night', null, true],
  ['2027-01-03', 'Sunday Service', 'Sunday Service', seriesId, false],
  ['2027-01-10', 'Sunday Service', 'Sunday Service', seriesId, false],
  ['2027-01-17', 'Sunday Service', 'Sunday Service', seriesId, false],
  ['2027-01-23', 'Special Event', 'Special Event', null, false],
] as const

for (let eventIndex = 0; eventIndex < eventSeeds.length; eventIndex += 1) {
  const [event_date, title, event_type, series_id, allow_overlap] = eventSeeds[eventIndex]
  const eventId = uuid(500 + eventIndex)
  events.push({ id: eventId, church_id: churchId, title, event_type, event_date, start_time: eventIndex % 3 === 0 ? '09:00:00' : '10:30:00', allow_overlap, notes: eventIndex === 3 ? 'A sample worship evening.' : '', series_id })
  const sortedRoles = [...nodes.filter((node) => node.tag_id)].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))
  for (let slotIndex = 0; slotIndex < sortedRoles.length; slotIndex += 1) {
    const role = sortedRoles[slotIndex]
    const group_label = groupLabel(role)
    const slot = { id: uuid(1000 + eventIndex * 40 + slotIndex), event_id: eventId, label: role.name, group_label, sort_order: slotIndex, tag_id: role.tag_id, node_id: role.id }
    event_slots.push(slot)
    if (slotIndex < Math.ceil(sortedRoles.length * 0.7)) {
      const eligible = volunteers.filter((volunteer) => volunteer.active && volunteer_tags.some((link) => link.volunteer_id === volunteer.id && link.tag_id === role.tag_id))
      const volunteer = eligible[(slotIndex + eventIndex) % eligible.length]
      assignments.push({ id: uuid(4000 + eventIndex * 40 + slotIndex), church_id: churchId, event_id: eventId, slot_id: slot.id, volunteer_id: volunteer.id, note: null })
    }
  }
}
// One overlap-enabled event intentionally gives a volunteer two different roles.
const overlapEvent = events.find((event) => event.title === 'Worship Night')
const overlapSlots = event_slots.filter((slot) => slot.event_id === overlapEvent.id && slot.tag_id === tagByName.get('Singer'))
const firstSingerAssignment = assignments.find((assignment) => assignment.slot_id === overlapSlots[0]?.id)
const secondSingerAssignment = assignments.find((assignment) => assignment.slot_id === overlapSlots[1]?.id)
if (firstSingerAssignment && secondSingerAssignment) secondSingerAssignment.volunteer_id = firstSingerAssignment.volunteer_id

const tables: Record<string, any[]> = {
  churches: [church],
  memberships,
  membership_ministries,
  invites,
  tags,
  ministry_nodes: nodes,
  volunteers,
  volunteer_tags,
  events,
  event_slots,
  assignments,
  activity_log,
  structure_sections,
  structure_members,
  people_statuses,
  households,
  people,
  person_pastoral_notes,
  people_custom_fields,
  people_custom_field_values,
}

function uuid(number: number) { return `00000000-0000-4000-8000-${String(number).padStart(12, '0')}` }
function groupLabel(node: any) {
  const path: any[] = []
  let current = node.parent_id ? nodes.find((item) => item.id === node.parent_id) : null
  while (current?.parent_id) {
    path.unshift(current)
    current = nodes.find((item) => item.id === current.parent_id) ?? null
  }
  return path.map((item) => item.name).join(' > ') || null
}
function makeSession(current: User): Session {
  return { access_token: 'demo-access-token', refresh_token: 'demo-refresh-token', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: current } as Session
}
function emitAuth(event: AuthChangeEvent) { listeners.forEach((listener) => listener(event, session)) }
export function demoSignOut() { session = null; emitAuth('SIGNED_OUT') }
export function demoSelectRole(role: 'admin' | 'leader' | 'none') {
  const current = memberships.find((row) => row.user_id === currentUserId)
  if (current) current.role = role === 'leader' ? 'leader' : 'admin'
  membership_ministries.splice(0, membership_ministries.length, ...membership_ministries.filter((row) => row.membership_id !== adminMembershipId))
  if (role === 'leader') membership_ministries.push({ membership_id: adminMembershipId, node_id: singers.id, church_id: churchId })
  session = makeSession(role === 'none' ? { ...user, id: uuid(55) } : { ...user })
  emitAuth('SIGNED_IN')
}
export function demoSignInAsAdmin() { demoSelectRole('admin') }

type Filter = { column: string; kind: string; value: unknown }
class DemoQuery implements PromiseLike<any> {
  private filters: Filter[] = []
  private orders: { column: string; ascending: boolean }[] = []
  private rangeStart = 0
  private rangeEnd = 999
  private operation = 'select'
  private values: any
  private returning = false
  private countOption = false
  private head = false
  constructor(private table: string) {}
  select(_selection = '*', options?: { count?: string; head?: boolean }) { this.returning = this.operation !== 'select'; this.countOption = options?.count === 'exact'; this.head = Boolean(options?.head); return this }
  insert(values: any) { this.operation = 'insert'; this.values = values; return this }
  upsert(values: any) { this.operation = 'upsert'; this.values = values; return this }
  update(values: any) { this.operation = 'update'; this.values = values; return this }
  delete() { this.operation = 'delete'; return this }
  eq(column: string, value: unknown) { this.filters.push({ column, kind: 'eq', value }); return this }
  neq(column: string, value: unknown) { this.filters.push({ column, kind: 'neq', value }); return this }
  in(column: string, value: unknown[]) { this.filters.push({ column, kind: 'in', value }); return this }
  is(column: string, value: unknown) { this.filters.push({ column, kind: 'is', value }); return this }
  gte(column: string, value: unknown) { this.filters.push({ column, kind: 'gte', value }); return this }
  lte(column: string, value: unknown) { this.filters.push({ column, kind: 'lte', value }); return this }
  order(column: string, options?: { ascending?: boolean }) { this.orders.push({ column, ascending: options?.ascending !== false }); return this }
  range(start: number, end: number) { this.rangeStart = start; this.rangeEnd = end; return this }
  limit(count: number) { this.rangeEnd = this.rangeStart + count - 1; return this }
  maybeSingle() { return this.execute(true) }
  single() { return this.execute(true) }
  then<TResult1 = any, TResult2 = never>(onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected)
  }
  private matches(row: any) {
    return this.filters.every(({ column, kind, value }) => {
      const actual = row[column]
      if (kind === 'eq') return actual === value
      if (kind === 'neq') return actual !== value
      if (kind === 'in') return (value as unknown[]).includes(actual)
      if (kind === 'is') return actual === value
      if (kind === 'gte') return actual >= (value as any)
      if (kind === 'lte') return actual <= (value as any)
      return false
    })
  }
  private async execute(single = false): Promise<any> {
    const rows = tables[this.table]
    if (!rows) return { data: null, error: { message: `Demo data has no table named ${this.table}.` } }
    let output: any[] = []
    if (this.operation === 'select') output = rows.filter((row) => this.matches(row)).map((row) => this.decorate(row))
    if (this.operation === 'insert') {
      const values = Array.isArray(this.values) ? this.values : [this.values]
      output = values.map((value) => {
        const row = { id: value.id ?? uuid(++generatedId), created_at: value.created_at ?? new Date().toISOString(), ...value }
        rows.push(row)
        return this.decorate(row)
      })
    }
    if (this.operation === 'upsert') {
      const values = Array.isArray(this.values) ? this.values : [this.values]
      output = values.map((value) => {
        const existing = rows.find((row) =>
          (value.id && row.id === value.id) ||
          (this.table === 'structure_members' && row.node_id === value.node_id && row.person_id === value.person_id) ||
          (this.table === 'people_custom_field_values' && row.person_id === value.person_id && row.field_id === value.field_id)
        )
        if (existing) {
          Object.assign(existing, value)
          return this.decorate(existing)
        }
        const row = {
          id: value.id ?? uuid(++generatedId),
          created_at: value.created_at ?? new Date().toISOString(),
          joined_at: value.joined_at ?? new Date().toISOString(),
          ...value,
        }
        rows.push(row)
        return this.decorate(row)
      })
    }
    if (this.operation === 'update') {
      output = rows.filter((row) => this.matches(row)).map((row) => { Object.assign(row, this.values); return this.decorate(row) })
    }
    if (this.operation === 'delete') {
      const deleted = rows.filter((row) => this.matches(row))
      for (const row of deleted) rows.splice(rows.indexOf(row), 1)
      output = this.returning ? deleted.map((row) => this.decorate(row)) : []
    }
    for (const order of [...this.orders].reverse()) output.sort((a, b) => compare(a[order.column], b[order.column]) * (order.ascending ? 1 : -1))
    const count = output.length
    if (this.operation === 'select') output = output.slice(this.rangeStart, this.rangeEnd + 1)
    if (this.head) return { data: null, error: null, count }
    if (single) return { data: output[0] ?? null, error: null, count: this.countOption ? count : undefined }
    return { data: output, error: null, count: this.countOption ? count : undefined }
  }
  private decorate(row: any) {
    if (this.table === 'memberships') return { ...row, churches: tables.churches.find((item) => item.id === row.church_id) ?? church }
    return { ...row }
  }
}

function compare(first: any, second: any) { return first == null ? second == null ? 0 : -1 : second == null ? 1 : first < second ? -1 : first > second ? 1 : 0 }

async function rpc(name: string, args: any) {
  if (name === 'create_church') {
    const newChurch = { id: uuid(++generatedId), name: args.p_name }
    tables.churches.push(newChurch)
    memberships.push({ id: uuid(++generatedId), church_id: newChurch.id, user_id: session?.user.id ?? currentUserId, role: 'admin', email: user.email })
    return { data: newChurch.id, error: null }
  }
  if (name === 'accept_invite') {
    const invite = invites.find((item) => item.token === args.p_token && item.status === 'pending')
    if (!invite) return { data: null, error: { message: 'This demo invite is not pending.' } }
    const member = { id: uuid(++generatedId), church_id: invite.church_id, user_id: session?.user.id ?? currentUserId, role: invite.role, email: invite.email }
    memberships.push(member)
    for (const nodeId of invite.ministry_node_ids) membership_ministries.push({ membership_id: member.id, node_id: nodeId, church_id: invite.church_id })
    invite.status = 'accepted'
    return { data: invite.church_id, error: null }
  }
  if (name === 'create_event') {
    const event = { id: uuid(++generatedId), church_id: churchId, title: args.p_title, event_type: args.p_event_type, event_date: args.p_event_date, start_time: args.p_start_time, allow_overlap: args.p_allow_overlap, notes: args.p_notes, series_id: args.p_series_id }
    events.push(event)
    const roles = nodes.filter((node) => node.tag_id).sort((a, b) => a.sort_order - b.sort_order)
    for (const role of roles) event_slots.push({ id: uuid(++generatedId), event_id: event.id, label: role.name, group_label: groupLabel(role), sort_order: role.sort_order, tag_id: role.tag_id, node_id: role.id })
    return { data: event.id, error: null }
  }
  if (name === 'duplicate_events') {
    const result = { created: 0, skipped_existing: 0, assignments_copied: 0, assignments_skipped: 0, new_event_ids: [] as string[] }
    for (let index = 0; index < args.p_event_ids.length; index += 1) {
      const source = events.find((event) => event.id === args.p_event_ids[index])
      const date = args.p_new_dates[index]
      if (!source) continue
      if (events.some((event) => event.church_id === churchId && event.title === source.title && event.event_date === date && event.start_time === source.start_time)) { result.skipped_existing += 1; continue }
      const duplicate = { ...source, id: uuid(++generatedId), event_date: date, series_id: uuid(++generatedId) }
      events.push(duplicate)
      result.created += 1
      result.new_event_ids.push(duplicate.id)
      for (const sourceSlot of event_slots.filter((slot) => slot.event_id === source.id)) {
        const copied = { ...sourceSlot, id: uuid(++generatedId), event_id: duplicate.id }
        event_slots.push(copied)
        if (args.p_copy_assignments) for (const assignment of assignments.filter((item) => item.slot_id === sourceSlot.id)) {
          assignments.push({ ...assignment, id: uuid(++generatedId), event_id: duplicate.id, slot_id: copied.id })
          result.assignments_copied += 1
        }
      }
    }
    return { data: result, error: null }
  }
  return { data: null, error: { message: `Demo mode does not implement RPC ${name}.` } }
}

const auth = {
  async getSession() { return { data: { session }, error: null } },
  onAuthStateChange(callback: (event: AuthChangeEvent, current: Session | null) => void) {
    listeners.push(callback)
    return { data: { subscription: { unsubscribe() { listeners = listeners.filter((item) => item !== callback) } } } }
  },
  async signInWithPassword() { if (!session) { session = makeSession(user); emitAuth('SIGNED_IN') }; return { data: { user, session }, error: null } },
  async signUp() { session = makeSession(user); emitAuth('SIGNED_IN'); return { data: { user, session }, error: null } },
  async signOut() { demoSignOut(); return { error: null } },
  async updateUser() { return { data: { user }, error: null } },
  async resetPasswordForEmail() { return { data: {}, error: null } },
}

export const demoSupabase = {
  auth,
  from(table: string) { return new DemoQuery(table) },
  rpc,
} as unknown as SupabaseClient

export const demoChurch = church
export const demoUser = user
```[cite: 1]

---

### 2. `src/components/BackupPage.tsx`
Ano ang naidagdag:
* Naglagay ng **`manifest.json`** sa loob ng backup `.zip` na may `schema_version: 2`, `exported_at`, at row counts para future-proof ang backups.
* Dinagdagan ng **`note`** column ang `assignments.csv` (para ma-save ang `MD`, `Lead`, `Trainee`, `Sub`, atbp.).

I-select all (**Ctrl + A**) at i-replace ang buong laman ng **`src/components/BackupPage.tsx`**:

```tsx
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
      zip.file(
        'manifest.json',
        JSON.stringify(
          {
            schema_version: 2,
            exported_at: new Date().toISOString(),
            files: files.map((file) => ({ name: file.name, rows: file.rows.length - 1 })),
          },
          null,
          2,
        ),
      )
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
    { name: 'assignments.csv', rows: [['date', 'start_time', 'event_title', 'branch', 'role', 'volunteer_name', 'note'], ...data.assignments.flatMap((assignment) => {
      const event = eventById.get(assignment.event_id)
      const slot = slotById.get(assignment.slot_id)
      if (!event || !slot) return []
      return [[event.event_date, event.start_time?.slice(0, 5) ?? '', event.title, slot.group_label ?? '', slot.label, volunteerName.get(assignment.volunteer_id) ?? '', assignment.note ?? '']]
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
```[cite: 3]
