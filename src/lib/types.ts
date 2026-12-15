import type { User } from '@supabase/supabase-js'

export type MembershipRole = 'admin' | 'leader'

export type Church = {
  id: string
  name: string
}

export type Membership = {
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
