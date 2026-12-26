import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { supabase } from '../supabase'
import type {
  AppMembership,
  BackupData,
  ChurchTag,
  DuplicateEventsResult,
  EventAssignmentRow,
  EventSlot,
  Household,
  MembershipMinistry,
  MembershipRole,
  MembershipWithChurch,
  MinistryNode,
  NewMinistryNode,
  PeopleStatus,
  Person,
  PersonPastoralNote,
  ScheduleEvent,
  ScheduleEventInput,
  ScheduleImageAssignment,
  ScheduleImageData,
  ScheduleImageEvent,
  ScheduleRangeData,
  SlotAssignmentWorkspace,
  StructureData,
  StructureMember,
  StructureSection,
  TeamData,
  TeamInvite,
  TeamMember,
  Volunteer,
  VolunteerImportRow,
  VolunteerImportSummary,
  VolunteerInput,
  VolunteerName,
  VolunteerTag,
  VolunteerWorkspace,
} from './types'
import { appHashUrl } from './urls'
import { persistAssignment } from './assignmentSave'
import { formatName, hasDuplicateName, nameKey } from './formatName'
import { duplicateNameMessage, mapUniqueNameError } from './nameErrors'

function client() {
  if (!supabase) throw new Error('Supabase is not configured. Add the required environment values and restart the app.')
  return supabase
}

export async function getSession(): Promise<Session | null> {
  const { data, error } = await client().auth.getSession()
  if (error) throw error
  return data.session
}

export function onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
  return client().auth.onAuthStateChange(callback).data.subscription
}

