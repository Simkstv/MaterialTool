import { computed } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useDemoActionWorkgroups } from '@/composables/useDemoActionWorkgroups'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import type { PersonOption } from '@/components/aktionen/planerConfig'
import type { AkIconKey } from '@/components/aktionen/ActionWorkgroupForm.vue'
import type { PlannerPersonOptionDto } from '@/lib/actionPlannerModel'
import type { ActionOrganizationMemberApiDto, ActionWorkgroupApiDto, ActionWorkgroupResponsibility } from '@/lib/actionsApiModel'
import { defaultAvatar, getProfileAvatar } from '@/lib/profileImages'

export interface ActionWorkgroup {
  id: string
  name: string
  icon: AkIconKey
  memberIds: string[]
  isProtected?: boolean
  kind?: 'lead' | 'custom' | 'other'
  /** Automatische Aufgaben, die der AK übernimmt */
  responsibility?: ActionWorkgroupResponsibility | null
  revision?: number
}

export interface DeletedWorkgroupSnapshot {
  group: ActionWorkgroup
  index: number
  movedToOtherIds: string[]
}

const FRONTEND_ONLY_WORKGROUP_PEOPLE: PersonOption[] = [
  {
    id: 'benjamin',
    name: 'Benjamin Kaczynski',
    shortName: 'Benjamin',
    role: 'AK Programm',
    initials: 'BK',
    avatar: getProfileAvatar('Woodbadge'),
    avatarClass: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
  },
  {
    id: 'maya',
    name: 'Maya Weber',
    shortName: 'Maya',
    role: 'AK Programm',
    initials: 'MW',
    avatar: getProfileAvatar('Jungpfadfinder'),
    avatarClass: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  },
  {
    id: 'theresa',
    name: 'Theresa Brandt',
    shortName: 'Theresa',
    role: 'AK Küche',
    initials: 'TB',
    avatar: getProfileAvatar('Pfadfinder'),
    avatarClass: 'bg-brand-amber text-brand-amber-foreground',
  },
  {
    id: 'jacob',
    name: 'Jacob Hilke',
    shortName: 'Jacob',
    role: 'Aktionsleitung',
    initials: 'JH',
    avatar: getProfileAvatar('Rover'),
    avatarClass: 'bg-brand-mint text-brand-mint-foreground',
  },
  {
    id: 'simon',
    name: 'Simon Ocker',
    shortName: 'Simon',
    role: 'AK Material',
    initials: 'SO',
    avatar: getProfileAvatar('Leiter'),
    avatarClass: 'bg-brand-indigo text-brand-indigo-foreground',
  },
  {
    id: 'lea',
    name: 'Lea Hoffmann',
    shortName: 'Lea',
    role: 'AK Programm',
    initials: 'LH',
    avatar: getProfileAvatar('Woelflinge'),
    avatarClass: 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
  },
  {
    id: 'noah',
    name: 'Noah Bauer',
    shortName: 'Noah',
    role: 'AK Technik',
    initials: 'NB',
    avatar: getProfileAvatar('Woelflinge'),
    avatarClass: 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
  },
]

const DEFAULT_WORKGROUPS: ActionWorkgroup[] = [
  {
    id: 'ak-leitung',
    name: 'AK Leitung',
    icon: 'shield',
    memberIds: ['jacob'],
    isProtected: true,
    kind: 'lead',
  },
  {
    id: 'ak-kueche',
    name: 'AK Küche',
    icon: 'utensils',
    memberIds: ['theresa', 'maya'],
    kind: 'custom',
    responsibility: 'kitchen',
  },
  {
    id: 'ak-programm',
    name: 'AK Programm',
    icon: 'compass',
    memberIds: ['benjamin', 'maya', 'lea', 'noah', 'simon'],
    kind: 'custom',
    responsibility: 'program',
  },
  {
    id: 'ak-material',
    name: 'AK Material',
    icon: 'package',
    memberIds: ['simon'],
    kind: 'custom',
    responsibility: 'material',
  },
  {
    id: 'ak-sonstige',
    name: 'Nicht zugeteilt',
    icon: 'users',
    memberIds: [],
    isProtected: true,
    kind: 'other',
  },
]

export function memberToPersonOption(member: ActionOrganizationMemberApiDto): PersonOption {
  const first = member.firstName.trim()
  const last = member.lastName.trim()
  const name = member.displayName.trim() || `${first} ${last}`.trim() || member.email
  const shortName = first || name.split(/\s+/)[0] || name
  const initials = ((first.charAt(0) || name.charAt(0)) + (last.charAt(0) || '')).toUpperCase() || '?'
  return {
    id: member.id,
    name,
    shortName,
    role: 'Mitglied',
    email: member.email,
    initials,
    avatar: member.avatarKey ? getProfileAvatar(member.avatarKey) : defaultAvatar,
    avatarClass: 'bg-secondary text-secondary-foreground',
  }
}

