<script setup lang="ts">
import { berlinCalendarDate } from '@/lib/format'
import { useMediaQuery } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  CalendarDays,
  CircleDot,
  Layers,
  LayoutGrid,
  Plus,
} from '@lucide/vue'
import { toast } from 'vue-sonner'

import ActionAgendaView from '@/components/aktionen/ActionAgendaView.vue'
import ActionFormModal, { type ActionFormInitialValues, type ActionFormSubmitPayload } from '@/components/aktionen/ActionFormModal.vue'
import ActionJoinModal from '@/components/aktionen/ActionJoinModal.vue'
import ActionYearCalendar from '@/components/aktionen/ActionYearCalendar.vue'
import ShoppingQuickAccess from '@/components/aktionen/ShoppingQuickAccess.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import MobileFilterModal from '@/components/common/MobileFilterModal.vue'
import MobileSearchFilterBar from '@/components/common/MobileSearchFilterBar.vue'
import FilterMenu, { type FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import InboxHeaderActions from '@/components/inbox/InboxHeaderActions.vue'
import { useActionJoin } from '@/composables/useActionJoin'
import { useActions } from '@/composables/useActions'
import { useActiveShoppingAccess } from '@/composables/useActiveShoppingAccess'
import { useActionStickers } from '@/composables/useActionStickers'
import { useDemoActionModules } from '@/composables/useDemoActionModules'
import { useDemoActionWorkgroups } from '@/composables/useDemoActionWorkgroups'
import { useActiveTabTap } from '@/composables/useMobileBottomNav'
import { useUrlFilterSync } from '@/composables/useUrlFilterSync'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { TabsContent } from '@/components/ui/tabs'
import {
  DEFAULT_ACTION_APPEARANCE,
} from '@/lib/actionAppearance'
import { defaultActionModules } from '@/lib/actionModules'
import {
  buildPreselectedMonthDates,
  normalizeActionStickersForApi,
  validateActionWritePayload,
} from '@/lib/actionsApiModel'
import {
  ACTION_SCOPES,
  countActionFilterOptions,
  getActionYear,
  matchesActionFilters,
  type ActionFilters,
  type ActionItem,
  type ActionScope,
} from '@/lib/actionsData'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'

definePageMeta({
  mobileSearchBar: true,
})

type ViewMode = 'cards' | 'agenda'
type ActionStatusFilter = 'mine' | 'planning'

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
const {
  frontendOnly,
  state: actionsState,
  actionItems: liveActionItems,
  saving: isCreatingAction,
  reload: reloadActions,
  createAction,
  saveActionStickers,
} = useActions()
const { setStickers } = useActionStickers()
const { setModules: setDemoModules } = useDemoActionModules()
const { setWorkgroups: setDemoWorkgroups } = useDemoActionWorkgroups()
const { joinTarget, clearJoinTarget } = useActionJoin()
onBeforeUnmount(clearJoinTarget)

const demoSeedActions = ref<ActionItem[]>([])
if (import.meta.dev && frontendOnly) {
  void import('@/mocks/actions').then(({ MOCK_ACTIONS }) => {
    demoSeedActions.value = MOCK_ACTIONS
  })
}
const demoCreatedActions = ref<ActionItem[]>([])
const sourceActions = computed<ActionItem[]>(() =>
  import.meta.dev && frontendOnly
    ? [...demoSeedActions.value, ...demoCreatedActions.value]
    : liveActionItems.value,
)

// ISO dates and the backend date type support four-digit calendar years.
const FIRST_CALENDAR_YEAR = 2027
const MAX_CALENDAR_YEAR = 9999
const currentCalendarYear = Math.max(FIRST_CALENDAR_YEAR, berlinCalendarDate().getUTCFullYear())
const loadedThroughYear = useState<number>('actions-calendar-loaded-through-year', () =>
  Math.min(MAX_CALENDAR_YEAR, currentCalendarYear + 1),
)

const availableYears = computed<number[]>(() => {
  let lastYear = Math.max(currentCalendarYear, loadedThroughYear.value)
  for (const action of sourceActions.value) {
    const year = getActionYear(action)
    if (Number.isInteger(year) && year >= FIRST_CALENDAR_YEAR && year <= MAX_CALENDAR_YEAR) {
      lastYear = Math.max(lastYear, year)
    }
  }
  lastYear = Math.min(MAX_CALENDAR_YEAR, lastYear)
  return Array.from({ length: lastYear - FIRST_CALENDAR_YEAR + 1 }, (_, index) => FIRST_CALENDAR_YEAR + index)
})

function loadNextCalendarYear() {
  const lastYear = availableYears.value.at(-1)!
  if (lastYear < MAX_CALENDAR_YEAR) loadedThroughYear.value = lastYear + 1
}

const calendarEndRef = ref<HTMLElement | null>(null)
watch(calendarEndRef, (element, _, onCleanup) => {
  if (!element || typeof IntersectionObserver === 'undefined') return
  const observer = new IntersectionObserver((entries) => {
    if (entries.some(entry => entry.isIntersecting)) loadNextCalendarYear()
  }, { rootMargin: '0px 0px 120px 0px' })
  observer.observe(element)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

const defaultYear = computed(() => Math.min(MAX_CALENDAR_YEAR, currentCalendarYear))
const selectedYear = ref(defaultYear.value)

watch(availableYears, (years) => {
  if (!years.includes(selectedYear.value)) {
    selectedYear.value = defaultYear.value
  }
})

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
const pendingScrollRestoreMode = ref<ViewMode | null>(
  savedScrollPositions.value[viewMode.value] !== null ? viewMode.value : null,
)
let skipNextPrevModeSave = false
let restoreRafId: number | null = null

const shouldSkipCardsInitialScroll = computed(() => savedScrollPositions.value.cards !== null)
const shouldSkipAgendaInitialScroll = computed(() => savedScrollPositions.value.agenda !== null)

function cancelPendingRestoreRaf() {
  if (restoreRafId !== null && import.meta.client) {
    cancelAnimationFrame(restoreRafId)
    restoreRafId = null
  }
}

function getActiveScrollContainer(): HTMLElement | null {
  const el = scrollAreaRef.value
  if (!el) return null
  const ownOverflowY = getComputedStyle(el).overflowY
  if (ownOverflowY === 'auto' || ownOverflowY === 'scroll') return el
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
  // Never overwrite a valid saved position while skeletons/errors/empty placeholders are shown
  if (!hasRenderableActions.value) return
  const scroller = getActiveScrollContainer()
  if (scroller) {
    savedScrollPositions.value[mode] = scroller.scrollTop
  }
}

function applyScrollRestore(mode: ViewMode): boolean {
  if (!import.meta.client) return false
  const saved = savedScrollPositions.value[mode]
  if (saved === null) return true
  if (!hasRenderableActions.value) return false
  const scroller = getActiveScrollContainer()
  if (!scroller) return false
  scroller.scrollTop = saved
  return Math.abs(scroller.scrollTop - saved) <= 1
}

function scheduleScrollRestore(mode: ViewMode, attemptSync = false) {
  if (!import.meta.client) return
  cancelPendingRestoreRaf()
  if (savedScrollPositions.value[mode] === null) {
    if (pendingScrollRestoreMode.value === mode) {
      pendingScrollRestoreMode.value = null
    }
    return
  }

  pendingScrollRestoreMode.value = mode

  if (!hasRenderableActions.value) {
    return
  }

  // Synchron in onMounted (vor dem View-Transition-Snapshot) wiederherstellen
  if (attemptSync) {
    applyScrollRestore(mode)
  }

  nextTick(() => {
    if (pendingScrollRestoreMode.value !== mode || viewMode.value !== mode) return
    const exactMatch = applyScrollRestore(mode)
    if (exactMatch) {
      pendingScrollRestoreMode.value = null
      return
    }
    restoreRafId = requestAnimationFrame(() => {
      restoreRafId = null
      if (pendingScrollRestoreMode.value !== mode || viewMode.value !== mode) return
      if (!hasRenderableActions.value) return
      applyScrollRestore(mode)
      pendingScrollRestoreMode.value = null
    })
  })
}

watch(viewMode, (mode, prevMode) => {
  if (!import.meta.client) return
  if (skipNextPrevModeSave) {
    skipNextPrevModeSave = false
  }
  else if (prevMode) {
    saveCurrentScrollPosition(prevMode)
  }
  try {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode)
  }
  catch {
    // ignore storage errors
  }
  if (savedScrollPositions.value[mode] !== null) {
    scheduleScrollRestore(mode)
  }
  else {
    cancelPendingRestoreRaf()
    pendingScrollRestoreMode.value = null
  }
})

onBeforeRouteLeave(() => {
  cancelPendingRestoreRaf()
  saveCurrentScrollPosition()
})

onMounted(() => {
  if (nuxtApp.isHydrating) {
    const stored = readStoredViewMode()
    if (stored && stored !== viewMode.value) {
      skipNextPrevModeSave = true
      viewMode.value = stored
    }
  }
  if (savedScrollPositions.value[viewMode.value] !== null) {
    scheduleScrollRestore(viewMode.value, true)
  }
})
const viewTabs = [
  { label: 'Cards', value: 'cards', icon: LayoutGrid },
  { label: 'Terminübersicht', value: 'agenda', icon: CalendarDays },
]
const searchQuery = ref('')
const selectedScopes = ref<ActionScope[]>([])
const selectedStatuses = ref<ActionStatusFilter[]>([])

useUrlFilterSync(
  {
    scope: selectedScopes,
    status: selectedStatuses,
  },
  {
    scope: ACTION_SCOPES,
    status: ['mine', 'planning'],
  },
)

const actionFilters = computed<ActionFilters>(() => ({
  mine: selectedStatuses.value.includes('mine'),
  planning: selectedStatuses.value.includes('planning'),
  scopes: selectedScopes.value,
}))

const searchedActions = computed(() => {
  const query = searchQuery.value.trim()
  const calendarActions = sourceActions.value.filter(action => getActionYear(action) >= FIRST_CALENDAR_YEAR)
  if (!query) return calendarActions
  return calendarActions.filter(action => matchesFuzzyQuery(query, [
    action.title,
    action.location,
    action.scope,
    action.participantsLabel,
  ]))
})

const filterCounts = computed(() => countActionFilterOptions(searchedActions.value, actionFilters.value))

const actionFilterGroups = computed<FilterMenuGroup[]>(() => [
  {
    key: 'status',
    label: 'Status',
    icon: CircleDot,
    hideLabelOnMobile: true,
    values: selectedStatuses.value,
    options: [
      { value: 'mine', label: 'Meine Aktionen', count: filterCounts.value.mine },
      { value: 'planning', label: 'In Planung', count: filterCounts.value.planning },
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
      count: filterCounts.value.scopes[scope],
    })),
  },
])