export async function signIn(email: string, password: string) {
  const { data, error } = await client().auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export async function signUp(email: string, password: string) {
  const emailRedirectTo = appHashUrl('/login?confirmed=1')
  const { data, error } = await client().auth.signUp({ email, password, options: { emailRedirectTo } })
  if (error) throw error
  return data
}

export async function signInWithGoogle() {
  const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`
  const { error } = await client().auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
  if (error) throw error
}

export async function requestPasswordReset(email: string) {
  const redirectTo = appHashUrl('/login?recovery=1')
  const { error } = await client().auth.resetPasswordForEmail(email.trim(), { redirectTo })
  if (error) throw error
}

export async function updatePassword(password: string) {
  const { error } = await client().auth.updateUser({ password })
  if (error) throw error
}

export async function signOut() {
  const { error } = await client().auth.signOut()
  if (error) throw error
}

export async function loadMembership(userId: string): Promise<AppMembership | null> {
  const { data, error } = await client()
    .from('memberships')
    .select('id, user_id, church_id, role, email, churches(id, name)')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const row = data as unknown as MembershipWithChurch
  if (!row.churches) throw new Error('Your membership was found, but its church could not be loaded.')
  return {
    membership: {
      id: row.id,
      user_id: row.user_id,
      church_id: row.church_id,
      role: row.role,
      email: row.email,
    },
    church: row.churches,
  }
}

export async function createChurch(name: string): Promise<string> {
  const { data, error } = await client().rpc('create_church', { p_name: name })
  if (error) throw error
  if (!data) throw new Error('The church was created, but no church ID was returned.')
  return data as string
}

export async function acceptInvite(token: string): Promise<string> {
  const { data, error } = await client().rpc('accept_invite', { p_token: token })
  if (error) throw error
  if (!data) throw new Error('The invite was accepted, but no church ID was returned.')
  return data as string
}

export function userFromSession(session: Session | null): User | null {
  return session?.user ?? null
}

const structureSelect = 'id, church_id, parent_id, name, tag_id, sort_order, section_id, level_label'
const tagSelect = 'id, church_id, name'
const personCoreSelect = 'id, church_id, name, contact, notes, active, status_id'

function filterSchedulableNodes<T extends { section_id?: string | null }>(nodes: T[], sections: StructureSection[]): T[] {
  const schedulingSectionIds = new Set(
    sections.filter((section) => section.use_for_scheduling).map((section) => section.id)
  )
  return nodes.filter((node) => Boolean(node.section_id) && schedulingSectionIds.has(node.section_id!))
}

export async function loadStructure(churchId: string): Promise<StructureData> {
  const [tagResult, nodeResult] = await Promise.all([
    client().from('tags').select(tagSelect).eq('church_id', churchId).order('name'),
    client().from('ministry_nodes').select(structureSelect).eq('church_id', churchId).order('sort_order').order('name'),
  ])
  if (tagResult.error) throw tagResult.error
  if (nodeResult.error) throw nodeResult.error
  return {
    tags: tagResult.data as ChurchTag[],
    nodes: nodeResult.data as MinistryNode[],
  }
}

async function logStructureActivity(churchId: string, action: string, entity: string, entityId: string, details: Record<string, unknown>) {
  const { error } = await client().from('activity_log').insert({
    church_id: churchId,
    action,
    entity,
    entity_id: entityId,
    details,
  })
  if (error) throw error
}

export async function createTag(churchId: string, name: string): Promise<ChurchTag> {
  const cleanName = formatName(name)
  const existing = await loadStructure(churchId)
  if (hasDuplicateName(cleanName, existing.tags)) throw new Error(duplicateNameMessage('tag', cleanName))
  try {
    const { data, error } = await client().from('tags').insert({ church_id: churchId, name: cleanName }).select(tagSelect).single()
    if (error) throw error
    const tag = data as ChurchTag
    await logStructureActivity(churchId, 'create', 'tag', tag.id, { name: tag.name })
    return tag
  } catch (error) {
    throw mapUniqueNameError(error, 'tag', cleanName)
  }
}

export async function renameTag(churchId: string, tag: ChurchTag, name: string): Promise<ChurchTag> {
  const cleanName = formatName(name)
  const existing = await loadStructure(churchId)
  if (hasDuplicateName(cleanName, existing.tags, tag.id)) throw new Error(duplicateNameMessage('tag', cleanName))
  try {
    const { data, error } = await client().from('tags').update({ name: cleanName }).eq('church_id', churchId).eq('id', tag.id).select(tagSelect).single()
    if (error) throw error
    const updated = data as ChurchTag
    await logStructureActivity(churchId, 'rename', 'tag', tag.id, { from: tag.name, to: updated.name })
    return updated
  } catch (error) {
    throw mapUniqueNameError(error, 'tag', cleanName)
  }
}

export async function deleteTag(churchId: string, tag: ChurchTag) {
  const { data: slots, error: slotError } = await client()
    .from('ministry_nodes')
    .select(structureSelect)
    .eq('church_id', churchId)
    .eq('tag_id', tag.id)
  if (slotError) throw slotError
  for (const node of (slots ?? []) as MinistryNode[]) {
    await setMinistryNodeTag(churchId, node, null)
  }
  const { error } = await client().from('tags').delete().eq('church_id', churchId).eq('id', tag.id)
  if (error) throw error
  await logStructureActivity(churchId, 'delete', 'tag', tag.id, { name: tag.name })
}

export async function createMinistryNode(node: NewMinistryNode): Promise<MinistryNode> {
  const cleanNode = { ...node, name: formatName(node.name) }
  try {
    const { data, error } = await client().from('ministry_nodes').insert(cleanNode).select(structureSelect).single()
    if (error) throw error
    const created = data as MinistryNode
    await logStructureActivity(node.church_id, 'create', 'ministry_node', created.id, {
      name: created.name,
      parent_id: created.parent_id,
      tag_id: created.tag_id,
    })
    return created
  } catch (error) {
    throw mapUniqueNameError(error, 'structure', cleanNode.name)
  }
}

export async function renameMinistryNode(churchId: string, node: MinistryNode, name: string): Promise<MinistryNode> {
  const cleanName = formatName(name)
  try {
    const { data, error } = await client().from('ministry_nodes').update({ name: cleanName }).eq('church_id', churchId).eq('id', node.id).select(structureSelect).single()
    if (error) throw error
    const updated = data as MinistryNode
    await logStructureActivity(churchId, 'rename', 'ministry_node', node.id, { from: node.name, to: updated.name })
    return updated
  } catch (error) {
    throw mapUniqueNameError(error, 'structure', cleanName)
  }
}

export async function updateMinistryNodeLevel(
  churchId: string,
  node: MinistryNode,
  levelLabel: string | null
): Promise<MinistryNode> {
  const cleanLabel = levelLabel ? formatName(levelLabel) : null
  const { data, error } = await client()
    .from('ministry_nodes')
    .update({ level_label: cleanLabel || null })
    .eq('church_id', churchId)
    .eq('id', node.id)
    .select(structureSelect)
    .single()
  if (error) throw error
  const updated = data as MinistryNode
  await logStructureActivity(churchId, 'update', 'ministry_node', node.id, {
    level_label_from: node.level_label ?? null,
    level_label_to: updated.level_label ?? null,
  })
  return updated
}

export async function setMinistryNodeTag(churchId: string, node: MinistryNode, tagId: string | null): Promise<MinistryNode> {
  if (tagId && node.tag_id === null) {
    const { count, error: childError } = await client().from('ministry_nodes').select('id', { count: 'exact', head: true }).eq('church_id', churchId).eq('parent_id', node.id)
    if (childError) throw childError
    if (count) throw new Error('This node has children. Clear its tag to make it a branch.')
  }
  const { data, error } = await client().from('ministry_nodes').update({ tag_id: tagId }).eq('church_id', churchId).eq('id', node.id).select(structureSelect).single()
  if (error) throw error
  const updated = data as MinistryNode
  await logStructureActivity(churchId, 'update', 'ministry_node', node.id, { tag_from: node.tag_id, tag_to: tagId })
  return updated
}

export async function deleteMinistrySubtree(churchId: string, rootId: string, allNodes: MinistryNode[]) {
  const children = new Map<string, MinistryNode[]>()
  for (const node of allNodes) {
    if (node.parent_id === null) continue
    const group = children.get(node.parent_id) ?? []
    group.push(node)
    children.set(node.parent_id, group)
  }
  const subtree: MinistryNode[] = []
  const visit = (id: string) => {
    for (const child of children.get(id) ?? []) visit(child.id)
    const current = allNodes.find((node) => node.id === id)
    if (current) subtree.push(current)
  }
  visit(rootId)

  for (const node of subtree) {
    const { error } = await client().from('ministry_nodes').delete().eq('church_id', churchId).eq('id', node.id)
    if (error) throw error
    await logStructureActivity(churchId, 'delete', 'ministry_node', node.id, { name: node.name, parent_id: node.parent_id })
  }
  return subtree.length
}

export async function reorderMinistrySiblings(churchId: string, first: MinistryNode, second: MinistryNode) {
  const firstOrder = first.sort_order
  const secondOrder = second.sort_order
  for (const [node, sortOrder] of [[first, secondOrder], [second, firstOrder]] as const) {
    const { error } = await client().from('ministry_nodes').update({ sort_order: sortOrder }).eq('church_id', churchId).eq('id', node.id)
    if (error) throw error
    await logStructureActivity(churchId, 'reorder', 'ministry_node', node.id, { from: node.sort_order, to: sortOrder, parent_id: node.parent_id })
  }
}

export async function createExampleStructure(churchId: string) {
  const existingSections = await loadStructureSections(churchId)
  const targetSection =
    existingSections[0] ??
    await createStructureSection(churchId, {
      name: 'Ministries & Roles',
      use_for_scheduling: true,
      sort_order: 0,
    })

  const plan = [
    { key: 'worship', parent: null, name: 'Worship Team', tag: null },
    { key: 'musicians', parent: 'worship', name: 'Musicians', tag: null },
    ...['Electric Guitar', 'Acoustic Guitar', 'Bass', 'Keys', 'Drums'].map((name) => ({ key: `musician-${name}`, parent: 'musicians', name, tag: name })),
    { key: 'singers', parent: 'worship', name: 'Singers', tag: null },
    ...['Worship Leader', 'Backup 1', 'Backup 2', 'Backup 3'].map((name) => ({ key: `singer-${name}`, parent: 'singers', name, tag: 'Singer' })),
    { key: 'dancers', parent: 'worship', name: 'Dancers', tag: null },
    ...['Dancer 1', 'Dancer 2', 'Dancer 3'].map((name) => ({ key: `dancer-${name}`, parent: 'dancers', name, tag: 'Dancer' })),
    { key: 'media', parent: null, name: 'Multi-Media Team', tag: null },
    { key: 'photography', parent: 'media', name: 'Photography', tag: null },
    { key: 'photographer', parent: 'photography', name: 'Photographer', tag: 'Photographer' },
    { key: 'video', parent: 'media', name: 'Video', tag: null },
    { key: 'videographer', parent: 'video', name: 'Videographer', tag: 'Videographer' },
    { key: 'presentation', parent: 'media', name: 'Presentation', tag: null },
    { key: 'presenter', parent: 'presentation', name: 'Presenter', tag: 'Presenter' },
  ] as const

  const structure = await loadStructure(churchId)
  const exampleNames = new Set<string>()
  for (const item of plan) {
    const key = nameKey(item.name)
    if (exampleNames.has(key)) throw new Error(duplicateNameMessage('structure', item.name))
    exampleNames.add(key)
  }
  const resolved = new Map<string, MinistryNode>()
  const missing: typeof plan[number][] = []
  for (const item of plan) {
    const parentId = item.parent ? resolved.get(item.parent)?.id : null
    const matches = structure.nodes.filter((node) => nameKey(node.name) === nameKey(item.name))
    const inExpectedParent = matches.find((node) => node.parent_id === parentId)
    if (matches.some((node) => node.parent_id !== parentId) || (matches.length && !inExpectedParent)) throw new Error(duplicateNameMessage('structure', item.name))
    if (inExpectedParent) resolved.set(item.key, inExpectedParent)
    else missing.push(item)
  }

  const tagNames = ['Electric Guitar', 'Acoustic Guitar', 'Bass', 'Keys', 'Drums', 'Singer', 'Dancer', 'Photographer', 'Videographer', 'Presenter']
  const tags = new Map<string, ChurchTag>()
  for (const rawName of tagNames) {
    const name = formatName(rawName)
    const existing = structure.tags.find((tag) => nameKey(tag.name) === nameKey(name))
    tags.set(name, existing ?? await createTag(churchId, name))
  }

  for (const item of plan) {
    const existing = resolved.get(item.key)
    if (!existing) continue
    const tagId = item.tag ? tags.get(formatName(item.tag))!.id : null
    if (existing.tag_id !== tagId) await setMinistryNodeTag(churchId, existing, tagId)
  }

  for (const item of missing) {
    const parentId = item.parent ? resolved.get(item.parent)!.id : null
    const siblings = [...structure.nodes, ...resolved.values()].filter((node) => node.parent_id === parentId)
    const sortOrder = siblings.reduce((max, node) => Math.max(max, node.sort_order), -1) + 1
    const tagId = item.tag ? tags.get(formatName(item.tag))!.id : null
    const created = await createMinistryNode({
      church_id: churchId,
      parent_id: parentId,
      name: item.name,
      tag_id: tagId,
      sort_order: sortOrder,
      section_id: targetSection.id,
      level_label: null,
    })
    resolved.set(item.key, created)
  }
}

export async function loadTeamData(churchId: string, isAdmin: boolean): Promise<TeamData> {
  const requests = [
    client().from('memberships').select('id, church_id, user_id, role, email').eq('church_id', churchId).order('email'),
    client().from('membership_ministries').select('membership_id, node_id, church_id').eq('church_id', churchId),
    client().from('ministry_nodes').select(structureSelect).eq('church_id', churchId).order('sort_order').order('name'),
  ] as const
  const [memberResult, assignmentResult, nodeResult] = await Promise.all(requests)
  if (memberResult.error) throw memberResult.error
  if (assignmentResult.error) throw assignmentResult.error
  if (nodeResult.error) throw nodeResult.error

  let invites: TeamInvite[] = []
  if (isAdmin) {
    const { data, error } = await client().from('invites')
      .select('id, church_id, email, role, ministry_node_ids, token, status, created_at')
      .eq('church_id', churchId)
      .order('created_at', { ascending: false })
    if (error) throw error
    invites = (data ?? []) as TeamInvite[]
  }
  return {
    members: (memberResult.data ?? []) as TeamMember[],
    assignments: (assignmentResult.data ?? []) as MembershipMinistry[],
    invites,
    nodes: (nodeResult.data ?? []) as MinistryNode[],
  }
}

export async function createTeamInvite(
  churchId: string,
  email: string,
  ministryNodeIds: string[],
  role: MembershipRole = 'leader'
): Promise<TeamInvite> {
  if (role === 'leader' && !ministryNodeIds.length) {
    throw new Error('Select at least one ministry or branch for this head.')
  }
  const normalizedEmail = email.trim().toLowerCase()
  const scopedNodeIds = role === 'admin' ? [] : ministryNodeIds
  const { data, error } = await client().from('invites').insert({
    church_id: churchId,
    email: normalizedEmail,
    role,
    ministry_node_ids: scopedNodeIds,
  }).select('id, church_id, email, role, ministry_node_ids, token, status, created_at').single()
  if (error) throw error
  const invite = data as TeamInvite
  await logStructureActivity(churchId, 'create', 'invite', invite.id, {
    email: invite.email,
    role: invite.role,
    ministry_node_ids: invite.ministry_node_ids,
  })
  return invite
}

export async function revokeTeamInvite(churchId: string, invite: TeamInvite) {
  const { error } = await client().from('invites').update({ status: 'revoked' }).eq('church_id', churchId).eq('id', invite.id)
  if (error) throw error
  await logStructureActivity(churchId, 'revoke', 'invite', invite.id, { email: invite.email })
}

export async function saveMemberMinistries(churchId: string, member: TeamMember, selectedNodeIds: string[]) {
  const { data, error } = await client().from('membership_ministries')
    .select('membership_id, node_id, church_id')
    .eq('church_id', churchId)
    .eq('membership_id', member.id)
  if (error) throw error
  const current = (data ?? []) as MembershipMinistry[]
  const currentIds = new Set(current.map((assignment) => assignment.node_id))
  const selectedIds = new Set(selectedNodeIds)
  const toAdd = [...selectedIds].filter((id) => !currentIds.has(id))
  const toRemove = current.filter((assignment) => !selectedIds.has(assignment.node_id))

  if (toAdd.length) {
    const rows = toAdd.map((nodeId) => ({ membership_id: member.id, node_id: nodeId, church_id: churchId }))
    const { error: insertError } = await client().from('membership_ministries').insert(rows)
    if (insertError) throw insertError
    for (const nodeId of toAdd) {
      await logStructureActivity(churchId, 'assign', 'membership', member.id, { email: member.email, node_id: nodeId })
    }
  }

  for (const assignment of toRemove) {
    const { error: deleteError } = await client().from('membership_ministries').delete()
      .eq('church_id', churchId).eq('membership_id', member.id).eq('node_id', assignment.node_id)
    if (deleteError) throw deleteError
    await logStructureActivity(churchId, 'unassign', 'membership', member.id, { email: member.email, node_id: assignment.node_id })
  }
}

export async function removeTeamMember(churchId: string, member: TeamMember, actingUserId: string) {
  if (member.user_id === actingUserId) throw new Error('You cannot remove your own membership.')
  const { data, error } = await client().from('membership_ministries')
    .select('membership_id, node_id, church_id')
    .eq('church_id', churchId)
    .eq('membership_id', member.id)
  if (error) throw error

  for (const assignment of (data ?? []) as MembershipMinistry[]) {
    const { error: deleteAssignmentError } = await client().from('membership_ministries').delete()
      .eq('church_id', churchId).eq('membership_id', member.id).eq('node_id', assignment.node_id)
    if (deleteAssignmentError) throw deleteAssignmentError
    await logStructureActivity(churchId, 'unassign', 'membership', member.id, { email: member.email, node_id: assignment.node_id })
  }

  const { error: deleteMemberError } = await client().from('memberships').delete().eq('church_id', churchId).eq('id', member.id)
  if (deleteMemberError) throw deleteMemberError
  await logStructureActivity(churchId, 'remove', 'membership', member.id, { email: member.email, role: member.role })
}

export async function updateTeamMemberRole(
  churchId: string,
  member: TeamMember,
  nextRole: TeamMember['role'],
  actingUserId: string,
  scopeNodeIds: string[] = []
): Promise<void> {
  if (member.user_id === actingUserId) {
    throw new Error('You cannot change your own role.')
  }
  if (nextRole === 'leader' && scopeNodeIds.length === 0) {
    throw new Error('Select at least one ministry or branch for this head.')
  }

  const { error } = await client()
    .from('memberships')
    .update({ role: nextRole })
    .eq('church_id', churchId)
    .eq('id', member.id)
  if (error) throw error

  if (nextRole === 'admin') {
    const { error: deleteError } = await client()
      .from('membership_ministries')
      .delete()
      .eq('church_id', churchId)
      .eq('membership_id', member.id)
    if (deleteError) throw deleteError
  } else {
    await saveMemberMinistries(churchId, { ...member, role: nextRole }, scopeNodeIds)
  }

  await logStructureActivity(churchId, 'role_change', 'membership', member.id, {
    email: member.email,
    from: member.role,
    to: nextRole,
    ministry_node_ids: nextRole === 'leader' ? scopeNodeIds : [],
  })
}

async function loadAllVolunteers(churchId: string) {
  const rows: Volunteer[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client().from('people')
      .select(personCoreSelect)
      .eq('church_id', churchId)
      .order('name')
      .order('id')
      .range(offset, offset + 999)
    if (error) throw error
    const page = (data ?? []) as Volunteer[]
    rows.push(...page)
    if (page.length < 1000) break
  }
  return rows
}

async function loadVolunteerTags(churchId: string) {
  const rows: VolunteerTag[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client().from('volunteer_tags')
      .select('volunteer_id, tag_id, church_id')
      .eq('church_id', churchId)
      .order('volunteer_id')
      .order('tag_id')
      .range(offset, offset + 999)
    if (error) throw error
    const page = (data ?? []) as VolunteerTag[]
    rows.push(...page)
    if (page.length < 1000) break
  }
  return rows
}

export async function loadVolunteerWorkspace(churchId: string): Promise<VolunteerWorkspace> {
  const [volunteers, volunteerTags, tagResult] = await Promise.all([
    loadAllVolunteers(churchId),
    loadVolunteerTags(churchId),
    client().from('tags').select(tagSelect).eq('church_id', churchId).order('name'),
  ])
  if (tagResult.error) throw tagResult.error
  return { volunteers, volunteerTags, tags: (tagResult.data ?? []) as ChurchTag[] }
}

async function syncVolunteerTags(churchId: string, volunteerId: string, oldTagIds: string[], newTagIds: string[]) {
  const oldSet = new Set(oldTagIds)
  const newSet = new Set(newTagIds)
  const toAdd = [...newSet].filter((id) => !oldSet.has(id))
  const toRemove = [...oldSet].filter((id) => !newSet.has(id))
  if (toAdd.length) {
    const { error } = await client().from('volunteer_tags').insert(toAdd.map((tagId) => ({ volunteer_id: volunteerId, tag_id: tagId, church_id: churchId })))
    if (error) throw error
    for (const tagId of toAdd) await logStructureActivity(churchId, 'tag_add', 'volunteer', volunteerId, { tag_id: tagId })
  }
  for (const tagId of toRemove) {
    const { error } = await client().from('volunteer_tags').delete().eq('church_id', churchId).eq('volunteer_id', volunteerId).eq('tag_id', tagId)
    if (error) throw error
    await logStructureActivity(churchId, 'tag_remove', 'volunteer', volunteerId, { tag_id: tagId })
  }
}

export async function createVolunteer(churchId: string, input: VolunteerInput): Promise<Volunteer> {
  const name = formatName(input.name)
  if (!name) throw new Error('Name is required.')
  try {
    const { data, error } = await client().from('people').insert({
      church_id: churchId,
      name,
      contact: input.contact.trim() || null,
      birthday: input.birthday?.trim() || null,
      notes: input.notes.trim() || null,
      active: input.active,
      status_id: input.status_id ?? null,
    }).select(personCoreSelect).single()
    if (error) throw error
    const volunteer = data as Volunteer
    await logStructureActivity(churchId, 'create', 'volunteer', volunteer.id, {
      name: volunteer.name,
      active: volunteer.active,
      status_id: volunteer.status_id ?? null,
    })
    await syncVolunteerTags(churchId, volunteer.id, [], input.tagIds)
    return volunteer
  } catch (error) {
    throw mapUniqueNameError(error, 'volunteer', name)
  }
}

export async function updateVolunteer(churchId: string, volunteer: Volunteer, input: VolunteerInput, oldTagIds: string[]): Promise<Volunteer> {
  const name = formatName(input.name)
  if (!name) throw new Error('Name is required.')
  const nextStatusId = input.status_id === undefined ? (volunteer.status_id ?? null) : input.status_id
  try {
    const { data, error } = await client().from('people').update({
      name,
      contact: input.contact.trim() || null,
      birthday: input.birthday?.trim() || null,
      notes: input.notes.trim() || null,
      active: input.active,
      status_id: nextStatusId,
    }).eq('church_id', churchId).eq('id', volunteer.id).select(personCoreSelect).single()
    if (error) throw error
    const updated = data as Volunteer
    await logStructureActivity(churchId, 'edit', 'volunteer', volunteer.id, {
      name_from: volunteer.name,
      name_to: updated.name,
      active_from: volunteer.active,
      active_to: updated.active,
      status_from: volunteer.status_id ?? null,
      status_to: updated.status_id ?? null,
    })
    await syncVolunteerTags(churchId, volunteer.id, oldTagIds, input.tagIds)
    return updated
  } catch (error) {
    throw mapUniqueNameError(error, 'volunteer', name)
  }
}

export async function deleteVolunteer(churchId: string, volunteer: Volunteer, tagIds: string[]) {
  for (const tagId of tagIds) {
    const { error } = await client().from('volunteer_tags').delete().eq('church_id', churchId).eq('volunteer_id', volunteer.id).eq('tag_id', tagId)
    if (error) throw error
    await logStructureActivity(churchId, 'tag_remove', 'volunteer', volunteer.id, { tag_id: tagId })
  }
  const { error } = await client().from('people').delete().eq('church_id', churchId).eq('id', volunteer.id)
  if (error) throw error
  await logStructureActivity(churchId, 'delete', 'volunteer', volunteer.id, { name: volunteer.name })
}

export async function importVolunteerRows(churchId: string, rows: VolunteerImportRow[], createMissingTags: boolean): Promise<VolunteerImportSummary> {
  const [existing, statuses] = await Promise.all([
    loadVolunteerWorkspace(churchId),
    loadPeopleStatuses(churchId).catch(() => [] as PeopleStatus[]),
  ])
  const statusIdBySlug = new Map(statuses.map((status) => [nameKey(status.slug), status.id]))
  const statusIdByName = new Map(statuses.map((status) => [nameKey(status.name), status.id]))
  const knownTags = new Map(existing.tags.map((tag) => [nameKey(tag.name), tag]))
  const seenNames = new Set(existing.volunteers.map((volunteer) => nameKey(volunteer.name)))
  const validRows: VolunteerImportRow[] = []
  let duplicates = 0
  let errors = 0

  for (const row of rows) {
    const name = formatName(row.name)
    if (!name) { errors += 1; continue }
    const normalized = nameKey(name)
    if (seenNames.has(normalized)) { duplicates += 1; continue }
    seenNames.add(normalized)
    validRows.push({ ...row, name, tagNames: row.tagNames.map(formatName).filter(Boolean) })
  }

  const unknownByName = new Map<string, string>()
  for (const name of validRows.flatMap((row) => row.tagNames.map((tag) => tag.trim()).filter(Boolean))) {
    const normalized = nameKey(name)
    if (!knownTags.has(normalized) && !unknownByName.has(normalized)) unknownByName.set(normalized, name)
  }
  const unknownNames = [...unknownByName.values()]
  let tagsCreated = 0
  const unknownTagsSkipped: string[] = []
  if (createMissingTags) {
    for (const name of unknownNames) {
      const tag = await createTag(churchId, name)
      knownTags.set(nameKey(tag.name), tag)
      tagsCreated += 1
    }
  } else {
    unknownTagsSkipped.push(...unknownNames)
  }

  let created = 0
  for (let offset = 0; offset < validRows.length; offset += 100) {
    const batch = validRows.slice(offset, offset + 100)
    const { data, error } = await client().from('people').insert(batch.map((row) => {
      const rawStatus = row.statusSlug ? nameKey(row.statusSlug) : ''
      const statusId = rawStatus ? (statusIdBySlug.get(rawStatus) ?? statusIdByName.get(rawStatus) ?? null) : null
      return {
        church_id: churchId,
        name: row.name,
        contact: row.contact.trim() || null,
        notes: row.notes.trim() || null,
        active: true,
        status_id: statusId,
      }
    })).select(personCoreSelect)
    if (error) {
      const details = `${(error as { message?: string; details?: string }).message ?? ''} ${(error as { details?: string }).details ?? ''}`.toLocaleLowerCase()
      const collision = batch.find((row) => details.includes(nameKey(row.name))) ?? batch[0]
      throw mapUniqueNameError(error, 'volunteer', collision?.name ?? '')
    }
    const inserted = (data ?? []) as Volunteer[]
    const rowByName = new Map(batch.map((row) => [nameKey(row.name), row]))
    const volunteerByName = new Map(inserted.map((volunteer) => [nameKey(volunteer.name), volunteer]))
    const links: VolunteerTag[] = []
    for (const [normalizedName, row] of rowByName) {
      const volunteer = volunteerByName.get(normalizedName)
      if (!volunteer) continue
      const ids = new Set(row.tagNames.map((tagName) => knownTags.get(nameKey(tagName))?.id).filter((id): id is string => Boolean(id)))
      for (const tagId of ids) links.push({ church_id: churchId, volunteer_id: volunteer.id, tag_id: tagId })
    }
    for (let linkOffset = 0; linkOffset < links.length; linkOffset += 500) {
      const { error: linkError } = await client().from('volunteer_tags').insert(links.slice(linkOffset, linkOffset + 500))
      if (linkError) throw linkError
    }
    created += inserted.length
  }

  const summary = { created, duplicates, errors, tagsCreated, unknownTagsSkipped }
  await logStructureActivity(churchId, 'import', 'volunteers', churchId, summary)
  return summary
}

const eventSelect = 'id, church_id, title, event_type, event_date, start_time, allow_overlap, notes, series_id, section_id'
const eventSlotSelect = 'id, event_id, label, group_label, sort_order, tag_id, node_id'

export async function loadScheduleRange(churchId: string, fromDate: string, toDate: string): Promise<ScheduleRangeData> {
  const events: ScheduleEvent[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client().from('events').select(eventSelect).eq('church_id', churchId)
      .gte('event_date', fromDate).lte('event_date', toDate)
      .order('event_date').order('start_time').order('title')
      .range(offset, offset + 999)
    if (error) throw error
    const page = (data ?? []) as ScheduleEvent[]
    events.push(...page)
    if (page.length < 1000) break
  }

  const slots: EventSlot[] = []
  const filledSlots = new Map<string, Set<string>>()
  const eventIds = events.map((event) => event.id)
  for (let start = 0; start < eventIds.length; start += 200) {
    const idBatch = eventIds.slice(start, start + 200)
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client().from('event_slots').select(eventSlotSelect)
        .in('event_id', idBatch).order('event_id').order('sort_order').order('id')
        .range(offset, offset + 999)
      if (error) throw error
      const page = (data ?? []) as EventSlot[]
      slots.push(...page)
      if (page.length < 1000) break
    }
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client().from('assignments').select('event_id, slot_id, volunteer_id')
        .in('event_id', idBatch).order('event_id').order('slot_id').order('volunteer_id')
        .range(offset, offset + 999)
      if (error) throw error
      const page = (data ?? []) as { event_id: string; slot_id: string; volunteer_id: string }[]
      for (const assignment of page) {
        const set = filledSlots.get(assignment.event_id) ?? new Set<string>()
        set.add(assignment.slot_id)
        filledSlots.set(assignment.event_id, set)
      }
      if (page.length < 1000) break
    }
  }

  return {
    events,
    slots,
    filledCounts: Object.fromEntries([...filledSlots].map(([eventId, ids]) => [eventId, ids.size])),
  }
}

export async function loadSlotAssignmentWorkspace(churchId: string, eventId: string, membershipId: string | null): Promise<SlotAssignmentWorkspace> {
  const [assignments, volunteers, volunteerTags, ministries, nodes, tags, sections] = await Promise.all([
    loadPages<EventAssignmentRow>((from, to) => client().from('assignments').select('id, event_id, slot_id, volunteer_id, custom_name').eq('event_id', eventId).order('slot_id').order('volunteer_id').range(from, to)),
    loadPages<Volunteer>((from, to) => client().from('people').select(personCoreSelect).eq('church_id', churchId).order('name').order('id').range(from, to)),
    loadPages<VolunteerTag>((from, to) => client().from('volunteer_tags').select('volunteer_id, tag_id, church_id').eq('church_id', churchId).order('volunteer_id').order('tag_id').range(from, to)),
    membershipId ? loadPages<MembershipMinistry>((from, to) => client().from('membership_ministries').select('membership_id, node_id, church_id').eq('church_id', churchId).eq('membership_id', membershipId).order('node_id').range(from, to)) : Promise.resolve([]),
    loadPages<MinistryNode>((from, to) => client().from('ministry_nodes').select(structureSelect).eq('church_id', churchId).order('id').range(from, to)),
    loadPages<ChurchTag>((from, to) => client().from('tags').select(tagSelect).eq('church_id', churchId).order('id').range(from, to)),
    loadStructureSections(churchId),
  ])
  const schedulableNodes = filterSchedulableNodes(nodes, sections)
  return {
    assignments,
    volunteers,
    volunteerTags,
    ministryNodeIds: ministries.map((item) => item.node_id),
    nodes: schedulableNodes,
    tags,
  }
}

export async function setSlotAssignment(
  churchId: string,
  eventId: string,
  slotId: string,
  current: EventAssignmentRow | undefined,
  volunteerId: string | null,
  customName: string | null = null
) {
  const cleanCustomName = customName?.trim() || null
  const saved = await persistAssignment({
    update: async (id, values) => {
      const { data, error } = await client().from('assignments').update(values).eq('id', id).select('id, event_id, slot_id, volunteer_id, custom_name').single()
      if (error) throw error
      return data as EventAssignmentRow
    },
    insert: async (values) => {
      const { data, error } = await client().from('assignments').insert(values).select('id, event_id, slot_id, volunteer_id, custom_name').single()
      if (error) throw error
      return data as EventAssignmentRow
    },
    remove: async (id) => {
      const { error } = await client().from('assignments').delete().eq('id', id)
      if (error) throw error
    },
  }, { church_id: churchId, event_id: eventId, slot_id: slotId }, current, volunteerId, cleanCustomName)
  const { error: logError } = await client().from('activity_log').insert({
    church_id: churchId,
    action: volunteerId || cleanCustomName ? 'assign' : 'unassign',
    entity: 'assignment',
    entity_id: slotId,
    details: { event_id: eventId, volunteer_id: volunteerId, custom_name: cleanCustomName },
  })
  if (logError) throw logError
  return saved
}

export async function loadAssignmentPageData(churchId: string, eventId: string, membershipId: string | null) {
  const [eventResult, slots, workspace] = await Promise.all([
    client().from('events').select(eventSelect).eq('church_id', churchId).eq('id', eventId).maybeSingle(),
    loadPages<EventSlot>((from, to) => client().from('event_slots').select(eventSlotSelect).eq('event_id', eventId).order('sort_order').order('id').range(from, to)),
    loadSlotAssignmentWorkspace(churchId, eventId, membershipId),
  ])
  if (eventResult.error) throw new Error(eventResult.error.message)
  if (!eventResult.data) throw new Error('This event could not be found in your church schedule.')
  const allowedNodeIds = new Set(workspace.nodes.map((node) => node.id))
  const filteredSlots = slots.filter((slot) => !slot.node_id || allowedNodeIds.has(slot.node_id))
  return { event: eventResult.data as ScheduleEvent, slots: filteredSlots, ...workspace }
}

export async function previewMissingEventRoles(churchId: string, eventId: string) {
  const [nodes, slots, sections] = await Promise.all([
    loadPages<MinistryNode>((from, to) => client().from('ministry_nodes').select(structureSelect).eq('church_id', churchId).range(from, to)),
    loadPages<EventSlot>((from, to) => client().from('event_slots').select(eventSlotSelect).eq('event_id', eventId).range(from, to)),
    loadStructureSections(churchId),
  ])
  const schedulableNodes = filterSchedulableNodes(nodes, sections)
  const existing = new Set(slots.map((slot) => slot.node_id).filter(Boolean))
  const byId = new Map(schedulableNodes.map((node) => [node.id, node]))
  const missing = schedulableNodes.filter((node) => node.tag_id && !existing.has(node.id)).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)).map((node) => ({
    church_id: churchId,
    event_id: eventId,
    node_id: node.id,
    label: node.name,
    tag_id: node.tag_id,
    sort_order: node.sort_order,
    group_label: groupLabelForNode(node, byId),
  }))
  return missing
}

export async function addMissingEventRoles(churchId: string, eventId: string) {
  const missing = await previewMissingEventRoles(churchId, eventId)
  if (!missing.length) return 0
  const { error } = await client().from('event_slots').insert(missing)
  if (error) throw error
  const { error: logError } = await client().from('activity_log').insert({ church_id: churchId, action: 'add_missing_roles', entity: 'event', entity_id: eventId, details: { count: missing.length } })
  if (logError) throw logError
  return missing.length
}

export async function addEventRole(churchId: string, eventId: string, nodeId: string) {
  const [nodes, slots, sections] = await Promise.all([
    loadPages<MinistryNode>((from, to) => client().from('ministry_nodes').select(structureSelect).eq('church_id', churchId).order('id').range(from, to)),
    loadPages<EventSlot>((from, to) => client().from('event_slots').select(eventSlotSelect).eq('event_id', eventId).order('sort_order').range(from, to)),
    loadStructureSections(churchId),
  ])
  const schedulableNodes = filterSchedulableNodes(nodes, sections)
  const node = schedulableNodes.find((item) => item.id === nodeId)
  if (!node?.tag_id) throw new Error('Choose a tagged role from a scheduling-enabled section.')
  if (slots.some((slot) => slot.node_id === nodeId)) throw new Error('This role is already included in the event.')
  const byId = new Map(schedulableNodes.map((item) => [item.id, item]))
  const { data, error } = await client().from('event_slots').insert({
    church_id: churchId,
    event_id: eventId,
    node_id: node.id,
    label: formatName(node.name),
    tag_id: node.tag_id,
    group_label: groupLabelForNode(node, byId),
    sort_order: slots.reduce((max, slot) => Math.max(max, slot.sort_order), -1) + 1,
  }).select(eventSlotSelect).single()
  if (error) throw error
  const role = data as EventSlot
  const { error: logError } = await client().from('activity_log').insert({ church_id: churchId, action: 'add_role', entity: 'event_slot', entity_id: role.id, details: { event_id: eventId, node_id: node.id } })
  if (logError) throw logError
  return role
}

export async function removeEventRole(churchId: string, eventId: string, slot: EventSlot) {
  const { error: assignmentError } = await client().from('assignments').delete().eq('event_id', eventId).eq('slot_id', slot.id)
  if (assignmentError) throw assignmentError
  const { error } = await client().from('event_slots').delete().eq('event_id', eventId).eq('id', slot.id)
  if (error) throw error
  const { error: logError } = await client().from('activity_log').insert({ church_id: churchId, action: 'remove_role', entity: 'event_slot', entity_id: slot.id, details: { event_id: eventId, label: slot.label } })
  if (logError) throw logError
}

function groupLabelForNode(node: MinistryNode, byId: Map<string, MinistryNode>) {
  const ancestors: MinistryNode[] = []
  let current: MinistryNode | undefined = node
  while (current?.parent_id) {
    current = byId.get(current.parent_id)
    if (current) ancestors.unshift(current)
  }
  return ancestors.slice(1).map((ancestor) => ancestor.name).join(' > ') || null
}

export async function createScheduleEvent(input: ScheduleEventInput): Promise<string> {
  const { data, error } = await client().rpc('create_event', {
    p_title: input.title,
    p_event_date: input.event_date,
    p_start_time: input.start_time,
    p_event_type: input.event_type,
    p_allow_overlap: input.allow_overlap,
    p_series_id: input.series_id,
    p_notes: input.notes,
    p_section_id: input.section_id ?? null,
  })
  if (error) throw error
  if (!data) throw new Error('The event was created, but no event ID was returned.')
  return data as string
}

export async function updateScheduleEvent(churchId: string, event: ScheduleEvent, input: ScheduleEventInput) {
  const { error } = await client().from('events').update({
    title: input.title,
    event_type: input.event_type,
    event_date: input.event_date,
    start_time: input.start_time,
    allow_overlap: input.allow_overlap,
    notes: input.notes,
    section_id: input.section_id ?? null,
  }).eq('church_id', churchId).eq('id', event.id)
  if (error) throw error
  await logStructureActivity(churchId, 'edit', 'event', event.id, {
    title_from: event.title,
    title_to: input.title,
    event_type_from: event.event_type,
    event_type_to: input.event_type,
    event_date_from: event.event_date,
    event_date_to: input.event_date,
    start_time_from: event.start_time,
    start_time_to: input.start_time,
    allow_overlap_from: event.allow_overlap,
    allow_overlap_to: input.allow_overlap,
    notes_changed: event.notes !== input.notes,
    section_id_from: event.section_id ?? null,
    section_id_to: input.section_id ?? null,
  })
}

export async function loadScheduleSeries(churchId: string, seriesId: string): Promise<ScheduleEvent[]> {
  const events: ScheduleEvent[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client().from('events').select(eventSelect).eq('church_id', churchId).eq('series_id', seriesId)
      .order('event_date').range(offset, offset + 999)
    if (error) throw error
    const page = (data ?? []) as ScheduleEvent[]
    events.push(...page)
    if (page.length < 1000) break
  }
  return events
}

export async function deleteScheduleEvent(churchId: string, event: ScheduleEvent) {
  const { error } = await client().from('events').delete().eq('church_id', churchId).eq('id', event.id)
  if (error) throw error
  await logStructureActivity(churchId, 'delete', 'event', event.id, { title: event.title, event_date: event.event_date })
}

export async function deleteScheduleSeries(churchId: string, event: ScheduleEvent): Promise<number> {
  if (!event.series_id) throw new Error('This event is not part of a recurring series.')
  const series = await loadScheduleSeries(churchId, event.series_id)
  const laterEvents = series.filter((item) => item.event_date >= event.event_date)
  for (const item of laterEvents) {
    const { error } = await client().from('events').delete().eq('church_id', churchId).eq('id', item.id)
    if (error) throw error
    await logStructureActivity(churchId, 'delete', 'event', item.id, { title: item.title, event_date: item.event_date, series_id: event.series_id })
  }
  if (laterEvents.length) {
    await logStructureActivity(churchId, 'series_delete', 'event_series', event.series_id, {
      from_date: event.event_date,
      deleted_count: laterEvents.length,
    })
  }
  return laterEvents.length
}

export async function loadScheduleImageData(churchId: string, monthStart: string, monthEnd: string): Promise<ScheduleImageData> {
  const [sections] = await Promise.all([loadStructureSections(churchId)])
  const events: ScheduleImageEvent[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client().from('events')
      .select('id, title, event_type, event_date, start_time')
      .eq('church_id', churchId).gte('event_date', monthStart).lte('event_date', monthEnd)
      .order('event_date').order('start_time').order('title').order('id')
      .range(offset, offset + 999)
    if (error) throw error
    const page = (data ?? []) as ScheduleImageEvent[]
    events.push(...page)
    if (page.length < 1000) break
  }

  const eventIds = events.map((event) => event.id)
  const slots: EventSlot[] = []
  const assignments: ScheduleImageAssignment[] = []
  for (let start = 0; start < eventIds.length; start += 200) {
    const idBatch = eventIds.slice(start, start + 200)
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client().from('event_slots').select(eventSlotSelect)
        .in('event_id', idBatch).order('event_id').order('sort_order').order('id')
        .range(offset, offset + 999)
      if (error) throw error
      const page = (data ?? []) as EventSlot[]
      slots.push(...page)
      if (page.length < 1000) break
    }
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client().from('assignments').select('event_id, slot_id, volunteer_id, custom_name')
        .in('event_id', idBatch).order('event_id').order('slot_id').order('volunteer_id')
        .range(offset, offset + 999)
      if (error) throw error
      const page = (data ?? []) as ScheduleImageAssignment[]
      assignments.push(...page)
      if (page.length < 1000) break
    }
  }

  const volunteerIds = [...new Set(assignments.map((assignment) => assignment.volunteer_id).filter((id): id is string => Boolean(id)))]
  const volunteers: VolunteerName[] = []
  for (let start = 0; start < volunteerIds.length; start += 200) {
    const { data, error } = await client().from('people').select('id, name')
      .eq('church_id', churchId).in('id', volunteerIds.slice(start, start + 200)).order('name').order('id')
    if (error) throw error
    volunteers.push(...((data ?? []) as VolunteerName[]))
  }

  const allNodes: (ScheduleImageData['ministryNodes'][number] & { section_id?: string | null })[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client().from('ministry_nodes')
      .select('id, parent_id, name, tag_id, sort_order, section_id').eq('church_id', churchId)
      .order('sort_order').order('name').order('id').range(offset, offset + 999)
    if (error) throw error
    const page = (data ?? []) as (ScheduleImageData['ministryNodes'][number] & { section_id?: string | null })[]
    allNodes.push(...page)
    if (page.length < 1000) break
  }

  const ministryNodes = filterSchedulableNodes(allNodes, sections).map(({ id, parent_id, name, tag_id, sort_order }) => ({
    id,
    parent_id,
    name,
    tag_id,
    sort_order,
  }))

  return { events, slots, assignments, volunteers, ministryNodes }
}

export async function loadScheduleEventsInRange(churchId: string, startDate: string, endDate: string): Promise<ScheduleEvent[]> {
  return loadPages<ScheduleEvent>(async (from, to) => client().from('events')
    .select(eventSelect).eq('church_id', churchId).gte('event_date', startDate).lte('event_date', endDate)
    .order('event_date').order('start_time').order('title').order('id').range(from, to))
}

export async function loadEventTypeValues(churchId: string): Promise<string[]> {
  const rows = await loadPages<{ event_type: string }>((from, to) => client().from('events')
    .select('event_type').eq('church_id', churchId).order('event_type').range(from, to))
  return rows.map((row) => row.event_type).filter((value): value is string => Boolean(value))
}

export async function duplicateEvents(eventIds: string[], newDates: string[], copyAssignments: boolean): Promise<DuplicateEventsResult> {
  if (eventIds.length !== newDates.length) throw new Error('Each source event needs one destination date.')
  const { data, error } = await client().rpc('duplicate_events', {
    p_event_ids: eventIds,
    p_new_dates: newDates,
    p_copy_assignments: copyAssignments,
  })
  if (error) throw error
  const result = (Array.isArray(data) ? data[0] : data) as DuplicateEventsResult | null
  if (!result) throw new Error('The database did not return a duplication summary.')
  return result
}

async function loadPages<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999)
    if (error) throw new Error(error.message)
    const page = (data ?? []) as T[]
    rows.push(...page)
    if (page.length < 1000) return rows
  }
}

export async function loadBackupData(churchId: string): Promise<BackupData> {
  const [volunteers, volunteerTags, tags, nodes, events, slots, assignments, members, membershipMinistries] = await Promise.all([
    loadPages<Volunteer>((from, to) => client().from('people').select(personCoreSelect).eq('church_id', churchId).order('id').range(from, to)),
    loadPages<VolunteerTag>((from, to) => client().from('volunteer_tags').select('volunteer_id, tag_id, church_id').eq('church_id', churchId).order('volunteer_id').order('tag_id').range(from, to)),
    loadPages<ChurchTag>((from, to) => client().from('tags').select(tagSelect).eq('church_id', churchId).order('name').order('id').range(from, to)),
    loadPages<MinistryNode>((from, to) => client().from('ministry_nodes').select(structureSelect).eq('church_id', churchId).order('sort_order').order('id').range(from, to)),
    loadPages<ScheduleEvent>((from, to) => client().from('events').select(eventSelect).eq('church_id', churchId).order('event_date').order('start_time').order('id').range(from, to)),
    loadPages<EventSlot>((from, to) => client().from('event_slots').select(eventSlotSelect).order('event_id').order('sort_order').order('id').range(from, to)),
    loadPages<ScheduleImageAssignment>((from, to) => client().from('assignments').select('event_id, slot_id, volunteer_id, custom_name').order('event_id').order('slot_id').order('volunteer_id').range(from, to)),
    loadPages<Pick<TeamMember, 'id' | 'email' | 'role'>>((from, to) => client().from('memberships').select('id, email, role').eq('church_id', churchId).order('email').order('id').range(from, to)),
    loadPages<MembershipMinistry>((from, to) => client().from('membership_ministries').select('membership_id, node_id, church_id').eq('church_id', churchId).order('membership_id').order('node_id').range(from, to)),
  ])

  const relevantEventIds = new Set(events.map((event) => event.id))
  const relevantSlots = slots.filter((slot) => relevantEventIds.has(slot.event_id))
  const relevantSlotIds = new Set(relevantSlots.map((slot) => slot.id))
  const relevantAssignments = assignments.filter((assignment) => relevantSlotIds.has(assignment.slot_id))
  const volunteerIds = new Set(volunteers.map((volunteer) => volunteer.id))
  const tagsByVolunteer = new Map<string, string[]>()
  const tagById = new Map(tags.map((tag) => [tag.id, tag.name]))
  for (const link of volunteerTags) {
    if (!volunteerIds.has(link.volunteer_id)) continue
    const names = tagsByVolunteer.get(link.volunteer_id) ?? []
    const name = tagById.get(link.tag_id)
    if (name) names.push(name)
    tagsByVolunteer.set(link.volunteer_id, names)
  }
  return {
    volunteers: volunteers.map((volunteer) => ({ ...volunteer, tags: (tagsByVolunteer.get(volunteer.id) ?? []).sort((a, b) => a.localeCompare(b)) })),
    tags,
    nodes,
    events,
    slots: relevantSlots,
    assignments: relevantAssignments,
    volunteerNames: volunteers.map(({ id, name }) => ({ id, name })),
    members,
    membershipMinistries,
  }
}

export async function loadStructureSections(churchId: string): Promise<StructureSection[]> {
  const { data, error } = await client()
    .from('structure_sections')
    .select('id, church_id, name, sort_order, use_for_scheduling, created_at')
    .eq('church_id', churchId)
    .order('sort_order')
    .order('created_at')
  if (error) throw error
  return (data ?? []) as StructureSection[]
}

export async function createStructureSection(
  churchId: string,
  input: { name: string; use_for_scheduling?: boolean; sort_order?: number }
): Promise<StructureSection> {
  const cleanName = formatName(input.name)
  if (!cleanName) throw new Error('Section name is required.')
  const { data, error } = await client()
    .from('structure_sections')
    .insert({
      church_id: churchId,
      name: cleanName,
      use_for_scheduling: input.use_for_scheduling ?? false,
      sort_order: input.sort_order ?? 0,
    })
    .select('id, church_id, name, sort_order, use_for_scheduling, created_at')
    .single()
  if (error) throw error
  return data as StructureSection
}

export async function updateStructureSection(
  churchId: string,
  sectionId: string,
  patch: Partial<Pick<StructureSection, 'name' | 'use_for_scheduling' | 'sort_order'>>
): Promise<StructureSection> {
  const payload = { ...patch }
  if (payload.name !== undefined) {
    payload.name = formatName(payload.name)
    if (!payload.name) throw new Error('Section name is required.')
  }
  const { data, error } = await client()
    .from('structure_sections')
    .update(payload)
    .eq('church_id', churchId)
    .eq('id', sectionId)
    .select('id, church_id, name, sort_order, use_for_scheduling, created_at')
    .single()
  if (error) throw error
  return data as StructureSection
}

export async function copyStructureNodes(
  churchId: string,
  input: {
    source_section_id: string
    target_section_id: string
    node_ids: string[]
    target_parent_id?: string | null
    copy_members?: boolean
  }
): Promise<number> {
  if (!input.node_ids.length) return 0
  const { data, error } = await client().rpc('copy_structure_nodes', {
    p_church_id: churchId,
    p_source_section_id: input.source_section_id,
    p_target_section_id: input.target_section_id,
    p_node_ids: input.node_ids,
    p_target_parent_id: input.target_parent_id ?? null,
    p_copy_members: input.copy_members ?? false,
  })
  if (error) throw error
  return Number(data ?? 0)
}

export async function deleteStructureSection(
  churchId: string,
  section: Pick<StructureSection, 'id' | 'name'>
): Promise<void> {
  const { error } = await client()
    .from('structure_sections')
    .delete()
    .eq('church_id', churchId)
    .eq('id', section.id)
  if (error) throw error
  await logStructureActivity(churchId, 'delete', 'structure_section', section.id, {
    name: section.name,
  })
}

export async function loadStructureMembers(churchId: string): Promise<StructureMember[]> {
  const { data, error } = await client()
    .from('structure_members')
    .select('church_id, node_id, person_id, role_label, joined_at')
    .eq('church_id', churchId)
  if (error) throw error
  return (data ?? []) as StructureMember[]
}

export async function upsertStructureMember(
  churchId: string,
  nodeId: string,
  personId: string,
  roleLabel: string | null = null
): Promise<StructureMember> {
  const { data, error } = await client()
    .from('structure_members')
    .upsert({
      church_id: churchId,
      node_id: nodeId,
      person_id: personId,
      role_label: roleLabel?.trim() || null,
    })
    .select('church_id, node_id, person_id, role_label, joined_at')
    .single()
  if (error) throw error
  return data as StructureMember
}

export async function removeStructureMember(
  churchId: string,
  nodeId: string,
  personId: string
): Promise<void> {
  const { error } = await client()
    .from('structure_members')
    .delete()
    .eq('church_id', churchId)
    .eq('node_id', nodeId)
    .eq('person_id', personId)
  if (error) throw error
}

export async function loadPeopleStatuses(churchId: string): Promise<PeopleStatus[]> {
  const { data, error } = await client()
    .from('people_statuses')
    .select('id, church_id, name, slug, sort_order, is_system')
    .eq('church_id', churchId)
    .order('sort_order')
    .order('name')
  if (error) throw error
  return (data ?? []) as PeopleStatus[]
}

export async function createPeopleStatus(
  churchId: string,
  name: string,
  sortOrder = 100
): Promise<PeopleStatus> {
  const cleanName = formatName(name)
  if (!cleanName) throw new Error('Status name is required.')
  const slug = cleanName.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'status'
  const { data, error } = await client()
    .from('people_statuses')
    .insert({
      church_id: churchId,
      name: cleanName,
      slug,
      sort_order: sortOrder,
      is_system: false,
    })
    .select('id, church_id, name, slug, sort_order, is_system')
    .single()
  if (error) throw error
  return data as PeopleStatus
}

export async function renamePeopleStatus(
  churchId: string,
  statusId: string,
  name: string
): Promise<PeopleStatus> {
  const cleanName = formatName(name)
  if (!cleanName) throw new Error('Status name is required.')
  const { data, error } = await client()
    .from('people_statuses')
    .update({ name: cleanName })
    .eq('church_id', churchId)
    .eq('id', statusId)
    .select('id, church_id, name, slug, sort_order, is_system')
    .single()
  if (error) throw error
  return data as PeopleStatus
}

export async function deletePeopleStatus(
  churchId: string,
  statusId: string
): Promise<void> {
  const { error } = await client()
    .from('people_statuses')
    .delete()
    .eq('church_id', churchId)
    .eq('id', statusId)
  if (error) throw error
}

export async function loadHouseholds(churchId: string): Promise<Household[]> {
  const { data, error } = await client()
    .from('households')
    .select('id, church_id, name, address, created_at')
    .eq('church_id', churchId)
    .order('name')
  if (error) throw error
  return (data ?? []) as Household[]
}

export async function loadPeople(churchId: string): Promise<Person[]> {
  const { data, error } = await client()
    .from('people')
    .select('id, church_id, name, contact, birthday, notes, active, status_id, household_id, household_role, created_at')
    .eq('church_id', churchId)
    .order('name')
  if (error) throw error
  return (data ?? []) as Person[]
}

export async function setPersonActive(
  churchId: string,
  personId: string,
  active: boolean
): Promise<Person> {
  const { data, error } = await client()
    .from('people')
    .update({ active })
    .eq('church_id', churchId)
    .eq('id', personId)
    .select('id, church_id, name, contact, birthday, notes, active, status_id, household_id, household_role, created_at')
    .single()
  if (error) throw error
  return data as Person
}

export async function loadPersonPastoralNotes(
  churchId: string,
  personId: string
): Promise<PersonPastoralNote[]> {
  const { data, error } = await client()
    .from('person_pastoral_notes')
    .select('id, church_id, person_id, author_id, body, created_at')
    .eq('church_id', churchId)
    .eq('person_id', personId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as PersonPastoralNote[]
}
