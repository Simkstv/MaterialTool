import { computed, ref, unref, watch, type MaybeRef, type Ref } from 'vue'
import { PLANER_PEOPLE, type PersonOption } from '@/components/aktionen/planerConfig'

export interface UsePlanerPeoplePickerOptions {
  open: Ref<boolean>
  people?: MaybeRef<PersonOption[]>
  isSelected: (person: PersonOption) => boolean
  onToggle: (person: PersonOption) => void
  onBackspaceEmpty?: () => void
  blurOnEmptyEnter?: boolean
}

export function usePlanerPeoplePicker(options: UsePlanerPeoplePickerOptions) {
  const query = ref('')
  const highlightedIndex = ref(-1)

  const filteredPeople = computed(() => {
    const sourcePeople = unref(options.people) ?? PLANER_PEOPLE
    const q = query.value.trim().toLowerCase()
    if (!q) return sourcePeople
    return sourcePeople.filter(p =>
      p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q),
    )
  })

  const completionMatch = computed<PersonOption | null>(() => {
    const typed = query.value
    if (!typed.trim()) return null
    const lower = typed.toLowerCase()
    return filteredPeople.value.find(p => p.name.toLowerCase().startsWith(lower)) ?? null
  })

  const completionSuffix = computed(() => {
    const match = completionMatch.value
    if (!match || highlightedIndex.value >= 0) return ''
    return match.name.slice(query.value.length)
  })

  watch(query, () => {
    highlightedIndex.value = -1
  })

  watch(options.open, (isOpen) => {
    if (!isOpen) {
      highlightedIndex.value = -1
    }
  })

  function addFirstMatch() {
    const target = completionMatch.value ?? filteredPeople.value[0]
    if (!target) return false
    if (!options.isSelected(target)) {
      options.onToggle(target)
    }
    query.value = ''
    highlightedIndex.value = -1
    return true
  }

  function handleKeydown(event: KeyboardEvent) {
    const list = filteredPeople.value

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!options.open.value) {
        options.open.value = true
      }
      if (list.length === 0) return
      highlightedIndex.value = highlightedIndex.value < list.length - 1
        ? highlightedIndex.value + 1
        : 0
      return
    }

    if (event.key === 'ArrowUp') {
      if (!options.open.value || list.length === 0) return
      event.preventDefault()
      highlightedIndex.value = highlightedIndex.value > 0
        ? highlightedIndex.value - 1
        : -1
      return
    }

    if (event.key === 'Escape' && options.open.value) {
      event.preventDefault()
      event.stopPropagation()
      options.open.value = false
      return
    }

    if (event.key === 'Tab' && completionSuffix.value) {
      event.preventDefault()
      addFirstMatch()
      return
    }

    if (event.key === 'Backspace' && query.value === '' && options.onBackspaceEmpty) {
      options.onBackspaceEmpty()
      return
    }

    if (event.key === 'Enter') {
      if (options.open.value && highlightedIndex.value >= 0 && list[highlightedIndex.value]) {
        event.preventDefault()
        options.onToggle(list[highlightedIndex.value]!)
        query.value = ''
        highlightedIndex.value = -1
        return
      }
      if (query.value.trim().length > 0 && addFirstMatch()) {
        event.preventDefault()
        return
      }
      if (options.blurOnEmptyEnter && event.target instanceof HTMLInputElement) {
        event.target.blur()
      }
    }
  }

  function reset() {
    query.value = ''
    highlightedIndex.value = -1
  }

  return {
    query,
    highlightedIndex,
    filteredPeople,
    completionSuffix,
    handleKeydown,
    reset,
  }
}