function remoteToWorkgroup(group: ActionWorkgroupApiDto): ActionWorkgroup {
  return {
    id: group.id,
    name: group.name,
    icon: group.icon as AkIconKey,
    memberIds: [...group.memberIds],
    isProtected: group.isProtected,
    kind: group.kind,
    responsibility: group.responsibility,
    revision: group.revision,
  }
}

export function useActionWorkgroups() {
  const { frontendOnly } = useCurrentUser()
  const route = useRoute()
  const demoSelections = useDemoActionWorkgroups()

  function createDemoWorkgroups(): ActionWorkgroup[] {
    const groups = structuredClone(DEFAULT_WORKGROUPS)
    const selected = demoSelections.getWorkgroups(String(route.params.id ?? ''))
    if (!selected) return groups
    const custom = selected.map((group, index): ActionWorkgroup => ({
      id: `ak-${index + 1}`,
      name: group.name,
      icon: group.icon as AkIconKey,
      memberIds: [],
      kind: 'custom',
      responsibility: group.responsibility ?? null,
    }))
    return [...groups.filter(group => group.kind === 'lead'), ...custom, ...groups.filter(group => group.kind === 'other')]
  }

  const workgroups = useScopedFeatureState<ActionWorkgroup[]>(
    'action-workgroups',
    () => (frontendOnly ? createDemoWorkgroups() : []),
    { action: true },
  )
  const remotePeople = useScopedFeatureState<PersonOption[]>(
    'action-workgroups-people',
    () => [],
    { action: true },
  )

  // Die Rollen im Stamm liefert nur die Personenliste des Planers, so zeigen beide Auswahlen dasselbe.
  const plannerPeople = useScopedFeatureState<PlannerPersonOptionDto[]>('planer-people', () => [], { action: true })

  const allPeople = computed<PersonOption[]>(() => {
    if (frontendOnly) return FRONTEND_ONLY_WORKGROUP_PEOPLE
    const roles = new Map(plannerPeople.value.map(person => [person.id, person.roleLabel?.trim()]))
    return remotePeople.value.map(person => ({ ...person, role: roles.get(person.id) || person.role }))
  })

  function syncRemoteWorkgroups(
    nextWorkgroups: ActionWorkgroupApiDto[],
    nextMembers: ActionOrganizationMemberApiDto[],
  ) {
    if (frontendOnly) return
    workgroups.value = nextWorkgroups.map(remoteToWorkgroup)
    remotePeople.value = nextMembers.map(memberToPersonOption)
  }

  const peopleById = computed(() => {
    const map = new Map<string, PersonOption>()
    for (const person of allPeople.value) {
      map.set(person.id, person)
    }
    return map
  })

  /** Feste Reihenfolge: AK Leitung zuerst -> eigene AKs in Erstellungsreihenfolge -> Nicht zugeteilt immer zuletzt */
  const orderedWorkgroups = computed(() => {
    const lead = workgroups.value.filter(group => group.kind === 'lead')
    const custom = workgroups.value.filter(group => group.kind !== 'lead' && group.kind !== 'other')
    const other = workgroups.value.filter(group => group.kind === 'other')
    return [...lead, ...custom, ...other]
  })

  /** Jede Zuständigkeit liegt höchstens bei einem AK. */
  const takenResponsibilities = computed(() =>
    workgroups.value.flatMap(group => group.responsibility ? [group.responsibility] : []))

  const uniqueMemberIds = computed(() => {
    const ids = new Set<string>()
    for (const group of workgroups.value) {
      for (const memberId of group.memberIds) {
        ids.add(memberId)
      }
    }
    return ids
  })

  /** Alle Personen, die der Aktion zugeordnet sind — mit live berechneten AK-Rollen (für PlanerBlockDrawer etc.) */
  const actionPeople = computed<PersonOption[]>(() => {
    return allPeople.value
      .filter(person => uniqueMemberIds.value.has(person.id))
      .map((person) => {
        const groupNames = orderedWorkgroups.value
          .filter(group => group.memberIds.includes(person.id))
          .map(group => group.name)
        return {
          ...person,
          role: groupNames.length > 0 ? groupNames.join(', ') : person.role,
        }
      })
  })

  function getMembers(group: ActionWorkgroup): PersonOption[] {
    return group.memberIds
      .map(id => peopleById.value.get(id))
      .filter((person): person is PersonOption => Boolean(person))
  }

  /** Weitere AKs der Person, ohne den angegebenen */
  function getOtherWorkgroupNames(personId: string, groupId: string): string[] {
    return orderedWorkgroups.value
      .filter(group => group.id !== groupId && group.memberIds.includes(personId))
      .map(group => group.name)
  }

  function isPersonInWorkgroup(personId: string, groupId: string): boolean {
    const group = workgroups.value.find(item => item.id === groupId)
    return Boolean(group?.memberIds.includes(personId))
  }

  /** Die AK-Leitung braucht immer mindestens eine aktive Person */
  function isLastLeadMember(personId: string, groupId: string): boolean {
    const group = workgroups.value.find(item => item.id === groupId)
    if (group?.kind !== 'lead' || !group.memberIds.includes(personId)) return false
    return !getMembers(group).some(person => person.id !== personId)
  }

  function togglePersonInWorkgroup(personId: string, groupId: string) {
    const group = workgroups.value.find(item => item.id === groupId)
    if (!group) return
    const index = group.memberIds.indexOf(personId)
    if (index >= 0) {
      group.memberIds.splice(index, 1)
    }
    else {
      group.memberIds.push(personId)
      // Mit einem AK ist die Person nicht mehr „Nicht zugeteilt“.
      const open = workgroups.value.find(item => item.kind === 'other')
      if (open && open.id !== groupId) open.memberIds = open.memberIds.filter(id => id !== personId)
    }
  }

  function removePersonFromWorkgroup(personId: string, groupId: string) {
    const group = workgroups.value.find(item => item.id === groupId)
    if (!group) return
    group.memberIds = group.memberIds.filter(id => id !== personId)
  }

  function removePersonFromAction(personId: string) {
    for (const group of workgroups.value) {
      group.memberIds = group.memberIds.filter(id => id !== personId)
    }
  }

  function createWorkgroup(name: string, icon: AkIconKey, responsibility: ActionWorkgroupResponsibility | null = null): string {
    const id = `ak-${Date.now()}`
    workgroups.value.push({
      id,
      name,
      icon,
      memberIds: [],
      kind: 'custom',
      responsibility,
    })
    return id
  }

  function updateWorkgroup(groupId: string, name: string, icon: AkIconKey, responsibility?: ActionWorkgroupResponsibility | null) {
    const target = workgroups.value.find(group => group.id === groupId)
    if (!target) return
    target.name = name
    target.icon = icon
    if (responsibility !== undefined) target.responsibility = responsibility
  }

  function deleteWorkgroup(groupId: string): DeletedWorkgroupSnapshot | null {
    const index = workgroups.value.findIndex(group => group.id === groupId)
    const target = index >= 0 ? workgroups.value[index] : undefined
    if (!target || target.isProtected) return null

    const snapshot: ActionWorkgroup = {
      ...target,
      memberIds: [...target.memberIds],
    }
    const movedToOtherIds: string[] = []

    const sonstige = workgroups.value.find(group => group.kind === 'other')
    if (sonstige && target.memberIds.length > 0) {
      for (const memberId of target.memberIds) {
        const existsAnywhereElse = workgroups.value.some(
          group => group.id !== groupId && group.id !== sonstige.id && group.memberIds.includes(memberId),
        )
        if (!existsAnywhereElse && !sonstige.memberIds.includes(memberId)) {
          sonstige.memberIds.push(memberId)
          movedToOtherIds.push(memberId)
        }
      }
    }

    workgroups.value = workgroups.value.filter(group => group.id !== groupId)
    return { group: snapshot, index, movedToOtherIds }
  }

  function restoreWorkgroup(snapshot: DeletedWorkgroupSnapshot) {
    if (workgroups.value.some(group => group.id === snapshot.group.id)) return

    if (snapshot.movedToOtherIds.length > 0) {
      const sonstige = workgroups.value.find(group => group.kind === 'other')
      if (sonstige) {
        sonstige.memberIds = sonstige.memberIds.filter(id => !snapshot.movedToOtherIds.includes(id))
      }
    }

    const insertAt = Math.min(Math.max(0, snapshot.index), workgroups.value.length)
    workgroups.value.splice(insertAt, 0, {
      ...snapshot.group,
      memberIds: [...snapshot.group.memberIds],
    })
  }

  return {
    workgroups,
    allPeople,
    peopleById,
    orderedWorkgroups,
    takenResponsibilities,
    uniqueMemberIds,
    actionPeople,
    getMembers,
    getOtherWorkgroupNames,
    isPersonInWorkgroup,
    isLastLeadMember,
    togglePersonInWorkgroup,
    removePersonFromWorkgroup,
    removePersonFromAction,
    createWorkgroup,
    updateWorkgroup,
    deleteWorkgroup,
    restoreWorkgroup,
    syncRemoteWorkgroups,
  }
}
