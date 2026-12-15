import type { User } from '@supabase/supabase-js'

export type MembershipRole = 'admin' | 'leader'

export type Church = {
  id: string
  name: string
}

export type Membership = {
  id: string
  user_id: string
  church_id: string
  role: MembershipRole
  email: string
}

export type MembershipWithChurch = Membership & {
  churches: Church | null
}

export type AppMembership = {
  membership: Membership
  church: Church
}

export type ChurchTag = {
  id: string
  church_id: string
  name: string
}

export type MinistryNode = {
  id: string
  church_id: string
  parent_id: string | null
  name: string
  tag_id: string | null
  sort_order: number
}

export type StructureData = {
  tags: ChurchTag[]
  nodes: MinistryNode[]
}

export type NewMinistryNode = {
  church_id: string
  parent_id: string | null
  name: string
  tag_id: string | null
  sort_order: number
}

export type MembershipMinistry = {
  membership_id: string
  node_id: string
  church_id: string
}

export type TeamMember = Membership

export type TeamInvite = {
  id: string
  church_id: string
  email: string
  role: MembershipRole
  ministry_node_ids: string[]
  token: string
  status: 'pending' | 'accepted' | 'revoked'
  created_at: string
}

export type TeamData = {
  members: TeamMember[]
  assignments: MembershipMinistry[]
  invites: TeamInvite[]
  nodes: MinistryNode[]
}

export type Volunteer = {
  id: string
  church_id: string
  name: string
  contact: string | null
  notes: string | null
  active: boolean
}

export type VolunteerTag = {
  volunteer_id: string
  tag_id: string
  church_id: string
}

export type VolunteerWorkspace = {
  volunteers: Volunteer[]
  tags: ChurchTag[]
  volunteerTags: VolunteerTag[]
}

export type VolunteerInput = {
  name: string
  contact: string
  notes: string
  active: boolean
  tagIds: string[]
}

export type VolunteerImportRow = {
  rowNumber: number
  name: string
  contact: string
  notes: string
  tagNames: string[]
}

export type VolunteerImportSummary = {
  created: number
  duplicates: number
  errors: number
  tagsCreated: number
  unknownTagsSkipped: string[]
}

export type AuthContextValue = {
  user: User | null
  membership: Membership | null
  church: Church | null
  role: MembershipRole | null
  authLoading: boolean
  membershipLoading: boolean
  membershipError: string
  refreshMembership: () => Promise<AppMembership | null>
}
