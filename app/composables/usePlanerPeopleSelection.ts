import { computed } from 'vue'
import { resolvePersonFromOptions, type PersonOption } from '@/components/aktionen/planerConfig'

export interface SelectedPlanerPerson {
  key: string
  label: string
  id?: string
  person?: PersonOption
}

export interface UsePlanerPeopleSelectionOptions {
  /** Namen und IDs der Verantwortlichen, wie sie am Block stehen */
  labels: () => string[]
  ids: () => string[] | undefined
  people: () => PersonOption[]
  onChange: (labels: string[], ids: string[]) => void
}

/** Verantwortliche eines Blocks. Maßgeblich ist die ID, damit gleichnamige Personen getrennt bleiben. */
export function usePlanerPeopleSelection(options: UsePlanerPeopleSelectionOptions) {
  const selectedPeople = computed<SelectedPlanerPerson[]>(() => {
    const labels = options.labels()
    const ids = options.ids() ?? []
    const people = options.people()
    const used = new Set<string>()

    return labels.map((label, index) => {
      let id: string | undefined
      if (ids.length === labels.length) {
        id = ids[index]
      }
      else {
        // Ältere Einträge haben teils nur Namen: zuerst die gespeicherten IDs zuordnen, dann nach Namen suchen.
        const free = people.filter(person => !used.has(person.id))
        id = (resolvePersonFromOptions(label, free.filter(person => ids.includes(person.id)))
          ?? resolvePersonFromOptions(label, free))?.id
      }
      if (id) used.add(id)
      return {
        key: id ?? `${index}-${label}`,
        label,
        id,
        person: people.find(person => person.id === id) ?? resolvePersonFromOptions(label, people),
      }
    })
  })

  const selectedIds = computed(() => selectedPeople.value.flatMap(entry => entry.id ?? []))

  function commit(entries: Pick<SelectedPlanerPerson, 'label' | 'id'>[]) {
    options.onChange(entries.map(entry => entry.label), entries.flatMap(entry => entry.id ?? []))
  }

  function togglePerson(person: PersonOption) {
    commit(selectedIds.value.includes(person.id)
      ? selectedPeople.value.filter(entry => entry.id !== person.id)
      : [...selectedPeople.value, { label: person.name, id: person.id }])
  }

  function removePerson(key: string) {
    commit(selectedPeople.value.filter(entry => entry.key !== key))
  }

  function removeLastPerson() {
    if (selectedPeople.value.length > 0) commit(selectedPeople.value.slice(0, -1))
  }

  return { selectedPeople, selectedIds, togglePerson, removePerson, removeLastPerson }
}
