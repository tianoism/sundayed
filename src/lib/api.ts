import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { supabase } from '../supabase'
import type { AppMembership, ChurchTag, MembershipWithChurch, MinistryNode, NewMinistryNode, StructureData } from './types'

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
  const { data, error } = await client().auth.signUp({ email, password })
  if (error) throw error
  return data
}

export async function signOut() {
  const { error } = await client().auth.signOut()
  if (error) throw error
}

export async function loadMembership(userId: string): Promise<AppMembership | null> {
  const { data, error } = await client()
    .from('memberships')
    .select('user_id, church_id, role, email, churches(id, name)')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const row = data as unknown as MembershipWithChurch
  if (!row.churches) throw new Error('Your membership was found, but its church could not be loaded.')
  return {
    membership: {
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

const structureSelect = 'id, church_id, parent_id, name, tag_id, sort_order'
const tagSelect = 'id, church_id, name'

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

async function logStructureActivity(churchId: string, action: string, entity: 'tag' | 'ministry_node', entityId: string, details: Record<string, unknown>) {
  const { error } = await client().from('activity_log').insert({
    church_id: churchId,
    action,
    entity,
    entity_id: entityId,
    details,
  })
  if (error) throw error
}

function isDuplicateName(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const value = error as { code?: string; message?: string }
  return value.code === '23505' || /duplicate|unique constraint/i.test(value.message ?? '')
}

function rethrowTagError(error: unknown): never {
  if (isDuplicateName(error)) throw new Error('A tag with that name already exists in this church.')
  throw error
}

export async function createTag(churchId: string, name: string): Promise<ChurchTag> {
  const cleanName = name.trim()
  const existing = await loadStructure(churchId)
  if (existing.tags.some((tag) => tag.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
    throw new Error('A tag with that name already exists in this church.')
  }
  try {
    const { data, error } = await client().from('tags').insert({ church_id: churchId, name: cleanName }).select(tagSelect).single()
    if (error) rethrowTagError(error)
    const tag = data as ChurchTag
    await logStructureActivity(churchId, 'create', 'tag', tag.id, { name: tag.name })
    return tag
  } catch (error) {
    rethrowTagError(error)
  }
}

export async function renameTag(churchId: string, tag: ChurchTag, name: string): Promise<ChurchTag> {
  const cleanName = name.trim()
  const existing = await loadStructure(churchId)
  if (existing.tags.some((item) => item.id !== tag.id && item.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
    throw new Error('A tag with that name already exists in this church.')
  }
  try {
    const { data, error } = await client().from('tags').update({ name: cleanName }).eq('church_id', churchId).eq('id', tag.id).select(tagSelect).single()
    if (error) rethrowTagError(error)
    const updated = data as ChurchTag
    await logStructureActivity(churchId, 'rename', 'tag', tag.id, { from: tag.name, to: updated.name })
    return updated
  } catch (error) {
    rethrowTagError(error)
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
  const { data, error } = await client().from('ministry_nodes').insert(node).select(structureSelect).single()
  if (error) throw error
  const created = data as MinistryNode
  await logStructureActivity(node.church_id, 'create', 'ministry_node', created.id, {
    name: created.name,
    parent_id: created.parent_id,
    tag_id: created.tag_id,
  })
  return created
}

export async function renameMinistryNode(churchId: string, node: MinistryNode, name: string): Promise<MinistryNode> {
  const { data, error } = await client().from('ministry_nodes').update({ name }).eq('church_id', churchId).eq('id', node.id).select(structureSelect).single()
  if (error) throw error
  const updated = data as MinistryNode
  await logStructureActivity(churchId, 'rename', 'ministry_node', node.id, { from: node.name, to: updated.name })
  return updated
}

export async function setMinistryNodeTag(churchId: string, node: MinistryNode, tagId: string | null): Promise<MinistryNode> {
  if (tagId && node.tag_id === null) {
    const { count, error: childError } = await client().from('ministry_nodes').select('id', { count: 'exact', head: true }).eq('church_id', churchId).eq('parent_id', node.id)
    if (childError) throw childError
    if (count) throw new Error('This node has children. Remove its tag setting to make it a slot.')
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

  // Remove leaves first so this works whether or not the database cascades deletes.
  for (const node of subtree) {
    const { error } = await client().from('ministry_nodes').delete().eq('church_id', churchId).eq('id', node.id)
    if (error) throw error
    await logStructureActivity(churchId, 'delete', 'ministry_node', node.id, { name: node.name, parent_id: node.parent_id })
  }
  return subtree.length
}

export async function reorderMinistrySiblings(churchId: string, first: MinistryNode, second: MinistryNode) {
  // Swap in sequence to avoid needing a database transaction for a simple sibling reorder.
  const firstOrder = first.sort_order
  const secondOrder = second.sort_order
  for (const [node, sortOrder] of [[first, secondOrder], [second, firstOrder]] as const) {
    const { error } = await client().from('ministry_nodes').update({ sort_order: sortOrder }).eq('church_id', churchId).eq('id', node.id)
    if (error) throw error
    await logStructureActivity(churchId, 'reorder', 'ministry_node', node.id, { from: node.sort_order, to: sortOrder, parent_id: node.parent_id })
  }
}

async function ensureExampleTag(churchId: string, name: string) {
  const { data, error } = await client().from('tags').select(tagSelect).eq('church_id', churchId).ilike('name', name).limit(1).maybeSingle()
  if (error) throw error
  if (data) return data as ChurchTag
  return createTag(churchId, name)
}

async function ensureExampleNode(churchId: string, parentId: string | null, name: string, tagId: string | null) {
  let query = client().from('ministry_nodes').select(structureSelect).eq('church_id', churchId).eq('name', name)
  query = parentId === null ? query.is('parent_id', null) : query.eq('parent_id', parentId)
  const { data, error } = await query.order('sort_order').limit(1).maybeSingle()
  if (error) throw error
  if (data) {
    const existing = data as MinistryNode
    if (existing.tag_id !== tagId) return setMinistryNodeTag(churchId, existing, tagId)
    return existing
  }

  let orderQuery = client().from('ministry_nodes').select('sort_order').eq('church_id', churchId)
  orderQuery = parentId === null ? orderQuery.is('parent_id', null) : orderQuery.eq('parent_id', parentId)
  const { data: last, error: orderError } = await orderQuery.order('sort_order', { ascending: false }).limit(1).maybeSingle()
  if (orderError) throw orderError
  const sortOrder = last ? (last as { sort_order: number }).sort_order + 1 : 0
  return createMinistryNode({ church_id: churchId, parent_id: parentId, name, tag_id: tagId, sort_order: sortOrder })
}

export async function createExampleStructure(churchId: string) {
  const names = ['Electric Guitar', 'Acoustic Guitar', 'Bass', 'Keys', 'Drums', 'Singer', 'Dancer', 'Photographer', 'Videographer', 'Presenter']
  const tags = new Map<string, ChurchTag>()
  for (const name of names) tags.set(name, await ensureExampleTag(churchId, name))

  const worship = await ensureExampleNode(churchId, null, 'Worship Team', null)
  const musicians = await ensureExampleNode(churchId, worship.id, 'Musicians', null)
  for (const name of ['Electric Guitar', 'Acoustic Guitar', 'Bass', 'Keys', 'Drums']) {
    await ensureExampleNode(churchId, musicians.id, name, tags.get(name)!.id)
  }
  const singers = await ensureExampleNode(churchId, worship.id, 'Singers', null)
  for (const name of ['Worship Leader', 'Backup 1', 'Backup 2', 'Backup 3']) {
    await ensureExampleNode(churchId, singers.id, name, tags.get('Singer')!.id)
  }
  const dancers = await ensureExampleNode(churchId, worship.id, 'Dancers', null)
  for (const name of ['Dancer 1', 'Dancer 2', 'Dancer 3']) {
    await ensureExampleNode(churchId, dancers.id, name, tags.get('Dancer')!.id)
  }

  const media = await ensureExampleNode(churchId, null, 'Multi-Media Team', null)
  for (const name of ['Photographer', 'Videographer', 'Presenter']) {
    await ensureExampleNode(churchId, media.id, name, tags.get(name)!.id)
  }
}