function toggleValue<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter(entry => entry !== value) : [...values, value]
}

function handleActionFilterToggle({ groupKey, value }: { groupKey: string, value: string }) {
  if (groupKey === 'status') {
    selectedStatuses.value = toggleValue(selectedStatuses.value, value as ActionStatusFilter)
  }
  else if (groupKey === 'scope') {
    selectedScopes.value = toggleValue(selectedScopes.value, value as ActionScope)
  }
}

const mobileFilterOpen = ref(false)
const mobileSearchFocused = ref(false)

const agendaRef = ref<InstanceType<typeof ActionAgendaView> | null>(null)
const calendarRef = ref<InstanceType<typeof ActionYearCalendar> | null>(null)

// Der Tipp auf den aktiven Tab führt zum laufenden Kalenderjahr.
useActiveTabTap((behavior) => {
  if (!hasRenderableActions.value) return false
  const currentYear = defaultYear.value
  if (viewMode.value === 'agenda') agendaRef.value?.scrollToYear(currentYear, behavior)
  // Mit Filter zeigt der Kalender nur Jahre mit Treffern und wählt das passende selbst
  else if (isFiltered.value) calendarRef.value?.scrollToInitialPosition(currentYear, behavior)
  else calendarRef.value?.scrollToYear(currentYear, behavior)
  return true
})

