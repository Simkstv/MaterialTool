<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import {
  CalendarDays,
  ChevronDown,
  Copy,
  LayoutGrid,
  ListFilter,
  Plus,
} from '@lucide/vue'

import ActionAgendaView from '@/components/aktionen/ActionAgendaView.vue'
import ActionCard from '@/components/aktionen/ActionCard.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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

const availableYears = [2026, 2027, 2028]
const selectedYear = ref(2027)
const viewMode = useLocalStorage<ViewMode>('actions-view-mode', 'cards', {
  initOnMounted: true,
})
const searchQuery = ref('')
const selectedScopes = ref<ActionScope[]>([])
const onlyInPlanning = ref(false)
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
  <div class="flex w-full min-w-0 flex-col">
    <!-- Sticky Header + Toolbar (Separator respects horizontal padding) -->
    <div class="sticky -top-5 z-20 -mx-5 -mt-5 shrink-0 bg-background px-5 pt-5 md:-top-4 md:-mx-4 md:-mt-4 md:px-4 md:pt-4">
      <div class="flex flex-col gap-3 border-b border-border pb-3">
      <div class="flex items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-x-2">
          <h1 class="truncate text-xl font-semibold leading-7 text-foreground md:text-2xl md:leading-8">
            Aktionen/Lager
          </h1>

          <!-- Heading-sized Ghost Year Dropdown -->
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                class="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-0.5 text-xl font-semibold leading-7 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-2xl md:leading-8"
                :aria-label="`Jahr wechseln, aktuell ${selectedYear}`"
              >
                {{ selectedYear }}
                <ChevronDown class="size-[18px]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Jahr wählen</DropdownMenuLabel>
              <DropdownMenuSeparator />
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
        </div>

        <div class="flex shrink-0 items-center gap-2">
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
        </div>
      </div>

      <!-- Toolbar: View Switch LEFT, Filter + Search RIGHT -->
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-2">
          <div
            class="inline-flex items-center gap-0.5 rounded-[9px] bg-muted p-[3px]"
            role="group"
            aria-label="Ansicht wechseln"
          >
            <button
              type="button"
              :class="cn(
                'inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                viewMode === 'cards'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )"
              :aria-pressed="viewMode === 'cards'"
              @click="viewMode = 'cards'"
            >
              <LayoutGrid class="size-3.5" />
              Cards
            </button>
            <button
              type="button"
              :class="cn(
                'inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                viewMode === 'agenda'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )"
              :aria-pressed="viewMode === 'agenda'"
              @click="viewMode = 'agenda'"
            >
              <CalendarDays class="size-3.5" />
              Terminübersicht
            </button>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button
                variant="outline"
                size="sm"
                class="shrink-0 px-2.5"
                :class="{ 'border-dashed': activeFilterCount > 0 }"
              >
                <ListFilter class="size-4" />
                Filter
                <Badge
                  v-if="activeFilterCount > 0"
                  variant="secondary"
                  size="sm"
                >
                  {{ activeFilterCount }}
                </Badge>
                <ChevronDown class="size-4 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-48">
              <DropdownMenuLabel>Status</DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                :model-value="onlyInPlanning"
                @update:model-value="onlyInPlanning = Boolean($event)"
              >
                Nur „In Planung“
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Ebene / Stufe</DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                v-for="scope in ACTION_SCOPES"
                :key="scope"
                :model-value="selectedScopes.includes(scope)"
                @update:model-value="toggleScope(scope, Boolean($event))"
              >
                {{ scope }}
              </DropdownMenuCheckboxItem>
              <template v-if="activeFilterCount > 0">
                <DropdownMenuSeparator />
                <DropdownMenuItem @click="resetFilters">
                  Filter zurücksetzen
                </DropdownMenuItem>
              </template>
            </DropdownMenuContent>
          </DropdownMenu>

          <SearchInput
            v-model="searchQuery"
            placeholder="Aktion suchen …"
            aria-label="Aktionen durchsuchen"
            clearable
            wrapper-class="w-full sm:w-60"
            input-class="h-12 rounded-xl md:h-8 md:rounded-md md:text-xs"
          />
        </div>
      </div>
      </div>
    </div>

    <!-- Content: Cards View (Prototyp C8) -->
    <div v-if="viewMode === 'cards'" class="flex flex-col gap-8 pt-6 pb-10">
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
    </div>

    <!-- Content: Continuous Multi-Year Agenda View (Prototyp D14) -->
    <div v-else class="pt-3">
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
    </div>
  </div>
</template>
