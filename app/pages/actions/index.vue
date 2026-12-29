<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  CalendarDays,
  CircleDot,
  Copy,
  Layers,
  LayoutGrid,
  Plus,
} from '@lucide/vue'

import ActionAgendaView from '@/components/aktionen/ActionAgendaView.vue'
import ActionYearCalendar from '@/components/aktionen/ActionYearCalendar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterMenu, { type FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { useUrlFilterSync } from '@/composables/useUrlFilterSync'
import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'
import {
  ACTION_SCOPES,
  getActionYear,
  isActionInPlanning,
  MOCK_ACTIONS,
  type ActionScope,
} from '@/lib/actionsData'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'

type ViewMode = 'cards' | 'agenda'

const VIEW_MODE_STORAGE_KEY = 'actions-view-mode'

function readStoredViewMode(): ViewMode | null {
  if (!import.meta.client) return null
  try {
    const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY)
    return saved === 'cards' || saved === 'agenda' ? saved : null
  }
  catch {
    return null
  }
}

const nuxtApp = useNuxtApp()
const availableYears = [2026, 2027, 2028]
const defaultYear = computed(() => {
  const planningAction = MOCK_ACTIONS.find(action => isActionInPlanning(action))
  if (planningAction) {
    const year = getActionYear(planningAction)
    if (availableYears.includes(year)) return year
  }
  const currentYear = new Date().getFullYear()
  return availableYears.includes(currentYear) ? currentYear : availableYears[0]!
})
const selectedYear = ref(defaultYear.value)
// Hydration-safe: initial SSR load stays 'cards' and syncs in onMounted;
// client-side SPA returns read localStorage synchronously so View Transitions
// immediately capture the active view ('cards' or 'agenda').
const viewMode = ref<ViewMode>(
  import.meta.client && !nuxtApp.isHydrating
    ? (readStoredViewMode() ?? 'cards')
    : 'cards',
)

const savedScrollPositions = useState<Record<ViewMode, number | null>>(
  'actions-scroll-positions',
  () => ({ cards: null, agenda: null }),
)
const scrollAreaRef = ref<HTMLElement | null>(null)
const restoredCardsScroll = ref(
  viewMode.value === 'cards' && savedScrollPositions.value.cards !== null,
)
const restoredAgendaScroll = ref(
  viewMode.value === 'agenda' && savedScrollPositions.value.agenda !== null,
)

function getActiveScrollContainer(): HTMLElement | null {
  const el = scrollAreaRef.value
  if (!el) return null
  if (el.scrollHeight > el.clientHeight + 1) {
    const oy = getComputedStyle(el).overflowY
    if (oy === 'auto' || oy === 'scroll') return el
  }
  let parent = el.parentElement
  while (parent) {
    const oy = getComputedStyle(parent).overflowY
    if (oy === 'auto' || oy === 'scroll') return parent
    parent = parent.parentElement
  }
  return el
}

function saveCurrentScrollPosition(mode: ViewMode = viewMode.value) {
  if (!import.meta.client) return
  const scroller = getActiveScrollContainer()
  if (scroller) {
    savedScrollPositions.value[mode] = scroller.scrollTop
  }
}

function restoreScrollPosition(mode: ViewMode = viewMode.value) {
  if (!import.meta.client) return
  const saved = savedScrollPositions.value[mode]
  if (saved === null) return
  const scroller = getActiveScrollContainer()
  if (scroller) {
    scroller.scrollTop = saved
  }
}

watch(viewMode, (mode, prevMode) => {
  if (!import.meta.client) return
  if (prevMode) {
    saveCurrentScrollPosition(prevMode)
  }
  try {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
  }
  catch {
    // ignore storage errors
  }
  if (mode === 'agenda') {
    const saved = savedScrollPositions.value.agenda
    if (saved !== null) {
      restoredAgendaScroll.value = true
      nextTick(() => {
        restoreScrollPosition('agenda')
      })
    }
    else {
      restoredAgendaScroll.value = false
      nextTick(() => {
        requestAnimationFrame(() => {
          agendaRef.value?.scrollToYear(selectedYear.value, 'instant')
        })
      })
    }
  }
})