const isMobile = useMediaQuery('(max-width: 767px)')
const { openShoppingGroups } = useActiveShoppingAccess({ enabled: isMobile })

const activeFilterCount = computed(() =>
  selectedScopes.value.length + selectedStatuses.value.length,
)

const isLiveLoading = computed(() => !frontendOnly && (actionsState.value.status === 'idle' || actionsState.value.status === 'loading'))
const isLiveError = computed(() => !frontendOnly && actionsState.value.status === 'error')

const isFiltered = computed(() => activeFilterCount.value > 0 || searchQuery.value.trim() !== '')

const filteredAllActions = computed(() =>
  searchedActions.value
    .filter(action => matchesActionFilters(action, actionFilters.value))
    .sort((a, b) => a.startDate.localeCompare(b.startDate)),
)

const hasRenderableActions = computed(() =>
  !isLiveLoading.value
  && !isLiveError.value
  && (!isFiltered.value || filteredAllActions.value.length > 0),
)

watch(hasRenderableActions, (ready) => {
  if (!import.meta.client || !ready) return
  if (pendingScrollRestoreMode.value === viewMode.value) {
    scheduleScrollRestore(viewMode.value)
  }
})

function handleActiveYearChange(year: number) {
  if (viewMode.value === 'agenda' && availableYears.value.includes(year)) {
    selectedYear.value = year
  }
}

function resetFilters() {
  searchQuery.value = ''
  resetFilterSheet()
}

