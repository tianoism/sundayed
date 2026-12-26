import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  copyStructureNodes,
  createExampleStructure,
  createMinistryNode,
  createStructureSection,
  createTag,
  deleteMinistrySubtree,
  deleteStructureSection,
  deleteTag,
  loadPeople,
  loadStructure,
  loadStructureMembers,
  loadStructureSections,
  removeStructureMember,
  renameMinistryNode,
  renameTag,
  reorderMinistrySiblings,
  setMinistryNodeTag,
  updateStructureSection,
  upsertStructureMember,
} from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import { useDialogAccessibility } from '../lib/useDialogAccessibility'
import type { ChurchTag, MinistryNode, Person, StructureData, StructureMember, StructureSection } from '../lib/types'
import { structureLevel } from '../lib/structureLevel'
import { formatName, hasDuplicateName } from '../lib/formatName'
import { duplicateNameMessage } from '../lib/nameErrors'
import { DirectionalIcon, StandardIcon } from './ui'
import { expandableNodeIds, reconcileExpandedNodes } from '../lib/structureExpansion'
import {
  DEFAULT_STRUCTURE_IMAGE_FIELDS,
  downloadStructureImage,
  renderStructureImage,
  type StructureImageFields,
  type StructureImageMember,
} from '../lib/exportStructureImage'

