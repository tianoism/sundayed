import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  createTeamInvite,
  loadTeamData,
  removeTeamMember,
  revokeTeamInvite,
  saveMemberMinistries,
  updateTeamMemberRole,
} from '../lib/api'
import { errorMessage, useAuth } from '../lib/AuthContext'
import type { MembershipRole, MinistryNode, TeamData, TeamInvite, TeamMember } from '../lib/types'
import { inviteUrl } from '../lib/urls'
import { DirectionalIcon, StandardIcon } from './ui'

const emptyTeam: TeamData = { members: [], assignments: [], invites: [], nodes: [] }

export default function TeamPage() {
  const { church, role, user } = useAuth()
  const isAdmin = role === 'admin'
  const [data, setData] = useState<TeamData>(emptyTeam)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<MembershipRole>('leader')
  const [selectedInviteNodes, setSelectedInviteNodes] = useState<Set<string>>(new Set())
  const [inviteError, setInviteError] = useState('')
  const [createdInvite, setCreatedInvite] = useState<TeamInvite | null>(null)
  const [copied, setCopied] = useState('')
  const [showPastInvites, setShowPastInvites] = useState(false)
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null)
  const [roleChangeMemberId, setRoleChangeMemberId] = useState<string | null>(null)
  const [roleChangeNodes, setRoleChangeNodes] = useState<Set<string>>(new Set())
  const [selectedMemberNodes, setSelectedMemberNodes] = useState<Set<string>>(new Set())
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!church) return
    setLoading(true)
    setError('')
    try {
      setData(await loadTeamData(church.id, isAdmin))
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [church, isAdmin])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const nodeById = useMemo(() => new Map(data.nodes.map((node) => [node.id, node])), [data.nodes])
  const assignmentsByMember = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const assignment of data.assignments) {
      const values = map.get(assignment.membership_id) ?? []
      values.push(assignment.node_id)
      map.set(assignment.membership_id, values)
    }
    return map
  }, [data.assignments])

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

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setInviteError('')
    if (inviteRole === 'leader' && !selectedInviteNodes.size) {
      setInviteError('Select at least one ministry or branch for this head.')
      return
    }
    if (!church) return
    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail) {
      setInviteError('Enter an email address for the invite.')
      return
    }
    const succeeded = await withAction(async () => {
      const scopedNodes = inviteRole === 'admin' ? [] : [...selectedInviteNodes]
      const invite = await createTeamInvite(church.id, normalizedEmail, scopedNodes, inviteRole)
      setCreatedInvite(invite)
      setEmail('')
      setInviteRole('leader')
      setSelectedInviteNodes(new Set())
    })
    if (!succeeded) return
  }

  async function handleSaveMemberMinistries(member: TeamMember) {
    if (!church) return false
    const succeeded = await withAction(() =>
      saveMemberMinistries(church.id, member, [...selectedMemberNodes])
    )
    if (succeeded) setEditingMemberId(null)
    return succeeded
  }

  async function handleRemoveMember(member: TeamMember) {
    if (!church || !user) return false
    const succeeded = await withAction(() => removeTeamMember(church.id, member, user.id))
    if (succeeded) setConfirmRemoveId(null)
    return succeeded
  }

  async function handleChangeRole(member: TeamMember, nextRole: TeamMember['role']) {
    if (!church || !user) return false
    const scopeIds = nextRole === 'leader' ? [...roleChangeNodes] : []
    const succeeded = await withAction(() =>
      updateTeamMemberRole(church.id, member, nextRole, user.id, scopeIds)
    )
    if (succeeded) {
      setRoleChangeMemberId(null)
      setRoleChangeNodes(new Set())
    }
    return succeeded
  }

  async function handleRevokeInvite(invite: TeamInvite) {
    if (!church) return
    await withAction(() => revokeTeamInvite(church.id, invite))
  }

  function startEditingMember(member: TeamMember) {
    setEditingMemberId(member.id)
    setSelectedMemberNodes(new Set(assignmentsByMember.get(member.id) ?? []))
    setConfirmRemoveId(null)
  }

  async function copyInviteLink(invite: TeamInvite) {
    try {
      await navigator.clipboard.writeText(inviteLink(invite.token))
      setCopied(invite.id)
      window.setTimeout(() => setCopied((current) => (current === invite.id ? '' : current)), 1800)
    } catch {
      setError('Could not copy the invite link. Select the link and copy it manually.')
    }
  }

  const pendingInvites = data.invites.filter((invite) => invite.status === 'pending')
  const pastInvites = data.invites.filter((invite) => invite.status !== 'pending')

  if (loading && data.members.length === 0) {
    return (
      <section className="team-loading">
        <span className="loading-mark">
          <StandardIcon name="sparkles" />
        </span>
        <p>Loading your team…</p>
      </section>
    )
  }

  return (
    <section className="team-page">
      <div className="team-heading">
        <div>
          <p className="eyebrow">
            <span className="eyebrow-dot" /> YOUR COMMUNITY
          </p>
          <h1>Team</h1>
          <p>People serving together at your church.</p>
        </div>
        <button
          className="secondary-button refresh-team"
          type="button"
          onClick={() => void refresh()}
          disabled={loading || busy}
        >
          <StandardIcon name="refresh" /> {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {!isAdmin && (
        <div className="readonly-note">
          <StandardIcon name="eye" /> You can view your church team. Only admins can invite or manage members.
        </div>
      )}
      {error && (
        <div className="message error team-error" role="alert">
          {error}
        </div>
      )}

      <section className="team-card members-card">
        <div className="team-card-heading">
          <div>
            <p className="eyebrow">YOUR CHURCH</p>
            <h2>Members</h2>
          </div>
          <span className="count-label">{data.members.length}</span>
        </div>
        {data.members.length === 0 ? (
          <p className="team-empty">No members are listed yet.</p>
        ) : (
          <div className="member-list">
            {data.members.map((member) => {
              const isSelf = member.user_id === user?.id
              const assigned = (assignmentsByMember.get(member.id) ?? [])
                .map((id) => nodeById.get(id))
                .filter((node): node is MinistryNode => Boolean(node))
              return (
                <article key={member.id} className="member-row">
                  <div className="member-identity">
                    <div className="member-avatar" aria-hidden="true">
                      {member.email.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="member-main">
                      <div className="member-email">
                        {member.email}
                        {isSelf && <span className="you-label">YOU</span>}
                      </div>
                      <div className={`member-role role-badge role-${member.role}`}>
                        {member.role === 'admin' ? 'Admin' : 'Head'}
                      </div>
                    </div>
                  </div>
                  <div className="member-ministries">
                    {member.role === 'leader' ? (
                      <>
                        <span className="member-section-label">SCOPE</span>
                        {assigned.length ? (
                          <ul>
                            {assigned.map((node) => (
                              <li key={node.id}>{scopeLabel(node, nodeById)}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="no-ministries">No scope assigned</span>
                        )}
                      </>
                    ) : (
                      <span className="member-scope-empty">Full church access</span>
                    )}
                  </div>
                  <div className="member-actions">
                    {isAdmin && !isSelf ? (
                      <>
                        {member.role === 'leader' && (
                          <button
                            className="small-action"
                            type="button"
                            onClick={() => {
                              if (editingMemberId === member.id) {
                                setEditingMemberId(null)
                              } else {
                                startEditingMember(member)
                                setRoleChangeMemberId(null)
                              }
                            }}
                            disabled={busy}
                          >
                            {editingMemberId === member.id ? 'Close' : 'Edit scope'}
                          </button>
                        )}
                        <button
                          className="small-action"
                          type="button"
                          onClick={() => {
                            if (roleChangeMemberId === member.id) {
                              setRoleChangeMemberId(null)
                            } else {
                              setRoleChangeMemberId(member.id)
                              setRoleChangeNodes(new Set(assignmentsByMember.get(member.id) ?? []))
                              setEditingMemberId(null)
                              setConfirmRemoveId(null)
                            }
                          }}
                          disabled={busy}
                        >
                          {member.role === 'admin' ? 'Make head' : 'Make admin'}
                        </button>
                        <button
                          className="small-action remove-action"
                          type="button"
                          onClick={() => {
                            setConfirmRemoveId(confirmRemoveId === member.id ? null : member.id)
                            setEditingMemberId(null)
                            setRoleChangeMemberId(null)
                          }}
                          disabled={busy}
                        >
                          Remove
                        </button>
                      </>
                    ) : (
                      <span aria-hidden="true" />
                    )}
                  </div>

                  {editingMemberId === member.id && isAdmin && !isSelf && (
                    <div className="member-edit-panel">
                      <div>
                        <h3>Edit scope for {member.email}</h3>
                        <p>Select the ministries or branches this head can manage.</p>
                      </div>
                      <TreeChecklist
                        nodes={data.nodes}
                        selected={selectedMemberNodes}
                        setSelected={setSelectedMemberNodes}
                        disabled={busy}
                      />
                      {selectedMemberNodes.size === 0 && (
                        <p className="scope-required-note">Select at least one ministry or branch.</p>
                      )}
                      <div className="edit-panel-actions">
                        <button
                          className="primary-button"
                          type="button"
                          onClick={() => void handleSaveMemberMinistries(member)}
                          disabled={busy || selectedMemberNodes.size === 0}
                        >
                          {busy ? 'Saving…' : 'Save scope'}
                        </button>
                        <button
                          className="cancel-button"
                          type="button"
                          onClick={() => setEditingMemberId(null)}
                          disabled={busy}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmRemoveId === member.id && isAdmin && !isSelf && (
                    <div className="member-confirm">
                      <p>
                        Remove <strong>{member.email}</strong> from the team? They will lose access to this church immediately.
                      </p>
                      <button
                        className="danger-button"
                        type="button"
                        onClick={() => void handleRemoveMember(member)}
                        disabled={busy}
                      >
                        {busy ? 'Removing…' : 'Remove member'}
                      </button>
                      <button
                        className="cancel-button"
                        type="button"
                        onClick={() => setConfirmRemoveId(null)}
                        disabled={busy}
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {roleChangeMemberId === member.id && isAdmin && !isSelf && (
                    member.role === 'admin' ? (
                      <div className="member-edit-panel">
                        <div>
                          <h3>Change {member.email} to Head</h3>
                          <p>Select at least one ministry or branch this head will manage.</p>
                        </div>
                        <TreeChecklist
                          nodes={data.nodes}
                          selected={roleChangeNodes}
                          setSelected={setRoleChangeNodes}
                          disabled={busy}
                        />
                        {roleChangeNodes.size === 0 && (
                          <p className="scope-required-note">Select at least one ministry or branch.</p>
                        )}
                        <div className="edit-panel-actions">
                          <button
                            className="primary-button"
                            type="button"
                            onClick={() => void handleChangeRole(member, 'leader')}
                            disabled={busy || roleChangeNodes.size === 0}
                          >
                            {busy ? 'Saving…' : 'Set as Head'}
                          </button>
                          <button
                            className="cancel-button"
                            type="button"
                            onClick={() => setRoleChangeMemberId(null)}
                            disabled={busy}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="member-confirm">
                        <p>
                          Promote <strong>{member.email}</strong> to <strong>Admin</strong>? They will have full church access and their specific scope assignments will be cleared.
                        </p>
                        <button
                          className="primary-button"
                          type="button"
                          onClick={() => void handleChangeRole(member, 'admin')}
                          disabled={busy}
                        >
                          {busy ? 'Saving…' : 'Promote to Admin'}
                        </button>
                        <button
                          className="cancel-button"
                          type="button"
                          onClick={() => setRoleChangeMemberId(null)}
                          disabled={busy}
                        >
                          Cancel
                        </button>
                      </div>
                    )
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      {isAdmin && (
        <div className="team-admin-grid">
          <section className="team-card invite-card">
            <div className="team-card-heading">
              <div>
                <p className="eyebrow">GROW YOUR TEAM</p>
                <h2>{inviteRole === 'admin' ? 'Invite a co-admin' : 'Invite a head'}</h2>
              </div>
              <span className="leader-role-fixed">{inviteRole === 'admin' ? 'ADMIN' : 'HEAD'}</span>
            </div>
            {inviteRole === 'leader' && data.nodes.length === 0 && (
              <p className="no-structure-note">
                Create ministries and branches before inviting a head.{' '}
                <Link to="/structure">
                  Go to Structure <DirectionalIcon />
                </Link>
              </p>
            )}
            <form className="team-invite-form" onSubmit={handleInvite}>
              <fieldset disabled={busy || (inviteRole === 'leader' && data.nodes.length === 0)}>
                <label htmlFor="invite-role">Role</label>
                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(event) => {
                    const nextRole = event.target.value as MembershipRole
                    setInviteRole(nextRole)
                    setInviteError('')
                  }}
                >
                  <option value="leader">Head (scoped to selected ministries)</option>
                  <option value="admin">Admin (full church access)</option>
                </select>
                <label htmlFor="invite-email">Email address</label>
                <input
                  id="invite-email"
                  type="email"
                  autoComplete="off"
                  placeholder={inviteRole === 'admin' ? 'admin@example.com' : 'head@example.com'}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
                {inviteRole === 'leader' ? (
                  <>
                    <div className="checklist-heading">
                      <span>Scope</span>
                      <span>Select at least one</span>
                    </div>
                    <TreeChecklist
                      nodes={data.nodes}
                      selected={selectedInviteNodes}
                      setSelected={setSelectedInviteNodes}
                      disabled={busy}
                    />
                    {selectedInviteNodes.size === 0 && (
                      <p className="scope-required-note">Select at least one ministry or branch.</p>
                    )}
                  </>
                ) : (
                  <p className="scope-required-note">
                    Co-admins have the same full access and authority as you across the entire church.
                  </p>
                )}
                {inviteError && (
                  <p className="message error invite-error" role="alert">
                    {inviteError}
                  </p>
                )}
                <button className="primary-button invite-submit" type="submit">
                  {busy ? 'Creating invite…' : 'Create invite'}
                  <DirectionalIcon />
                </button>
              </fieldset>
            </form>
            <p className="no-email-note">
              No email is sent by Sundayed. You’ll share the invite link yourself.
            </p>
            {createdInvite && (
              <div className="created-invite" role="status">
                <p className="created-title">
                  {createdInvite.role === 'admin' ? 'Admin invite' : 'Invite'} created for{' '}
                  <strong>{createdInvite.email}</strong>
                </p>
                <a className="invite-url" href={inviteLink(createdInvite.token)}>
                  {inviteLink(createdInvite.token)}
                </a>
                <button
                  className="secondary-button copy-created"
                  type="button"
                  onClick={() => void copyInviteLink(createdInvite)}
                >
                  {copied === createdInvite.id ? 'Copied!' : 'Copy invite link'}
                </button>
                <p>
                  Send this link to the person. They must sign up or log in using exactly this email
                  address: <strong>{createdInvite.email}</strong>.
                </p>
              </div>
            )}
          </section>

          <section className="team-card invites-card">
            <div className="team-card-heading">
              <div>
                <p className="eyebrow">INVITE LINKS</p>
                <h2>Pending invites</h2>
              </div>
              <span className="count-label">{pendingInvites.length}</span>
            </div>
            {pendingInvites.length === 0 ? (
              <p className="team-empty">No pending invites.</p>
            ) : (
              <div className="invite-list">
                {pendingInvites.map((invite) => (
                  <InviteRow
                    key={invite.id}
                    invite={invite}
                    nodeById={nodeById}
                    copied={copied === invite.id}
                    busy={busy}
                    onCopy={() => void copyInviteLink(invite)}
                    onRevoke={() => void handleRevokeInvite(invite)}
                  />
                ))}
              </div>
            )}
            <button
              className="past-toggle"
              type="button"
              onClick={() => setShowPastInvites((show) => !show)}
              aria-expanded={showPastInvites}
            >
              {showPastInvites ? '▾ Hide past invites' : `▸ Show past invites (${pastInvites.length})`}
            </button>
            {showPastInvites && (
              <div className="past-invite-list">
                {pastInvites.length === 0 ? (
                  <p className="team-empty">No past invites.</p>
                ) : (
                  pastInvites.map((invite) => (
                    <div className="past-invite-row" key={invite.id}>
                      <div>
                        <strong>{invite.email}</strong>
                        <span>{inviteMinistryNames(invite, nodeById)}</span>
                      </div>
                      <span className={`invite-status status-${invite.status}`}>{invite.status}</span>
                      <time>{formatDate(invite.created_at)}</time>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  )
}

function TreeChecklist({
  nodes,
  selected,
  setSelected,
  disabled,
}: {
  nodes: MinistryNode[]
  selected: Set<string>
  setSelected: (selected: Set<string>) => void
  disabled: boolean
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const branchNodes = nodes.filter((node) => node.tag_id === null)
  const children = useMemo(() => {
    const map = new Map<string | null, MinistryNode[]>()
    for (const node of branchNodes) {
      const list = map.get(node.parent_id) ?? []
      list.push(node)
      map.set(node.parent_id, list)
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    }
    return map
  }, [nodes])
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])

  function coveringScope(node: MinistryNode) {
    let parent = node.parent_id ? byId.get(node.parent_id) : undefined
    while (parent) {
      if (selected.has(parent.id)) return parent
      parent = parent.parent_id ? byId.get(parent.parent_id) : undefined
    }
    return undefined
  }

  function toggle(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else {
      for (const selectedId of [...next]) {
        let current = byId.get(selectedId)
        while (current?.parent_id) {
          if (current.parent_id === id) {
            next.delete(selectedId)
            break
          }
          current = byId.get(current.parent_id)
        }
      }
      next.add(id)
    }
    setSelected(next)
  }

  function renderNode(node: MinistryNode, depth: number): React.ReactNode {
    const descendants = children.get(node.id) ?? []
    const isExpanded = expanded.has(node.id)
    const covering = coveringScope(node)
    const checked = selected.has(node.id) || Boolean(covering)
    const directRoles =
      node.parent_id === null
        ? nodes.filter((item) => item.parent_id === node.id && item.tag_id !== null).length
        : 0
    const level = node.parent_id === null ? 'Ministry' : 'Branch'
    const directRolesNote =
      directRoles > 0
        ? `${directRoles} ${directRoles === 1 ? 'role is' : 'roles are'} directly under this ministry; only a head of the whole ministry can assign them.`
        : ''

    return (
      <div className="scope-tree-item" key={node.id}>
        <div
          className="scope-tree-row"
          style={{ '--scope-depth': Math.min(depth, 6) } as React.CSSProperties}
        >
          <button
            className="scope-expand"
            type="button"
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${node.name}`}
            aria-expanded={descendants.length ? isExpanded : undefined}
            onClick={() =>
              setExpanded((current) => {
                const next = new Set(current)
                if (next.has(node.id)) next.delete(node.id)
                else next.add(node.id)
                return next
              })
            }
            disabled={disabled || !descendants.length}
          >
            {descendants.length ? (
              <DirectionalIcon direction={isExpanded ? 'down' : 'next'} />
            ) : (
              <span />
            )}
          </button>
          <label className={`scope-checklist-node ${covering ? 'scope-covered' : ''}`}>
            <input
              type="checkbox"
              checked={checked}
              disabled={disabled || Boolean(covering)}
              onChange={() => toggle(node.id)}
            />
            <span className="checkmark" aria-hidden="true" />
            <span className="scope-node-name">{node.name}</span>
            <small className={`scope-level scope-${level.toLowerCase()}`}>{level}</small>
          </label>
          {directRoles > 0 && (
            <button
              className="scope-info-trigger"
              type="button"
              aria-label={directRolesNote}
            >
              <span className="scope-info-icon" aria-hidden="true">i</span>
              <span className="scope-info-tooltip" role="tooltip">
                {directRolesNote}
              </span>
            </button>
          )}
        </div>
        {covering && (
          <div className="scope-covered-note">Covered by {covering.name}</div>
        )}
        {isExpanded && descendants.length > 0 && (
          <div className="scope-tree-children">
            {descendants.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="ministry-checklist" role="group" aria-label="Choose ministries or branches">
      <div className="scope-selected-count" aria-live="polite">
        {selected.size} selected
      </div>
      {(children.get(null) ?? []).map((node) => renderNode(node, 0))}
    </div>
  )
}

function InviteRow({
  invite,
  nodeById,
  copied,
  busy,
  onCopy,
  onRevoke,
}: {
  invite: TeamInvite
  nodeById: Map<string, MinistryNode>
  copied: boolean
  busy: boolean
  onCopy: () => void
  onRevoke: () => void
}) {
  return (
    <article className="invite-row">
      <div className="invite-row-main">
        <div className="invite-row-email">
          {invite.email}
          <span className="invite-status status-pending">Pending</span>
        </div>
        <div className="invite-row-ministries">
          {inviteMinistryNames(invite, nodeById)}
        </div>
        <time>{formatDate(invite.created_at)}</time>
      </div>
      <div className="invite-row-actions">
        <button className="small-action" type="button" onClick={onCopy}>
          {copied ? 'Copied!' : 'Copy link'}
        </button>
        <button
          className="small-action remove-action"
          type="button"
          onClick={onRevoke}
          disabled={busy}
        >
          Revoke
        </button>
      </div>
    </article>
  )
}

function inviteLink(token: string) {
  return inviteUrl(token)
}

function nodePath(node: MinistryNode, nodeById: Map<string, MinistryNode>): string[] {
  const path: string[] = [node.name]
  let parentId = node.parent_id
  while (parentId) {
    const parent = nodeById.get(parentId)
    if (!parent) break
    path.unshift(parent.name)
    parentId = parent.parent_id
  }
  return path
}

function scopeLabel(node: MinistryNode, nodeById: Map<string, MinistryNode>) {
  const path = nodePath(node, nodeById).join(' > ')
  return node.parent_id === null ? `${path} (all)` : path
}

function inviteMinistryNames(invite: TeamInvite, nodeById: Map<string, MinistryNode>) {
  if (invite.role === 'admin') return 'Admin (all)'
  const names = invite.ministry_node_ids
    .map((id) => nodeById.get(id))
    .filter((node): node is MinistryNode => Boolean(node))
    .map((node) => scopeLabel(node, nodeById))
  return names.length ? names.join(' · ') : 'No ministry found'
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(date)
}