function resetFilterSheet() {
  selectedScopes.value = []
  selectedStatuses.value = []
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
  [searchQuery, selectedScopes, selectedStatuses],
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
  cancelPendingRestoreRaf()
  if (searchScrollTimer) {
    clearTimeout(searchScrollTimer)
    searchScrollTimer = null
  }
})

// ---------------------------------------------------------------------------
// Anlegen-Dialog (mit vorausgewähltem Kalendermonat)
// ---------------------------------------------------------------------------
const createModalOpen = ref(false)
const createFormError = ref('')

const createInitialValues = ref<ActionFormInitialValues>({
  title: '',
  startDate: '',
  endDate: '',
  scope: 'Stamm',
  icon: DEFAULT_ACTION_APPEARANCE.icon,
  color: DEFAULT_ACTION_APPEARANCE.color,
  stickers: [],
  modules: defaultActionModules(),
})

function openCreateDialog(preselect?: { year: number, monthIndex: number }) {
  const targetYear = preselect?.year ?? selectedYear.value
  const targetMonth = preselect?.monthIndex ?? berlinCalendarDate().getUTCMonth()
  const { startDate, endDate } = buildPreselectedMonthDates(targetYear, targetMonth, 1)

  createInitialValues.value = {
    title: '',
    startDate,
    endDate,
    scope: 'Stamm',
    icon: DEFAULT_ACTION_APPEARANCE.icon,
    color: DEFAULT_ACTION_APPEARANCE.color,
    stickers: [],
    modules: defaultActionModules(),
  }
  createFormError.value = ''
  createModalOpen.value = true
}

function handleAddInMonth(payload: { year: number, monthIndex: number }) {
  openCreateDialog(payload)
}

async function handleCreateSubmit(formPayload: ActionFormSubmitPayload) {
  createFormError.value = ''
  const normalizedStickers = normalizeActionStickersForApi(formPayload.stickers)

  const payload = {
    title: formPayload.title,
    startDate: formPayload.startDate,
    endDate: formPayload.endDate,
    scope: formPayload.scope,
    icon: formPayload.icon,
    color: formPayload.color,
    stickers: normalizedStickers,
    locationName: formPayload.locationName,
    locationAddress: formPayload.locationAddress,
    locationLat: formPayload.locationLat,
    locationLon: formPayload.locationLon,
    participantsCount: null,
    helpersCount: null,
    participantsLabel: '',
    modules: formPayload.modules,
    workgroups: formPayload.workgroups,
  }

  const validationError = validateActionWritePayload(payload, false)
  if (validationError) {
    createFormError.value = validationError
    return
  }

  if (frontendOnly) {
    const newId = `demo-${Date.now()}`
    if (normalizedStickers.length > 0) {
      setStickers(newId, normalizedStickers)
    }
    setDemoModules(newId, formPayload.modules)
    setDemoWorkgroups(newId, formPayload.workgroups ?? [])
    demoCreatedActions.value = [
      ...demoCreatedActions.value,
      {
        id: newId,
        title: payload.title,
        startDate: payload.startDate,
        endDate: payload.endDate,
        location: payload.locationName || 'Ort offen',
        scope: payload.scope,
        participantsLabel: '',
        icon: payload.icon,
        color: payload.color,
        stickers: normalizedStickers,
        hasContent: false,
      },
    ]
    createModalOpen.value = false
    toast.success('Aktion im Demo-Modus angelegt')
    return
  }

  const result = await createAction(payload)
  if (result.status === 'success') {
    createModalOpen.value = false
    selectedYear.value = getActionYear({
      id: result.data.id,
      title: result.data.title,
      startDate: result.data.startDate,
      endDate: result.data.endDate,
      location: '',
      scope: result.data.scope,
      participantsLabel: '',
      icon: result.data.icon,
      color: result.data.color,
      hasContent: result.data.hasContent,
    })
    toast.success(`„${result.data.title}“ wurde angelegt`)
  }
  else if (result.status === 'error') {
    createFormError.value = result.error
  }
}
</script>