export default function StructurePage() {
  const { church, role } = useAuth()
  const [data, setData] = useState<StructureData>({ tags: [], nodes: [] })
  const [sections, setSections] = useState<StructureSection[]>([])
  const [structureMembers, setStructureMembers] = useState<StructureMember[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [activeSectionId, setActiveSectionId] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [previewImage, setPreviewImage] = useState<{ dataUrl: string; filename: string } | null>(null)
  const [exportFields, setExportFields] = useState<StructureImageFields>(DEFAULT_STRUCTURE_IMAGE_FIELDS)
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef<number | null>(null)
  const [tagName, setTagName] = useState('')
  const [addingRoot, setAddingRoot] = useState(false)
  const [addingSection, setAddingSection] = useState(false)
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null)
  const [editSectionName, setEditSectionName] = useState('')
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<string | null>(null)
  const [copyTarget, setCopyTarget] = useState<{ targetSectionId: string; targetParentId: string | null } | null>(null)
  const tagDuplicate = hasDuplicateName(tagName, data.tags)

  const isAdmin = role === 'admin'
  const refresh = useCallback(async () => {
    if (!church) return
    setLoading(true)
    setError('')
    try {
      const [next, nextSections, nextMembers, nextPeople] = await Promise.all([
        loadStructure(church.id),
        loadStructureSections(church.id).catch(() => [] as StructureSection[]),
        loadStructureMembers(church.id).catch(() => [] as StructureMember[]),
        loadPeople(church.id).catch(() => [] as Person[]),
      ])
      setData(next)
      setSections(nextSections)
      setStructureMembers(nextMembers)
      setPeople(nextPeople)
      setActiveSectionId((current) => {
        if (current && nextSections.some((section) => section.id === current)) return current
        return nextSections[0]?.id ?? ''
      })
      setExpanded((current) => reconcileExpandedNodes(current, next.nodes))
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [church])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => () => { if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current) }, [])

  function announceAdded(message: string) {
    setNotice(message)
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 4000)
  }

  async function mutate(action: () => Promise<void>): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      await action()
      await refresh()
      return true
    } catch (mutationError) {
      setError(errorMessage(mutationError))
      return false
    } finally {
      setBusy(false)
    }
  }

  const activeSection = useMemo(
    () => sections.find((section) => section.id === activeSectionId) ?? sections[0] ?? null,
    [sections, activeSectionId]
  )

  const visibleNodes = useMemo(() => {
    if (!activeSection) return data.nodes
    const isFirstSection = sections[0]?.id === activeSection.id
    return data.nodes.filter((node) => {
      if (node.section_id === activeSection.id) return true
      if (!node.section_id && isFirstSection) return true
      return false
    })
  }, [data.nodes, sections, activeSection])

  async function handleCreateSection(name: string, useForScheduling: boolean) {
    if (!church) return
    const cleanName = formatName(name)
    if (!cleanName || hasDuplicateName(cleanName, sections)) return
    const nextOrder = sections.reduce((max, section) => Math.max(max, section.sort_order), -1) + 1
    let createdId = ''
    const saved = await mutate(async () => {
      const created = await createStructureSection(church.id, {
        name: cleanName,
        use_for_scheduling: useForScheduling,
        sort_order: nextOrder,
      })
      createdId = created.id
      setAddingSection(false)
    })
    if (saved && createdId) {
      setActiveSectionId(createdId)
      announceAdded(`Added section ${cleanName}`)
    }
  }

  async function handleDeleteSection(section: StructureSection) {
    if (!church) return
    const remaining = sections.filter((item) => item.id !== section.id)
    const saved = await mutate(async () => {
      await deleteStructureSection(church.id, section)
      setConfirmDeleteSectionId(null)
    })
    if (saved) {
      setActiveSectionId(remaining[0]?.id ?? '')
      announceAdded(`Deleted section ${section.name}`)
    }
  }

  async function handleCopyNodes(
    sourceSectionId: string,
    nodeIds: string[],
    copyMembers: boolean
  ): Promise<boolean> {
    if (!church || !copyTarget || nodeIds.length === 0) return false
    let copiedCount = 0
    const saved = await mutate(async () => {
      copiedCount = await copyStructureNodes(church.id, {
        source_section_id: sourceSectionId,
        target_section_id: copyTarget.targetSectionId,
        node_ids: nodeIds,
        target_parent_id: copyTarget.targetParentId,
        copy_members: copyMembers,
      })
    })
    if (saved) {
      setCopyTarget(null)
      announceAdded(`Copied ${copiedCount} ${copiedCount === 1 ? 'item' : 'items'}`)
    }
    return saved
  }

  async function handleRenameSection(section: StructureSection, name: string) {
    if (!church) return
    const cleanName = formatName(name)
    if (!cleanName || hasDuplicateName(cleanName, sections, section.id)) return
    const saved = await mutate(async () => {
      await updateStructureSection(church.id, section.id, { name: cleanName })
      setEditingSectionId(null)
    })
    if (saved) announceAdded(`Renamed section to ${cleanName}`)
  }

  async function handleToggleScheduling(section: StructureSection) {
    if (!church) return
    const nextValue = !section.use_for_scheduling
    const saved = await mutate(async () => {
      await updateStructureSection(church.id, section.id, { use_for_scheduling: nextValue })
    })
    if (saved) {
      announceAdded(
        nextValue
          ? `${section.name} is now used for scheduling`
          : `${section.name} removed from scheduling`
      )
    }
  }

  async function addTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!church) return
    const name = formatName(tagName)
    if (!name || hasDuplicateName(name, data.tags)) return
    await mutate(async () => {
      await createTag(church.id, name)
      setTagName('')
    })
  }

  async function addRootNode(name: string, levelLabel: string) {
    if (!church) return
    const cleanName = formatName(name)
    if (!cleanName) return
    const nextOrder = visibleNodes.filter((node) => node.parent_id === null).reduce((max, node) => Math.max(max, node.sort_order), -1) + 1
    const added = await mutate(async () => {
      await createMinistryNode({
        church_id: church.id,
        parent_id: null,
        name: cleanName,
        tag_id: null,
        sort_order: nextOrder,
        section_id: activeSection?.id,
        level_label: levelLabel.trim() || null,
      })
      setAddingRoot(false)
    })
    if (added) announceAdded(`Added ${cleanName}`)
  }

  async function startExample() {
    if (!church) return
    if (await mutate(() => createExampleStructure(church.id))) announceAdded('Example structure added')
  }

  async function handleRenameTag(tag: ChurchTag, name: string): Promise<boolean> {
    if (!church) return false
    const cleanName = formatName(name)
    if (hasDuplicateName(cleanName, data.tags, tag.id)) return false
    return mutate(async () => { await renameTag(church.id, tag, cleanName) })
  }

  async function handleDeleteTag(tag: ChurchTag): Promise<boolean> {
    if (!church) return false
    return mutate(async () => { await deleteTag(church.id, tag) })
  }

  async function handleCreateChild(parent: MinistryNode, name: string, tagId: string | null, levelLabel: string): Promise<boolean> {
    if (!church) return false
    const cleanName = formatName(name)
    if (!cleanName) return false
    const siblings = data.nodes.filter((node) => node.parent_id === parent.id)
    const nextOrder = siblings.reduce((max, node) => Math.max(max, node.sort_order), -1) + 1
    const added = await mutate(async () => {
      await createMinistryNode({
        church_id: church.id,
        parent_id: parent.id,
        name: cleanName,
        tag_id: tagId,
        sort_order: nextOrder,
        section_id: parent.section_id ?? activeSection?.id,
        level_label: levelLabel.trim() || null,
      })
    })
    if (added) announceAdded(`Added ${cleanName} under ${parent.name}`)
    return added
  }

  async function handleAddSlots(parent: MinistryNode, baseName: string, count: number, tagId: string): Promise<boolean> {
    if (!church) return false
    const cleanBase = formatName(baseName)
    if (!cleanBase) return false
    const names = Array.from({ length: count }, (_, index) => formatName(count === 1 ? cleanBase : `${cleanBase} ${index + 1}`))
    const siblings = data.nodes.filter((node) => node.parent_id === parent.id)
    const firstOrder = siblings.reduce((max, node) => Math.max(max, node.sort_order), -1) + 1
    const added = await mutate(async () => {
      for (let index = 0; index < count; index += 1) {
        await createMinistryNode({
          church_id: church.id,
          parent_id: parent.id,
          name: names[index],
          tag_id: tagId,
          sort_order: firstOrder + index,
          section_id: parent.section_id ?? activeSection?.id,
        })
      }
    })
    if (added) announceAdded(`Added ${names.join(', ')} under ${parent.name}`)
    return added
  }

  async function handleNodeRename(node: MinistryNode, name: string): Promise<boolean> {
    if (!church) return false
    const cleanName = formatName(name)
    if (!cleanName) return false
    return mutate(async () => { await renameMinistryNode(church.id, node, cleanName) })
  }

  async function handleTagChange(node: MinistryNode, tagId: string | null): Promise<boolean> {
    if (!church) return false
    return mutate(async () => { await setMinistryNodeTag(church.id, node, tagId) })
  }

  async function handleDeleteNode(node: MinistryNode): Promise<boolean> {
    if (!church) return false
    return mutate(async () => { await deleteMinistrySubtree(church.id, node.id, data.nodes) })
  }

  async function handleMove(first: MinistryNode, second: MinistryNode): Promise<boolean> {
    if (!church) return false
    return mutate(async () => { await reorderMinistrySiblings(church.id, first, second) })
  }

  async function handleAssignMember(nodeId: string, personId: string, roleLabel: string): Promise<boolean> {
    if (!church || !personId) return false
    const person = people.find((item) => item.id === personId)
    const saved = await mutate(async () => {
      await upsertStructureMember(church.id, nodeId, personId, roleLabel.trim() || null)
    })
    if (saved && person) announceAdded(`Assigned ${person.name}`)
    return saved
  }

  async function handleRemoveMember(nodeId: string, personId: string): Promise<boolean> {
    if (!church) return false
    const person = people.find((item) => item.id === personId)
    const removed = await mutate(async () => {
      await removeStructureMember(church.id, nodeId, personId)
    })
    if (removed && person) announceAdded(`Removed ${person.name}`)
    return removed
  }

  const peopleById = useMemo(
    () => new Map(people.map((person) => [person.id, person])),
    [people]
  )

  const membersByNode = useMemo(() => {
    const map = new Map<string, StructureMember[]>()
    for (const member of structureMembers) {
      const list = map.get(member.node_id) ?? []
      list.push(member)
      map.set(member.node_id, list)
    }
    return map
  }, [structureMembers])

  const exportMembersByNodeId = useMemo(() => {
    const map = new Map<string, StructureImageMember[]>()
    for (const member of structureMembers) {
      const person = peopleById.get(member.person_id)
      if (!person) continue
      const list = map.get(member.node_id) ?? []
      list.push({ name: person.name, roleLabel: member.role_label })
      map.set(member.node_id, list)
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name))
    }
    return map
  }, [peopleById, structureMembers])

  function toggleExportField(key: keyof StructureImageFields) {
    const next: StructureImageFields = { ...exportFields, [key]: !exportFields[key] }
    if (key === 'showMembers' && !next.showMembers) next.showMemberRole = false
    if (key === 'showMemberRole' && next.showMemberRole) next.showMembers = true
    setExportFields(next)
    try {
      setPreviewImage(
        renderStructureImage({
          churchName: church?.name,
          sectionName: activeSection?.name ?? 'Church structure',
          nodes: visibleNodes,
          membersByNodeId: exportMembersByNodeId,
          fields: next,
        })
      )
    } catch (exportError) {
      setError(errorMessage(exportError))
    }
  }

  const roots = useMemo(() => visibleNodes.filter((node) => node.parent_id === null).sort(bySort), [visibleNodes])
  const childrenByParent = useMemo(() => {
    const map = new Map<string, MinistryNode[]>()
    for (const node of visibleNodes) {
      if (node.parent_id === null) continue
      const siblings = map.get(node.parent_id) ?? []
      siblings.push(node)
      map.set(node.parent_id, siblings)
    }
    for (const siblings of map.values()) siblings.sort(bySort)
    return map
  }, [visibleNodes])

  if (loading && data.tags.length === 0 && data.nodes.length === 0) {
    return (
      <section className="structure-loading">
        <span className="loading-mark"><StandardIcon name="sparkles" /></span>
        <p>Loading your church structure…</p>
      </section>
    )
  }

  return (
    <section className="structure-page">
      <div className="structure-heading">
        <div>
          <p className="eyebrow"><span className="eyebrow-dot" /> CHURCH SETUP</p>
          <h1>Structure</h1>
          <p className="structure-subtitle">Customize your sections, hierarchy levels, and scheduling roles.</p>
        </div>
        <div className="structure-heading-actions">
          {visibleNodes.length > 0 && (
            <>
              <button className="secondary-button" type="button" onClick={() => setExpanded(expandableNodeIds(visibleNodes))} disabled={busy}>Expand all</button>
              <button className="secondary-button" type="button" onClick={() => setExpanded(new Set())} disabled={busy}>Collapse all</button>
              <button
                className="secondary-button"
                type="button"
                disabled={busy}
                onClick={() => {
                  try {
                    const result = renderStructureImage({
                      churchName: church?.name,
                      sectionName: activeSection?.name ?? 'Church structure',
                      nodes: visibleNodes,
                      membersByNodeId: exportMembersByNodeId,
                      fields: exportFields,
                    })
                    setPreviewImage(result)
                  } catch (exportError) {
                    setError(errorMessage(exportError))
                  }
                }}
              >
                Export PNG
              </button>
            </>
          )}
          {isAdmin && (
            <button className="secondary-button" type="button" onClick={() => setAddingSection((open) => !open)} disabled={busy}>+ Add section</button>
          )}
          {isAdmin && (
            <button className="primary-button heading-action" type="button" onClick={() => setAddingRoot((open) => !open)} disabled={busy}>+ Add item</button>
          )}
        </div>
      </div>

      {notice && <p className="message success structure-added-notice" role="status" aria-live="polite">{notice}</p>}
      {!isAdmin && <div className="readonly-note"><StandardIcon name="eye" /> You can view your church structure. Only admins can make changes.</div>}
      {error && (
        <div className="message error structure-error" role="alert">
          <span>{error}</span>
          <button type="button" className="inline-retry" onClick={() => void refresh()} disabled={loading}>Reload</button>
        </div>
      )}

      {addingSection && isAdmin && (
        <AddSectionForm
          sections={sections}
          disabled={busy}
          onCancel={() => setAddingSection(false)}
          onSubmit={handleCreateSection}
        />
      )}

      {sections.length > 0 && (
        <div className="volunteer-filters" role="tablist" aria-label="Structure sections">
          {sections.map((section) => {
            const isActive = activeSection?.id === section.id
            return (
              <button
                key={section.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={isActive ? 'primary-button' : 'secondary-button'}
                onClick={() => setActiveSectionId(section.id)}
              >
                {section.name}{section.use_for_scheduling ? ' · Scheduling' : ''}
              </button>
            )
          })}
        </div>
      )}

      <div className="structure-layout">
        <TagsPanel
          tags={data.tags}
          nodes={data.nodes}
          isAdmin={isAdmin}
          busy={busy}
          tagName={tagName}
          setTagName={setTagName}
          tagDuplicate={tagDuplicate}
          onAdd={addTag}
          onRename={handleRenameTag}
          onDelete={handleDeleteTag}
        />

        <section className="editor-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{activeSection ? activeSection.name.toUpperCase() : 'CHURCH STRUCTURE'}</p>
              {activeSection && editingSectionId === activeSection.id && isAdmin ? (
                <form
                  className="tag-edit-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void handleRenameSection(activeSection, editSectionName)
                  }}
                >
                  <input
                    autoComplete="off"
                    aria-label="Section name"
                    value={editSectionName}
                    onChange={(event) => setEditSectionName(event.target.value)}
                    onBlur={(event) => setEditSectionName(formatName(event.target.value))}
                    maxLength={80}
                    required
                    autoFocus
                  />
                  <button type="submit" aria-label="Save section name" disabled={busy || hasDuplicateName(editSectionName, sections, activeSection.id)}><StandardIcon name="check" /></button>
                  <button type="button" aria-label="Cancel rename" onClick={() => setEditingSectionId(null)}><StandardIcon name="close" /></button>
                </form>
              ) : (
                <h2>{activeSection ? activeSection.name : 'Church structure'}</h2>
              )}
            </div>
            <div className="node-actions">
              {activeSection && isAdmin && (
                <>
                  <label className="active-toggle">
                    <input
                      type="checkbox"
                      checked={activeSection.use_for_scheduling}
                      disabled={busy}
                      onChange={() => void handleToggleScheduling(activeSection)}
                    />
                    <span className="toggle-track" />
                    <span>Use for scheduling</span>
                  </label>
                  {sections.length > 1 && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => setCopyTarget({ targetSectionId: activeSection.id, targetParentId: null })}
                    >
                      Copy from…
                    </button>
                  )}
                  <button
                    type="button"
                    className="node-icon-button"
                    aria-label={`Rename ${activeSection.name}`}
                    title="Rename section"
                    disabled={busy}
                    onClick={() => {
                      setEditingSectionId(activeSection.id)
                      setEditSectionName(activeSection.name)
                    }}
                  >
                    <StandardIcon name="edit" />
                  </button>
                  <button
                    type="button"
                    className="node-icon-button"
                    aria-label={`Delete ${activeSection.name}`}
                    title="Delete section"
                    disabled={busy}
                    onClick={() => setConfirmDeleteSectionId(activeSection.id)}
                  >
                    <StandardIcon name="close" />
                  </button>
                </>
              )}
              <span className="count-label">{busy ? 'Saving…' : `${visibleNodes.length} ${visibleNodes.length === 1 ? 'item' : 'items'}`}</span>
            </div>
          </div>

          {activeSection && confirmDeleteSectionId === activeSection.id && isAdmin && (
            <div className="tree-confirm">
              <span>
                Delete section <strong>{activeSection.name}</strong> and its{' '}
                <strong>{visibleNodes.length} {visibleNodes.length === 1 ? 'item' : 'items'}</strong>?
                Linked events will remain in Schedule without a section.
              </span>
              <button
                type="button"
                className="danger-button"
                disabled={busy}
                onClick={() => void handleDeleteSection(activeSection)}
              >
                Delete section
              </button>
              <button
                type="button"
                className="cancel-button"
                disabled={busy}
                onClick={() => setConfirmDeleteSectionId(null)}
              >
                Cancel
              </button>
            </div>
          )}

          {addingRoot && isAdmin && (
            <AddRootForm
              nodes={data.nodes}
              disabled={busy}
              onCancel={() => setAddingRoot(false)}
              onSubmit={addRootNode}
            />
          )}

          {visibleNodes.length === 0 && !error ? (
            <div className="structure-empty">
              <div className="empty-illustration" aria-hidden="true"><span>⌘</span><i /><i /><i /></div>
              <h3>{activeSection ? `${activeSection.name} is empty` : 'Your structure starts here'}</h3>
              <p>Add an item and build out your own levels, or start with a sample structure.</p>
              {isAdmin && (
                <div className="empty-actions">
                  <button className="primary-button" type="button" onClick={() => setAddingRoot(true)} disabled={busy}>Add your first item <DirectionalIcon /></button>
                  {data.nodes.length === 0 && (
                    <button className="secondary-button" type="button" onClick={() => void startExample()} disabled={busy}>{busy ? 'Creating example…' : 'Start with an example'}<DirectionalIcon /></button>
                  )}
                </div>
              )}
            </div>
          ) : visibleNodes.length > 0 ? (
            <div className="tree-list">
              {roots.map((node, index) => (
                <TreeNode
                  key={node.id}
                  node={node}
                  depth={0}
                  siblings={roots}
                  siblingIndex={index}
                  nodes={visibleNodes}
                  allNodes={data.nodes}
                  childrenByParent={childrenByParent}
                  membersByNode={membersByNode}
                  people={people}
                  peopleById={peopleById}
                  tags={data.tags}
                  isAdmin={isAdmin}
                  busy={busy}
                  expanded={expanded}
                  onToggle={(id) => setExpanded((current) => toggleSet(current, id))}
                  onRename={handleNodeRename}
                  onTagChange={handleTagChange}
                  onCreateChild={handleCreateChild}
                  onAddSlots={handleAddSlots}
                  onDelete={handleDeleteNode}
                  onMove={handleMove}
                  onAssignMember={handleAssignMember}
                  onRemoveMember={handleRemoveMember}
                />
              ))}
            </div>
          ) : null}
        </section>
      </div>

      {copyTarget && isAdmin && (
        <CopyStructureDialog
          sections={sections}
          allNodes={data.nodes}
          targetSectionId={copyTarget.targetSectionId}
          disabled={busy}
          onClose={() => setCopyTarget(null)}
          onSubmit={handleCopyNodes}
        />
      )}

      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Structure image preview"
          onClick={() => setPreviewImage(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            background: 'rgba(0, 0, 0, 0.72)',
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '960px',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              padding: '1rem',
              borderRadius: '12px',
              border: '1px solid #3f3f46',
              background: '#18181b',
              color: '#f4f4f5',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
              <strong>{previewImage.filename}</strong>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  className="primary-button heading-action"
                  type="button"
                  onClick={() => {
                    downloadStructureImage(previewImage.dataUrl, previewImage.filename)
                    announceAdded('Exported structure image')
                  }}
                >
                  Download PNG
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setPreviewImage(null)}
                >
                  Close
                </button>
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.65rem 1.1rem',
                padding: '0.25rem 0',
                fontSize: '0.88rem',
              }}
            >
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={exportFields.showChurchName}
                  onChange={() => toggleExportField('showChurchName')}
                />
                Church name
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={exportFields.showNodeName}
                  onChange={() => toggleExportField('showNodeName')}
                />
                Item name
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={exportFields.showLevelLabel}
                  onChange={() => toggleExportField('showLevelLabel')}
                />
                Level label
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={exportFields.showMembers}
                  onChange={() => toggleExportField('showMembers')}
                />
                Assigned people
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: exportFields.showMembers ? 'pointer' : 'not-allowed', opacity: exportFields.showMembers ? 1 : 0.55 }}>
                <input
                  type="checkbox"
                  checked={exportFields.showMemberRole}
                  disabled={!exportFields.showMembers}
                  onChange={() => toggleExportField('showMemberRole')}
                />
                Person role
              </label>
            </div>
            <div
              style={{
                overflow: 'auto',
                borderRadius: '8px',
                border: '1px solid #27272a',
                background: '#121214',
                padding: '0.5rem',
              }}
            >
              <img
                src={previewImage.dataUrl}
                alt="Structure hierarchy preview"
                style={{ display: 'block', maxWidth: '100%', height: 'auto', margin: '0 auto' }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function AddSectionForm({ sections, disabled, onCancel, onSubmit }: {
  sections: StructureSection[]
  disabled: boolean
  onCancel: () => void
  onSubmit: (name: string, useForScheduling: boolean) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [useForScheduling, setUseForScheduling] = useState(false)
  const duplicate = hasDuplicateName(name, sections)

  return (
    <form
      className="add-ministry-form"
      onSubmit={(event) => {
        event.preventDefault()
        const clean = formatName(name)
        if (clean && !duplicate) void onSubmit(clean, useForScheduling)
      }}
    >
      <label htmlFor="new-section">Section name</label>
      <input
        id="new-section"
        autoComplete="off"
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={(event) => setName(formatName(event.target.value))}
        maxLength={80}
        placeholder="e.g. Midweek Service, Youth, Small Groups"
        required
        autoFocus
      />
      <label className="active-toggle">
        <input
          type="checkbox"
          checked={useForScheduling}
          onChange={(event) => setUseForScheduling(event.target.checked)}
        />
        <span className="toggle-track" />
        <span>Use for scheduling</span>
      </label>
      {duplicate && <p className="inline-field-error" role="status">{duplicateNameMessage('structure', name)}</p>}
      <button className="primary-button" type="submit" disabled={disabled || !name.trim() || duplicate}>Add section</button>
      <button className="cancel-button" type="button" onClick={onCancel} disabled={disabled}>Cancel</button>
    </form>
  )
}

function CopyStructureDialog({
  sections,
  allNodes,
  targetSectionId,
  disabled,
  onClose,
  onSubmit,
}: {
  sections: StructureSection[]
  allNodes: MinistryNode[]
  targetSectionId: string
  disabled: boolean
  onClose: () => void
  onSubmit: (sourceSectionId: string, nodeIds: string[], copyMembers: boolean) => Promise<boolean>
}) {
  const sourceSections = useMemo(
    () => sections.filter((section) => section.id !== targetSectionId),
    [sections, targetSectionId]
  )
  const [sourceSectionId, setSourceSectionId] = useState(sourceSections[0]?.id ?? '')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [copyMembers, setCopyMembers] = useState(false)
  const dialogRef = useDialogAccessibility<HTMLDivElement>(onClose)

  const sourceNodes = useMemo(() => {
    const isFirstSection = sections[0]?.id === sourceSectionId
    return allNodes.filter((node) => {
      if (node.section_id === sourceSectionId) return true
      if (!node.section_id && isFirstSection) return true
      return false
    })
  }, [allNodes, sections, sourceSectionId])

  const childrenMap = useMemo(() => {
    const map = new Map<string, MinistryNode[]>()
    for (const node of sourceNodes) {
      if (!node.parent_id) continue
      const list = map.get(node.parent_id) ?? []
      list.push(node)
      map.set(node.parent_id, list)
    }
    for (const list of map.values()) list.sort(bySort)
    return map
  }, [sourceNodes])

  const roots = useMemo(
    () => sourceNodes.filter((node) => node.parent_id === null).sort(bySort),
    [sourceNodes]
  )

  const expandableIds = useMemo(() => expandableNodeIds(sourceNodes), [sourceNodes])

  function collectSubtreeIds(rootId: string): string[] {
    const ids = [rootId]
    for (const child of childrenMap.get(rootId) ?? []) {
      ids.push(...collectSubtreeIds(child.id))
    }
    return ids
  }

  function toggleNode(nodeId: string, includeDescendants: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current)
      const ids = includeDescendants ? collectSubtreeIds(nodeId) : [nodeId]
      const shouldAdd = !next.has(nodeId)
      for (const id of ids) {
        if (shouldAdd) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  function renderCheckTree(nodes: MinistryNode[], depth: number): React.ReactNode {
    return nodes.map((node) => {
      const children = childrenMap.get(node.id) ?? []
      const hasChildren = children.length > 0
      const isExpanded = expandedIds.has(node.id)
      const checked = selectedIds.has(node.id)
      return (
        <div key={node.id} style={{ paddingLeft: `${depth * 20}px`, marginBottom: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <button
              type="button"
              className={`tree-expander ${hasChildren ? '' : 'tree-expander-empty'}`}
              aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${node.name}`}
              aria-expanded={hasChildren ? isExpanded : undefined}
              disabled={!hasChildren}
              onClick={() => hasChildren && setExpandedIds((current) => toggleSet(current, node.id))}
            >
              {hasChildren ? <DirectionalIcon direction={isExpanded ? 'down' : 'next'} /> : <span />}
            </button>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => toggleNode(node.id, true)}
              />
              <span>{node.name}</span>
              <small style={{ opacity: 0.65 }}>{node.tag_id ? 'Role' : structureLevel(node)}</small>
            </label>
          </div>
          {hasChildren && isExpanded && renderCheckTree(children, depth + 1)}
        </div>
      )
    })
  }

  return (
    <div
      className="schedule-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !disabled) onClose()
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="event-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="copy-structure-heading"
        style={{
          maxWidth: '580px',
          width: '100%',
          height: '100vh',
          maxHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div className="event-editor-heading">
          <div>
            <p className="eyebrow">STRUCTURE</p>
            <h2 id="copy-structure-heading">Copy from another section</h2>
          </div>
          <button className="close-editor" type="button" aria-label="Close" onClick={onClose} disabled={disabled}>
            <StandardIcon name="close" />
          </button>
        </div>

        <label htmlFor="copy-source-section">Source section</label>
        <select
          id="copy-source-section"
          value={sourceSectionId}
          disabled={disabled}
          onChange={(event) => {
            setSourceSectionId(event.target.value)
            setSelectedIds(new Set())
            setExpandedIds(new Set())
          }}
        >
          {sourceSections.map((section) => (
            <option key={section.id} value={section.id}>{section.name}</option>
          ))}
        </select>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', margin: '0.75rem 0' }}>
          <button
            type="button"
            className="secondary-button"
            disabled={disabled || sourceNodes.length === 0}
            onClick={() => setSelectedIds(new Set(sourceNodes.map((node) => node.id)))}
          >
            Select all
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={disabled || selectedIds.size === 0}
            onClick={() => setSelectedIds(new Set())}
          >
            Clear
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={disabled || expandableIds.size === 0}
            onClick={() => setExpandedIds(new Set(expandableIds))}
          >
            Expand all
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={disabled || expandedIds.size === 0}
            onClick={() => setExpandedIds(new Set())}
          >
            Collapse all
          </button>
        </div>

        <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '0.5rem 0' }}>
          {roots.length === 0 ? (
            <p className="selected-day-empty">This source section has no items yet.</p>
          ) : (
            renderCheckTree(roots, 0)
          )}
        </div>

        <label className="active-toggle" style={{ margin: '0.75rem 0' }}>
          <input
            type="checkbox"
            checked={copyMembers}
            disabled={disabled}
            onChange={(event) => setCopyMembers(event.target.checked)}
          />
          <span className="toggle-track" />
          <span>Also copy assigned people</span>
        </label>

        <div className="event-editor-actions">
          <button
            type="button"
            className="primary-button"
            disabled={disabled || !sourceSectionId || selectedIds.size === 0}
            onClick={() => void onSubmit(sourceSectionId, [...selectedIds], copyMembers)}
          >
            Copy {selectedIds.size > 0 ? `${selectedIds.size} selected` : 'selected'}
          </button>
          <button type="button" className="cancel-button" onClick={onClose} disabled={disabled}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

function TagsPanel({ tags, nodes, isAdmin, busy, tagName, setTagName, tagDuplicate, onAdd, onRename, onDelete }: {
  tags: ChurchTag[]; nodes: MinistryNode[]; isAdmin: boolean; busy: boolean; tagName: string; setTagName: (name: string) => void; tagDuplicate: boolean
  onAdd: (event: FormEvent<HTMLFormElement>) => void; onRename: (tag: ChurchTag, name: string) => Promise<boolean>; onDelete: (tag: ChurchTag) => Promise<boolean>
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  return (
    <section className="tags-panel">
      <div className="panel-heading"><div><p className="eyebrow">ROLES</p><h2>Tags</h2></div><span className="count-label">{tags.length}</span></div>
      <p className="panel-description">Match people to roles used in scheduling.</p>
      {isAdmin && (
        <form className="tag-add-form" onSubmit={onAdd}>
          <label className="sr-only" htmlFor="new-tag">New tag name</label>
          <input id="new-tag" autoComplete="off" value={tagName} onChange={(event) => setTagName(event.target.value)} onBlur={(event) => setTagName(formatName(event.target.value))} placeholder="Add a tag…" maxLength={60} required disabled={busy} />
          <button type="submit" aria-label="Add tag" disabled={busy || !tagName.trim() || tagDuplicate}>+</button>
          {tagDuplicate && <p className="inline-field-error" role="status">{duplicateNameMessage('tag', tagName)}</p>}
        </form>
      )}
      {tags.length === 0 ? <p className="tags-empty">No tags yet.</p> : (
        <ul className="tag-list">
          {tags.map((tag) => {
            const slots = nodes.filter((node) => node.tag_id === tag.id).length
            const isEditing = editingId === tag.id
            const isConfirming = confirmDeleteId === tag.id
            const duplicate = hasDuplicateName(editName, tags, tag.id)
            return (
              <li key={tag.id} className="tag-row">
                {isEditing && isAdmin ? (
                  <form className="tag-edit-form" onSubmit={(event) => { event.preventDefault(); void onRename(tag, formatName(editName)).then((saved) => { if (saved) setEditingId(null) }) }}>
                    <input autoComplete="off" aria-label={`Rename ${tag.name}`} value={editName} onChange={(event) => setEditName(event.target.value)} onBlur={(event) => setEditName(formatName(event.target.value))} maxLength={60} required autoFocus />
                    <button type="submit" aria-label="Save tag name" disabled={busy || duplicate}><StandardIcon name="check" /></button>
                    <button type="button" aria-label="Cancel rename" onClick={() => setEditingId(null)}><StandardIcon name="close" /></button>
                    {duplicate && <p className="inline-field-error" role="status">{duplicateNameMessage('tag', editName)}</p>}
                  </form>
                ) : (
                  <>
                    <span className="tag-dot" />
                    <span className="tag-name">{tag.name}</span>
                    <span className="tag-usage">{slots}</span>
                    {isAdmin && (
                      <div className="tag-actions">
                        <button type="button" aria-label={`Rename ${tag.name}`} title="Rename tag" onClick={() => { setEditingId(tag.id); setEditName(tag.name); setConfirmDeleteId(null) }} disabled={busy}><StandardIcon name="edit" /></button>
                        <button type="button" aria-label={`Delete ${tag.name}`} title="Delete tag" onClick={() => { setConfirmDeleteId(tag.id); setEditingId(null) }} disabled={busy}><StandardIcon name="close" /></button>
                      </div>
                    )}
                  </>
                )}
                {isConfirming && isAdmin && (
                  <div className="confirm-inline">
                    <p>Delete <strong>{tag.name}</strong>? Roles using it will lose their tag.</p>
                    <div>
                      <button type="button" className="danger-button" onClick={() => void onDelete(tag).then((deleted) => { if (deleted) setConfirmDeleteId(null) })} disabled={busy}>Delete tag</button>
                      <button type="button" className="cancel-button" onClick={() => setConfirmDeleteId(null)} disabled={busy}>Cancel</button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {isAdmin && <p className="tag-footnote">{tags.length === 1 ? '1 tag' : `${tags.length} tags`} in your church</p>}
    </section>
  )
}

function AddRootForm({ disabled, onCancel, onSubmit }: { nodes: MinistryNode[]; disabled: boolean; onCancel: () => void; onSubmit: (name: string, levelLabel: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [levelLabel, setLevelLabel] = useState('')
  const duplicate = false
  return (
    <form className="add-ministry-form" onSubmit={(event) => { event.preventDefault(); const clean = formatName(name); if (clean && !duplicate) void onSubmit(clean, levelLabel) }}>
      <label htmlFor="new-root-name">Name</label>
      <input id="new-root-name" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} onBlur={(event) => setName(formatName(event.target.value))} maxLength={100} placeholder="e.g. Worship Team, Board, Small Groups" required autoFocus />
      <label htmlFor="new-root-level">Level label (optional)</label>
      <input id="new-root-level" autoComplete="off" value={levelLabel} onChange={(event) => setLevelLabel(event.target.value)} maxLength={40} placeholder="e.g. Department, Ministry, Group" />
      <button className="primary-button" type="submit" disabled={disabled || !name.trim() || duplicate}>Add item</button>
      <button className="cancel-button" type="button" onClick={onCancel} disabled={disabled}>Cancel</button>
    </form>
  )
}

function TreeNode({
  node,
  depth,
  siblings,
  siblingIndex,
  nodes,
  allNodes,
  childrenByParent,
  membersByNode,
  people,
  peopleById,
  tags,
  isAdmin,
  busy,
  expanded,
  onToggle,
  onRename,
  onTagChange,
  onCreateChild,
  onAddSlots,
  onDelete,
  onMove,
  onAssignMember,
  onRemoveMember,
}: {
  node: MinistryNode
  depth: number
  siblings: MinistryNode[]
  siblingIndex: number
  nodes: MinistryNode[]
  allNodes: MinistryNode[]
  childrenByParent: Map<string, MinistryNode[]>
  membersByNode: Map<string, StructureMember[]>
  people: Person[]
  peopleById: Map<string, Person>
  tags: ChurchTag[]
  isAdmin: boolean
  busy: boolean
  expanded: Set<string>
  onToggle: (id: string) => void
  onRename: (node: MinistryNode, name: string) => Promise<boolean>
  onTagChange: (node: MinistryNode, tagId: string | null) => Promise<boolean>
  onCreateChild: (node: MinistryNode, name: string, tagId: string | null, levelLabel: string) => Promise<boolean>
  onAddSlots: (node: MinistryNode, baseName: string, count: number, tagId: string) => Promise<boolean>
  onDelete: (node: MinistryNode) => Promise<boolean>
  onMove: (first: MinistryNode, second: MinistryNode) => Promise<boolean>
  onAssignMember: (nodeId: string, personId: string, roleLabel: string) => Promise<boolean>
  onRemoveMember: (nodeId: string, personId: string) => Promise<boolean>
}) {
  const children = childrenByParent.get(node.id) ?? []
  const assignedMembers = membersByNode.get(node.id) ?? []
  const isSlot = node.tag_id !== null
  const fallbackLevel = structureLevel(node)
  const levelLabel = node.level_label?.trim() || fallbackLevel
  const isExpanded = expanded.has(node.id)
  const [editing, setEditing] = useState(false)
  const [editName, setEditName] = useState(node.name)
  const [addingChild, setAddingChild] = useState<'branch' | 'role' | null>(null)
  const [addingSlots, setAddingSlots] = useState(false)
  const [assigningMember, setAssigningMember] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [openMenu, setOpenMenu] = useState<'add' | 'more' | null>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const moreButtonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const subtreeCount = countSubtree(node.id, nodes)
  const renameDuplicate = false

  function closeMenu(returnFocus = false) {
    const trigger = openMenu === 'add' ? addButtonRef.current : moreButtonRef.current
    setOpenMenu(null)
    if (returnFocus) requestAnimationFrame(() => trigger?.focus())
  }

  useEffect(() => {
    if (!openMenu) return
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target) && !addButtonRef.current?.contains(event.target) && !moreButtonRef.current?.contains(event.target)) closeMenu()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); closeMenu(true) }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [openMenu])

  async function saveRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextName = formatName(editName)
    if (!nextName || nextName === node.name) { setEditing(false); return }
    if (renameDuplicate) return
    const saved = await onRename(node, nextName)
    if (saved) setEditing(false)
  }

  function chooseAdd(kind: 'branch' | 'role' | 'several') {
    closeMenu(true)
    if (kind === 'several') { setAddingSlots((open) => !open); setAddingChild(null); setAssigningMember(false); return }
    setAddingChild((open) => open === kind ? null : kind)
    setAddingSlots(false)
    setAssigningMember(false)
  }

  function handleMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    if (items.length === 0) return
    event.preventDefault()
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
      : event.key === 'ArrowDown' ? (currentIndex + 1) % items.length
      : (currentIndex <= 0 ? items.length - 1 : currentIndex - 1)
    items[nextIndex].focus()
  }

  return (
    <div className="tree-branch">
      <div className={`tree-row ${isSlot ? 'tree-slot' : 'tree-group'}`} style={{ '--tree-indent': `${Math.min(depth, 4) * 12}px` } as React.CSSProperties}>
        <div className="tree-main">
          <button type="button" className={`tree-expander ${children.length ? '' : 'tree-expander-empty'}`} aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${node.name}`} aria-expanded={children.length ? isExpanded : undefined} onClick={() => children.length && onToggle(node.id)} disabled={!children.length}>
            {children.length ? <DirectionalIcon direction={isExpanded ? 'down' : 'next'} /> : <span />}
          </button>
          {editing && isAdmin ? (
            <form className="tree-rename-form" onSubmit={(event) => void saveRename(event)}>
              <input autoComplete="off" aria-label={`Rename ${node.name}`} value={editName} onChange={(event) => setEditName(event.target.value)} onBlur={(event) => setEditName(formatName(event.target.value))} maxLength={100} required autoFocus />
              <button type="submit" aria-label="Save node name" title="Save name" disabled={busy || renameDuplicate}><StandardIcon name="check" /></button>
              <button type="button" aria-label="Cancel rename" title="Cancel rename" onClick={() => { setEditing(false); setEditName(node.name) }}><StandardIcon name="close" /></button>
            </form>
          ) : (
            <span className="tree-name" title={node.name}>{node.name}</span>
          )}
          <span className={`structure-level-pill level-${fallbackLevel.toLowerCase()}`}>{levelLabel}</span>
          {isSlot ? (
            <select className="node-tag-select" aria-label={`Change ${node.name} tag`} title={`Tag: ${tags.find((tag) => tag.id === node.tag_id)?.name ?? 'Tag unavailable'}`} value={node.tag_id ?? ''} disabled={!isAdmin || busy} onChange={(event) => void onTagChange(node, event.target.value || null)}>
              <option value="">{node.tag_id ? 'Clear tag' : 'Choose a tag'}</option>
              {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
            </select>
          ) : null}
          {!isSlot && depth > 0 && children.length === 0 && isAdmin && tags.length > 0 && (
            <select className="node-tag-select" aria-label={`Choose a tag to make ${node.name} a role`} title="Choose a tag to make this branch a role" value="" disabled={busy} onChange={(event) => { if (event.target.value) void onTagChange(node, event.target.value) }}>
              <option value="">Choose a tag</option>
              {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
            </select>
          )}
        </div>
        {isAdmin && (
          <div className="node-actions">
            {!isSlot && (
              <div className="node-menu-wrap">
                <button ref={addButtonRef} type="button" className="node-icon-button node-add-button" aria-label={`Add under ${node.name}`} aria-haspopup="menu" aria-expanded={openMenu === 'add'} title="Add child item or role" onClick={() => setOpenMenu((menu) => menu === 'add' ? null : 'add')} disabled={busy}>
                  Add <DirectionalIcon direction="down" size={16} />
                </button>
                {openMenu === 'add' && (
                  <div className="node-action-menu" role="menu" ref={menuRef} onKeyDown={handleMenuKeyDown}>
                    <button type="button" role="menuitem" onClick={() => chooseAdd('branch')}>Add sub-group</button>
                    <button type="button" role="menuitem" onClick={() => chooseAdd('role')}>Add role</button>
                    <button type="button" role="menuitem" onClick={() => chooseAdd('several')}>Add several roles</button>
                  </div>
                )}
              </div>
            )}
            <button type="button" className="node-icon-button" title={siblingIndex === 0 ? 'Move up unavailable: first sibling' : 'Move up'} aria-label={`Move ${node.name} up`} onClick={() => void onMove(siblings[siblingIndex - 1], node)} disabled={busy || siblingIndex === 0}><StandardIcon name="moveUp" /></button>
            <button type="button" className="node-icon-button" title={siblingIndex === siblings.length - 1 ? 'Move down unavailable: last sibling' : 'Move down'} aria-label={`Move ${node.name} down`} onClick={() => void onMove(node, siblings[siblingIndex + 1])} disabled={busy || siblingIndex === siblings.length - 1}><StandardIcon name="moveDown" /></button>
            <div className="node-menu-wrap">
              <button ref={moreButtonRef} type="button" className="node-icon-button" aria-label={`More actions for ${node.name}`} aria-haspopup="menu" aria-expanded={openMenu === 'more'} title="More actions" onClick={() => setOpenMenu((menu) => menu === 'more' ? null : 'more')} disabled={busy}>•••</button>
              {openMenu === 'more' && (
                <div className="node-action-menu node-more-menu" role="menu" ref={menuRef} onKeyDown={handleMenuKeyDown}>
                  <button type="button" role="menuitem" onClick={() => { closeMenu(); setAssigningMember((open) => !open); setAddingChild(null); setAddingSlots(false); setConfirmDelete(false) }}>Assign person</button>
                  <button type="button" role="menuitem" onClick={() => { closeMenu(); setEditName(node.name); setEditing(true) }}>Rename</button>
                  <button type="button" role="menuitem" onClick={() => { closeMenu(); setConfirmDelete((open) => !open); setAddingChild(null); setAddingSlots(false); setAssigningMember(false) }}>Delete</button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {assignedMembers.length > 0 && (
        <div
          className="structure-members-row"
          style={{ '--tree-indent': `${Math.min(depth, 4) * 12}px` } as React.CSSProperties}
        >
          {assignedMembers.map((member) => {
            const person = peopleById.get(member.person_id)
            const displayName = person?.name ?? 'Unknown person'
            return (
              <span key={member.person_id} className="structure-member-chip">
                <span>
                  {displayName}
                  {member.role_label ? ` · ${member.role_label}` : ''}
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    className="structure-member-remove"
                    aria-label={`Remove ${displayName} from ${node.name}`}
                    disabled={busy}
                    onClick={() => void onRemoveMember(node.id, member.person_id)}
                  >
                    <StandardIcon name="close" />
                  </button>
                )}
              </span>
            )
          })}
        </div>
      )}
      {assigningMember && isAdmin && (
        <AssignMemberForm
          node={node}
          people={people}
          assignedIds={new Set(assignedMembers.map((member) => member.person_id))}
          disabled={busy}
          onCancel={() => setAssigningMember(false)}
          onSubmit={onAssignMember}
        />
      )}

      {addingChild && isAdmin && <AddChildForm node={node} nodes={allNodes} childLabel={addingChild} tags={tags} disabled={busy} onCancel={() => setAddingChild(null)} onSubmit={onCreateChild} />}
      {addingSlots && isAdmin && <AddSlotsForm node={node} nodes={allNodes} tags={tags} disabled={busy} onCancel={() => setAddingSlots(false)} onSubmit={onAddSlots} />}
      {confirmDelete && isAdmin && (
        <div className="tree-confirm">
          <span>Delete <strong>{node.name}</strong> and everything under it? <strong>{subtreeCount} {subtreeCount === 1 ? 'node' : 'nodes'}</strong> will be deleted.</span>
          <button type="button" className="danger-button" onClick={() => void onDelete(node).then((deleted) => { if (deleted) setConfirmDelete(false) })} disabled={busy}>Delete {subtreeCount}</button>
          <button type="button" className="cancel-button" onClick={() => setConfirmDelete(false)} disabled={busy}>Cancel</button>
        </div>
      )}
      {children.length > 0 && isExpanded && (
        <div className="tree-children">
          {children.map((child, index) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              siblings={children}
              siblingIndex={index}
              nodes={nodes}
              allNodes={allNodes}
              childrenByParent={childrenByParent}
              membersByNode={membersByNode}
              people={people}
              peopleById={peopleById}
              tags={tags}
              isAdmin={isAdmin}
              busy={busy}
              expanded={expanded}
              onToggle={onToggle}
              onRename={onRename}
              onTagChange={onTagChange}
              onCreateChild={onCreateChild}
              onAddSlots={onAddSlots}
              onDelete={onDelete}
              onMove={onMove}
              onAssignMember={onAssignMember}
              onRemoveMember={onRemoveMember}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function AddChildForm({ node, childLabel, tags, disabled, onCancel, onSubmit }: { node: MinistryNode; nodes: MinistryNode[]; childLabel: string; tags: ChurchTag[]; disabled: boolean; onCancel: () => void; onSubmit: (parent: MinistryNode, name: string, tagId: string | null, levelLabel: string) => Promise<boolean> }) {
  const [name, setName] = useState('')
  const [tagId, setTagId] = useState('')
  const [levelLabel, setLevelLabel] = useState('')
  const duplicate = false
  return (
    <form className="tree-inline-form add-child-form" onSubmit={(event) => { event.preventDefault(); const clean = formatName(name); if (clean && !duplicate) void onSubmit(node, clean, tagId || null, levelLabel).then((created) => { if (created) onCancel() }) }}>
      <label>New {childLabel}</label>
      <input autoComplete="off" aria-label={`${childLabel} name`} value={name} onChange={(event) => setName(event.target.value)} onBlur={(event) => setName(formatName(event.target.value))} placeholder={`${childLabel[0].toUpperCase()}${childLabel.slice(1)} name`} maxLength={100} required autoFocus />
      <label>Level label (optional)</label>
      <input autoComplete="off" aria-label="Level label" value={levelLabel} onChange={(event) => setLevelLabel(event.target.value)} maxLength={40} placeholder="e.g. Branch, Team, Role" />
      {childLabel === 'role' && (
        <>
          <label>Role tag</label>
          <select aria-label="Role tag" value={tagId} onChange={(event) => setTagId(event.target.value)} required>
            <option value="" disabled>Choose a skill tag…</option>
            {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
          </select>
        </>
      )}
      <button className="primary-button" type="submit" disabled={disabled || !name.trim() || duplicate || (childLabel === 'role' && !tagId)}>Add {childLabel}</button>
      <button className="cancel-button" type="button" onClick={onCancel}>Cancel</button>
    </form>
  )
}

function AddSlotsForm({ node, tags, disabled, onCancel, onSubmit }: { node: MinistryNode; nodes: MinistryNode[]; tags: ChurchTag[]; disabled: boolean; onCancel: () => void; onSubmit: (node: MinistryNode, baseName: string, count: number, tagId: string) => Promise<boolean> }) {
  const [baseName, setBaseName] = useState('')
  const [count, setCount] = useState(1)
  const [tagId, setTagId] = useState('')
  return (
    <form className="tree-inline-form add-slots-form" onSubmit={(event) => { event.preventDefault(); if (formatName(baseName) && tagId) void onSubmit(node, formatName(baseName), count, tagId).then((created) => { if (created) onCancel() }) }}>
      <label>Base name</label>
      <input autoComplete="off" aria-label="Role base name" value={baseName} onChange={(event) => setBaseName(event.target.value)} onBlur={(event) => setBaseName(formatName(event.target.value))} placeholder="e.g. Backup" maxLength={80} required />
      <label>Count</label>
      <input aria-label="Number of roles" type="number" min={1} max={50} value={count} onChange={(event) => setCount(Math.max(1, Math.min(50, Number(event.target.value))))} required />
      <label>Tag</label>
      <select aria-label="Role tag" value={tagId} onChange={(event) => setTagId(event.target.value)} required>
        <option value="" disabled>Choose a tag…</option>
        {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
      </select>
      <button className="primary-button" type="submit" disabled={disabled || !baseName.trim() || !tagId}>Add several roles</button>
      <button className="cancel-button" type="button" onClick={onCancel}>Cancel</button>
    </form>
  )
}

function AssignMemberForm({
  node,
  people,
  assignedIds,
  disabled,
  onCancel,
  onSubmit,
}: {
  node: MinistryNode
  people: Person[]
  assignedIds: Set<string>
  disabled: boolean
  onCancel: () => void
  onSubmit: (nodeId: string, personId: string, roleLabel: string) => Promise<boolean>
}) {
  const available = people.filter((person) => person.active && !assignedIds.has(person.id))
  const [personId, setPersonId] = useState('')
  const [roleLabel, setRoleLabel] = useState('')

  return (
    <form
      className="tree-inline-form assign-member-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!personId) return
        void onSubmit(node.id, personId, roleLabel).then((saved) => {
          if (saved) onCancel()
        })
      }}
    >
      <label>Person</label>
      <select
        aria-label={`Assign person to ${node.name}`}
        value={personId}
        onChange={(event) => setPersonId(event.target.value)}
        required
        autoFocus
      >
        <option value="" disabled>
          {available.length === 0 ? 'No available people in directory' : 'Choose a person…'}
        </option>
        {available.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
      </select>
      <label>Role label (optional)</label>
      <input
        autoComplete="off"
        aria-label="Member role label"
        value={roleLabel}
        onChange={(event) => setRoleLabel(event.target.value)}
        maxLength={60}
        placeholder="e.g. Head, Assistant, Coordinator"
      />
      <button className="primary-button" type="submit" disabled={disabled || !personId}>
        Assign
      </button>
      <button className="cancel-button" type="button" onClick={onCancel} disabled={disabled}>
        Cancel
      </button>
    </form>
  )
}

function countSubtree(rootId: string, nodes: MinistryNode[]) {
  const childrenByParent = new Map<string, string[]>()
  for (const node of nodes) {
    if (!node.parent_id) continue
    const children = childrenByParent.get(node.parent_id) ?? []
    children.push(node.id)
    childrenByParent.set(node.parent_id, children)
  }
  const count = (id: string): number => 1 + (childrenByParent.get(id) ?? []).reduce((total, childId) => total + count(childId), 0)
  return count(rootId)
}

function toggleSet(current: Set<string>, id: string) {
  const next = new Set(current)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

function bySort(first: MinistryNode, second: MinistryNode) {
  return first.sort_order - second.sort_order || first.name.localeCompare(second.name)
}