onBeforeRouteLeave(() => {
  saveCurrentScrollPosition()
})

onMounted(() => {
  if (nuxtApp.isHydrating) {
    const stored = readStoredViewMode()
    if (stored && stored !== viewMode.value) {
      viewMode.value = stored
    }
  }
  if (savedScrollPositions.value[viewMode.value] !== null) {
    if (viewMode.value === 'cards') {
      restoredCardsScroll.value = true
    }
    else if (viewMode.value === 'agenda') {
      restoredAgendaScroll.value = true
    }
    // Synchron in onMounted (vor dem View-Transition-Snapshot) wiederherstellen
    restoreScrollPosition()
    nextTick(() => {
      restoreScrollPosition()
    })
  }
})
const viewTabs = [
  { label: 'Cards', value: 'cards', icon: LayoutGrid },
  { label: 'Terminübersicht', value: 'agenda', icon: CalendarDays },
]
const searchQuery = ref('')
const selectedScopes = ref<ActionScope[]>([])
const onlyInPlanning = ref(false)
const planningFilterValues = computed<string[]>({
  get: () => (onlyInPlanning.value ? ['planning'] : []),
  set: (values) => {
    onlyInPlanning.value = values.includes('planning')
  },
})

useUrlFilterSync(
  {
    scope: selectedScopes,
    status: planningFilterValues,
  },
  {
    scope: ACTION_SCOPES,
    status: ['planning'],
  },
)

const actionFilterGroups = computed<FilterMenuGroup[]>(() => [
  {
    key: 'status',
    label: 'Status',
    icon: CircleDot,
    values: planningFilterValues.value,
    options: [
      { value: 'planning', label: 'Nur „In Planung“' },
    ],
  },
  {
    key: 'scope',
    label: 'Ebene / Stufe',
    icon: Layers,
    values: selectedScopes.value,
    options: ACTION_SCOPES.map(scope => ({
      value: scope,
      label: scope,
    })),
  },
])

function handleActionFilterToggle({ groupKey, value }: { groupKey: string, value: string }) {
  if (groupKey === 'status' && value === 'planning') {
    onlyInPlanning.value = !onlyInPlanning.value
  }
  else if (groupKey === 'scope') {
    const scope = value as ActionScope
    toggleScope(scope, !selectedScopes.value.includes(scope))
  }
}

const agendaRef = ref<InstanceType<typeof ActionAgendaView> | null>(null)

const activeFilterCount = computed(() =>
  selectedScopes.value.length + (onlyInPlanning.value ? 1 : 0),
)