<template>
  <PageHeader
    v-model="viewMode"
    title="Aktionen/Lager"
    :tabs="viewTabs"
    hide-tab-actions-on-mobile
    sticky-tab-nav
    mobile-variant="tonal"
  >
    <template #actions>
      <Button
        variant="ghost"
        size="icon"
        class="size-11 rounded-xl md:hidden"
        aria-label="Aktion anlegen"
        @click="openCreateDialog()"
      >
        <Plus class="size-[22px]" />
      </Button>
      <InboxHeaderActions />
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

      <Button
        size="sm"
        @click="openCreateDialog()"
      >
        <Plus class="size-4" />
        Aktion anlegen
      </Button>
    </template>

    <!-- Scrollable content area on desktop (keeps scrollbar along edge, aligned with header) -->
    <div
      ref="scrollAreaRef"
      class="md:-mr-4 md:-mb-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-4 md:scrollbar-subtle"
    >
      <div
        v-if="isLiveLoading"
        class="-mx-1 grid grid-cols-2 gap-x-3 gap-y-3.5 py-4 md:mx-0 md:gap-x-4 md:gap-y-5 lg:grid-cols-4"
        aria-busy="true"
        aria-label="Aktionen werden geladen"
      >
        <div
          v-for="idx in 12"
          :key="idx"
          class="flex flex-col gap-2"
        >
          <Skeleton class="h-4.5 w-16 md:h-5" />
          <Skeleton class="aspect-[1.68/1] w-full rounded-md md:rounded-xl" />
        </div>
      </div>

      <EmptyState
        v-else-if="isLiveError"
        title="Aktionen konnten nicht geladen werden"
        :description="actionsState.error || 'Bitte prüfe deine Verbindung und versuche es erneut.'"
        action-label="Erneut versuchen"
        @action="reloadActions()"
      />

      <template v-else>
        <!-- Content: Yearly Calendar View with Month Stacks -->
        <TabsContent value="cards" class="m-0">
          <EmptyState
            v-if="filteredAllActions.length === 0 && isFiltered"
            title="Keine Aktionen gefunden"
            description="Passe Suche oder Filter an, um Aktionen im Jahreskalender zu sehen."
            action-label="Filter zurücksetzen"
            @action="resetFilters"
          />
          <ActionYearCalendar
            v-else
            ref="calendarRef"
            v-model:year="selectedYear"
            :actions="filteredAllActions"
            :years="availableYears"
            :skip-initial-scroll="shouldSkipCardsInitialScroll"
            :filtered="isFiltered"
            :save-stickers="saveActionStickers"
            @add-in-month="handleAddInMonth"
          />
        </TabsContent>

        <!-- Content: Continuous Multi-Year Agenda View -->
        <TabsContent value="agenda" class="m-0">
          <EmptyState
            v-if="filteredAllActions.length === 0 && isFiltered"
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
            :skip-initial-scroll="shouldSkipAgendaInitialScroll"
            @active-year-change="handleActiveYearChange"
            @add-in-month="handleAddInMonth"
          />
        </TabsContent>

        <div
          v-if="!isFiltered && availableYears.length < MAX_CALENDAR_YEAR - FIRST_CALENDAR_YEAR + 1"
          ref="calendarEndRef"
          class="flex justify-center pb-6"
        >
          <Button
            variant="ghost"
            size="sm"
            @click="loadNextCalendarYear"
          >
            Weiteres Jahr anzeigen
          </Button>
        </div>
      </template>
    </div>

    <!-- Mobile: Suche, Filter und Einkaufen unten -->
    <MobileSearchFilterBar
      v-if="!mobileFilterOpen && !createModalOpen && joinTarget === null"
      v-model="searchQuery"
      v-model:focused="mobileSearchFocused"
      placeholder="Aktion suchen…"
      aria-label="Aktionen durchsuchen"
      :filter-count="activeFilterCount"
      collapsible
      @filter-click="mobileFilterOpen = true"
    >
      <template
        v-if="openShoppingGroups.length > 0"
        #trailing
      >
        <ShoppingQuickAccess :groups="openShoppingGroups" />
      </template>
    </MobileSearchFilterBar>

    <MobileFilterModal
      v-model:open="mobileFilterOpen"
      :groups="actionFilterGroups"
      description="Aktionen nach Status und Ebene oder Stufe filtern"
      :submit-label="`${filteredAllActions.length} ${filteredAllActions.length === 1 ? 'Aktion' : 'Aktionen'} anzeigen`"
      @toggle="handleActionFilterToggle"
      @reset="resetFilterSheet"
    />

    <ActionFormModal
      v-model:open="createModalOpen"
      mode="create"
      :initial-values="createInitialValues"
      :loading="isCreatingAction"
      :error="createFormError"
      @submit="handleCreateSubmit"
    />

    <ActionJoinModal
      :open="joinTarget !== null"
      :action-id="joinTarget?.id ?? ''"
      :action-title="joinTarget?.title ?? ''"
      @update:open="(open) => !open && clearJoinTarget()"
      @joined="(id) => navigateTo(`/actions/${id}`)"
    />
  </PageHeader>
</template>
