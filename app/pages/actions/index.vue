<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  CalendarDays,
  ChevronDown,
  CircleDot,
  Copy,
  Layers,
  LayoutGrid,
  Plus,
} from '@lucide/vue'

import ActionAgendaView from '@/components/aktionen/ActionAgendaView.vue'
import ActionCard from '@/components/aktionen/ActionCard.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterMenu, { type FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { useUrlFilterSync } from '@/composables/useUrlFilterSync'
import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ACTION_SCOPES,
  getActionYear,
  isActionInPlanning,
  MOCK_ACTIONS,
  type ActionScope,
} from '@/lib/actionsData'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import { cn } from '@/lib/utils'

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
const selectedYear = ref(2027)
// Hydration-safe: initial SSR load stays 'cards' and syncs in onMounted;
// client-side SPA returns read localStorage synchronously so View Transitions
// immediately capture the active view ('cards' or 'agenda').
const viewMode = ref<ViewMode>(
  import.meta.client && !nuxtApp.isHydrating
    ? (readStoredViewMode() ?? 'cards')
    : 'cards',
)

watch(viewMode, (mode) => {
  if (!import.meta.client) return
  try {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
  }
  catch {
    // ignore storage errors
  }
})

onMounted(() => {
  if (nuxtApp.isHydrating) {
    const stored = readStoredViewMode()
    if (stored && stored !== viewMode.value) {
      viewMode.value = stored
    }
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

const yearActions = computed(() =>
  filteredAllActions.value.filter(action => getActionYear(action) === selectedYear.value),
)

const planningActions = computed(() =>
  yearActions.value.filter(action => isActionInPlanning(action)),
)

const otherActions = computed(() =>
  yearActions.value.filter(action => !isActionInPlanning(action)),
)

function selectYear(year: number) {
  selectedYear.value = year
  if (viewMode.value === 'agenda') {
    nextTick(() => {
      agendaRef.value?.scrollToYear(year)
    })
  }
}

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
    <template #title-suffix>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            class="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-1.5 text-xl font-semibold leading-7 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:text-2xl md:leading-8"
            :aria-label="`Jahr wechseln, aktuell ${selectedYear}`"
          >
            {{ selectedYear }}
            <ChevronDown class="size-4.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem
            v-for="year in availableYears"
            :key="year"
            :class="cn(year === selectedYear && 'bg-accent font-semibold')"
            @click="selectYear(year)"
          >
            {{ year }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>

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
    <div class="md:-mr-4 md:-mb-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-4 md:scrollbar-subtle">
      <!-- Content: Cards View (Prototyp C8) -->
      <TabsContent value="cards" class="m-0 flex flex-col gap-8 pt-6 pb-10">
        <EmptyState
          v-if="yearActions.length === 0"
          title="Keine Aktionen gefunden"
          :description="activeFilterCount > 0 || searchQuery ? 'Passe Suche oder Filter an, um Aktionen zu sehen.' : `Für ${selectedYear} sind noch keine Aktionen angelegt.`"
          :action-label="activeFilterCount > 0 || searchQuery ? 'Filter zurücksetzen' : undefined"
          @action="resetFilters"
        />

        <template v-else>
          <section v-if="planningActions.length > 0" class="flex flex-col gap-3">
            <div class="flex items-center gap-2">
              <h2 class="text-[11px] font-semibold uppercase leading-4 tracking-[0.06em] text-muted-foreground/75">
                In Planung
              </h2>
              <span class="text-[11px] font-medium leading-4 text-muted-foreground/60">
                {{ planningActions.length }}
              </span>
            </div>

            <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-4">
              <ActionCard
                v-for="action in planningActions"
                :key="action.id"
                :action="action"
              />
            </div>
          </section>

          <section v-if="otherActions.length > 0" class="flex flex-col gap-3">
            <div class="flex items-center gap-2">
              <h2 class="text-[11px] font-semibold uppercase leading-4 tracking-[0.06em] text-muted-foreground/75">
                Weitere Termine {{ selectedYear }}
              </h2>
              <span class="text-[11px] font-medium leading-4 text-muted-foreground/60">
                {{ otherActions.length }}
              </span>
            </div>

            <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-4">
              <ActionCard
                v-for="action in otherActions"
                :key="action.id"
                :action="action"
              />
            </div>
          </section>
        </template>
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
          @active-year-change="handleActiveYearChange"
          @add-in-month="handleAddInMonth"
        />
      </TabsContent>
    </div>
  </PageHeader>
</template>
