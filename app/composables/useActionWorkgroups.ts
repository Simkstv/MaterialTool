import { computed } from 'vue'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { PLANER_PEOPLE, type PersonOption } from '@/components/aktionen/planerConfig'
import type { AkIconKey } from '@/components/aktionen/ActionWorkgroupForm.vue'

export interface ActionWorkgroup {
  id: string
  name: string
  icon: AkIconKey
  memberIds: string[]
  isProtected?: boolean
  kind?: 'lead' | 'custom' | 'other'
}

export interface DeletedWorkgroupSnapshot {
  group: ActionWorkgroup
  index: number
  movedToOtherIds: string[]
}

const DEFAULT_WORKGROUPS: ActionWorkgroup[] = [
  {
    id: 'ak-leitung',
    name: 'AK Leitung',
    icon: 'shield',
    memberIds: ['jacob'],
    kind: 'lead',
  },
  {
    id: 'ak-kueche',
    name: 'AK Küche',
    icon: 'utensils',
    memberIds: ['theresa', 'maya'],
    kind: 'custom',
  },
  {
    id: 'ak-programm',
    name: 'AK Programm',
    icon: 'compass',
    memberIds: ['benjamin', 'maya', 'lea', 'noah', 'simon'],
    kind: 'custom',
  },
  {
    id: 'ak-material',
    name: 'AK Material',
    icon: 'package',
    memberIds: ['simon'],
    kind: 'custom',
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

// TODO(backend): AKs & Zuordnungen pro Aktions-ID über die API laden und speichern
export function useActionWorkgroups() {
  const workgroups = useScopedFeatureState<ActionWorkgroup[]>('action-workgroups',
    () => structuredClone(DEFAULT_WORKGROUPS), { action: true })

  const allPeople = computed<PersonOption[]>(() => PLANER_PEOPLE)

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

  function isPersonInWorkgroup(personId: string, groupId: string): boolean {
    const group = workgroups.value.find(item => item.id === groupId)
    return Boolean(group?.memberIds.includes(personId))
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

  function createWorkgroup(name: string, icon: AkIconKey) {
    workgroups.value.push({
      id: `ak-${Date.now()}`,
      name,
      icon,
      memberIds: [],
      kind: 'custom',
    })
  }

  function updateWorkgroup(groupId: string, name: string, icon: AkIconKey) {
    const target = workgroups.value.find(group => group.id === groupId)
    if (!target) return
    target.name = name
    target.icon = icon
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
    uniqueMemberIds,
    actionPeople,
    getMembers,
    isPersonInWorkgroup,
    togglePersonInWorkgroup,
    removePersonFromWorkgroup,
    removePersonFromAction,
    createWorkgroup,
    updateWorkgroup,
    deleteWorkgroup,
    restoreWorkgroup,
  }
}