const filteredAllActions = computed(() => {
  return MOCK_ACTIONS
    .filter((action) => {
      if (selectedScopes.value.length > 0 && !selectedScopes.value.includes(action.scope)) {
        return false
      }
      if (onlyInPlanning.value && !isActionInPlanning(action)) {
        return false
      }
      if (searchQuery.value.trim()) {
        return matchesFuzzyQuery(searchQuery.value, [
          action.title,
          action.location,
          action.scope,
          action.participantsLabel,
        ])
      }
      return true
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
})

function handleActiveYearChange(year: number) {
  if (viewMode.value === 'agenda' && availableYears.includes(year)) {
    selectedYear.value = year
  }
}

function toggleScope(scope: ActionScope, checked: boolean) {
  if (checked) {
    if (!selectedScopes.value.includes(scope)) {
      selectedScopes.value = [...selectedScopes.value, scope]
    }
  }
  else {
    selectedScopes.value = selectedScopes.value.filter(s => s !== scope)
  }
}

function resetFilters() {
  searchQuery.value = ''
  selectedScopes.value = []
  onlyInPlanning.value = false
}

let searchScrollTimer: ReturnType<typeof setTimeout> | null = null
let lastAutoScrolledActionId: string | null = null

function scrollToFirstAgendaMatch() {
  if (viewMode.value !== 'agenda') return
  const query = searchQuery.value.trim()
  if (!query && activeFilterCount.value === 0) {
    lastAutoScrolledActionId = null
    return
  }

  const preferredMatch = filteredAllActions.value.find(a => getActionYear(a) === selectedYear.value)
    ?? filteredAllActions.value[0]
  if (!preferredMatch || preferredMatch.id === lastAutoScrolledActionId) return

  lastAutoScrolledActionId = preferredMatch.id
  nextTick(() => {
    agendaRef.value?.scrollToAction(preferredMatch.id, 'instant')
  })
}

watch(
  [searchQuery, selectedScopes, onlyInPlanning],
  () => {
    if (searchScrollTimer) {
      clearTimeout(searchScrollTimer)
    }
    searchScrollTimer = setTimeout(() => {
      scrollToFirstAgendaMatch()
    }, 200)
  },
)

onBeforeUnmount(() => {
  if (searchScrollTimer) {
    clearTimeout(searchScrollTimer)
    searchScrollTimer = null
  }
})

function handleAddInMonth(_payload: { year: number, monthIndex: number }) {
  // TODO(modal): Anlegen-Dialog mit vorausgefülltem Monat öffnen
}
</script>

<template>
  <PageHeader
    v-model="viewMode"
    title="Aktionen/Lager"
    :tabs="viewTabs"
  >
    <template #actions>
      <Button
        variant="outline"
        size="sm"
        class="hidden md:inline-flex"
        disabled
      >
        <Copy class="size-4" />
        Vorlagen
      </Button>
      <Button
        size="sm"
        class="hidden md:inline-flex"
        disabled
      >
        <Plus class="size-4" />
        Aktion anlegen
      </Button>
    </template>

    <template #tab-actions>
      <FilterMenu
        :groups="actionFilterGroups"
        shortcut="f"
        @toggle="handleActionFilterToggle"
        @reset="resetFilters"
      />

      <SearchInput
        v-model="searchQuery"
        placeholder="Aktion suchen …"
        aria-label="Aktionen durchsuchen"
        clearable
        wrapper-class="w-full sm:w-60"
        input-class="md:h-8 md:rounded-lg"
      />
    </template>

    <!-- Scrollable content area on desktop (keeps scrollbar along edge, aligned with header) -->
    <div
      ref="scrollAreaRef"
      class="md:-mr-4 md:-mb-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-4 md:scrollbar-subtle"
    >
      <!-- Content: Yearly Calendar View with Month Stacks (Prototyp E10 + E11) -->
      <TabsContent value="cards" class="m-0">
        <EmptyState
          v-if="filteredAllActions.length === 0 && (activeFilterCount > 0 || searchQuery)"
          title="Keine Aktionen gefunden"
          description="Passe Suche oder Filter an, um Aktionen im Jahreskalender zu sehen."
          action-label="Filter zurücksetzen"
          @action="resetFilters"
        />
        <ActionYearCalendar
          v-else
          v-model:year="selectedYear"
          :actions="filteredAllActions"
          :years="availableYears"
          :skip-initial-scroll="restoredCardsScroll"
          @add-in-month="handleAddInMonth"
        />
      </TabsContent>

      <!-- Content: Continuous Multi-Year Agenda View (Prototyp D14) -->
      <TabsContent value="agenda" class="m-0">
        <EmptyState
          v-if="filteredAllActions.length === 0"
          title="Keine Aktionen gefunden"
          description="Passe Suche oder Filter an, um Aktionen in der Terminübersicht zu sehen."
          action-label="Filter zurücksetzen"
          @action="resetFilters"
        />
        <ActionAgendaView
          v-else
          ref="agendaRef"
          :actions="filteredAllActions"
          :years="availableYears"
          :initial-year="selectedYear"
          :skip-initial-scroll="restoredAgendaScroll"
          @active-year-change="handleActiveYearChange"
          @add-in-month="handleAddInMonth"
        />
      </TabsContent>
    </div>
  </PageHeader>
</template>
