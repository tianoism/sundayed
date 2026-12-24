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
  section_id?: string
  level_label?: string | null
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
  section_id?: string
  level_label?: string | null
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
  birthday?: string | null
  notes: string | null
  active: boolean
  status_id?: string | null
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
  birthday?: string
  notes: string
  active: boolean
  status_id?: string | null
  tagIds: string[]
}

export type VolunteerImportRow = {
  rowNumber: number
  name: string
  contact: string
  notes: string
  tagNames: string[]
  statusSlug?: string
}

export type VolunteerImportSummary = {
  created: number
  duplicates: number
  errors: number
  tagsCreated: number
  unknownTagsSkipped: string[]
}

export type ScheduleEvent = {
  id: string
  church_id: string
  title: string
  event_type: string
  event_date: string
  start_time: string | null
  allow_overlap: boolean
  notes: string | null
  series_id: string | null
  section_id?: string | null
}

export type EventSlot = {
  id: string
  event_id: string
  label: string
  group_label: string | null
  sort_order: number
  tag_id: string | null
  node_id: string | null
}

export type ScheduleRangeData = {
  events: ScheduleEvent[]
  slots: EventSlot[]
  filledCounts: Record<string, number>
}

export type SlotAssignmentWorkspace = {
  assignments: EventAssignmentRow[]
  volunteers: Volunteer[]
  volunteerTags: VolunteerTag[]
  ministryNodeIds: string[]
  nodes: MinistryNode[]
  tags: ChurchTag[]
}

export type ScheduleEventInput = {
  title: string
  event_type: string
  event_date: string
  start_time: string | null
  allow_overlap: boolean
  notes: string | null
  series_id: string | null
  section_id?: string | null
}

export type DuplicateEventsResult = {
  created: number
  skipped_existing: number
  assignments_copied: number
  assignments_skipped: number
  new_event_ids: string[]
}

export type BackupData = {
  schema_version?: number
  volunteers: (Volunteer & { tags: string[] })[]
  tags: ChurchTag[]
  nodes: MinistryNode[]
  events: ScheduleEvent[]
  slots: EventSlot[]
  assignments: ScheduleImageAssignment[]
  volunteerNames: VolunteerName[]
  members: Pick<TeamMember, 'id' | 'email' | 'role'>[]
  membershipMinistries: MembershipMinistry[]
  structureSections?: StructureSection[]
  structureMembers?: StructureMember[]
  peopleStatuses?: PeopleStatus[]
  households?: Household[]
  people?: Person[]
}

export type ScheduleImageEvent = Pick<ScheduleEvent, 'id' | 'title' | 'event_type' | 'event_date' | 'start_time'>

export type ScheduleImageAssignment = {
  event_id: string
  slot_id: string
  volunteer_id: string | null
  custom_name?: string | null
  note?: string | null
}

export type EventAssignmentRow = ScheduleImageAssignment & {
  id: string
}

export type VolunteerName = {
  id: string
  name: string
}

export type ScheduleImageData = {
  events: ScheduleImageEvent[]
  slots: EventSlot[]
  assignments: ScheduleImageAssignment[]
  volunteers: VolunteerName[]
  ministryNodes: Pick<MinistryNode, 'id' | 'parent_id' | 'name' | 'tag_id' | 'sort_order'>[]
}

export type AuthContextValue = {
  user: User | null
  membership: Membership | null
  church: Church | null
  role: MembershipRole | null
  authLoading: boolean
  membershipLoading: boolean
  membershipError: string
  passwordRecovery: boolean
  clearPasswordRecovery: () => void
  refreshMembership: () => Promise<AppMembership | null>
}

export type Household = {
  id: string
  church_id: string
  name: string
  address: string | null
  created_at: string
}

export type PeopleStatus = {
  id: string
  church_id: string
  name: string
  slug: string
  sort_order: number
  is_system: boolean
}

export type Person = Volunteer & {
  status_id: string | null
  household_id: string | null
  household_role: string | null
  created_at?: string
}

export type PersonPastoralNote = {
  id: string
  church_id: string
  person_id: string
  author_id: string | null
  body: string
  created_at: string
}

export type CustomFieldType = 'text' | 'date' | 'select' | 'boolean' | 'number'

export type PeopleCustomField = {
  id: string
  church_id: string
  label: string
  field_key: string
  field_type: CustomFieldType
  options: string[]
  is_sensitive: boolean
  sort_order: number
}

export type PeopleCustomFieldValue = {
  church_id: string
  person_id: string
  field_id: string
  value: unknown
}

export type StructureSection = {
  id: string
  church_id: string
  name: string
  sort_order: number
  use_for_scheduling: boolean
  created_at: string
}

export type StructureMember = {
  church_id: string
  node_id: string
  person_id: string
  role_label: string | null
  joined_at: string
}

export type PersonImportRow = {
  rowNumber: number
  name: string
  contact: string
  notes: string
  tagNames: string[]
  statusSlug?: string
}
