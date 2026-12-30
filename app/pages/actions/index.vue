<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  CalendarDays,
  CircleDot,
  Copy,
  Layers,
  LayoutGrid,
  Loader2,
  Plus,
} from '@lucide/vue'
import { toast } from 'vue-sonner'

import ActionAgendaView from '@/components/aktionen/ActionAgendaView.vue'
import ActionAppearancePicker from '@/components/aktionen/ActionAppearancePicker.vue'
import ActionYearCalendar from '@/components/aktionen/ActionYearCalendar.vue'
import AppModal from '@/components/common/AppModal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterMenu, { type FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { useActions } from '@/composables/useActions'
import { useUrlFilterSync } from '@/composables/useUrlFilterSync'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { TabsContent } from '@/components/ui/tabs'
import {
  DEFAULT_ACTION_APPEARANCE,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import {
  buildPreselectedMonthDates,
  validateActionWritePayload,
} from '@/lib/actionsApiModel'
import {
  ACTION_SCOPES,
  GERMAN_MONTHS,
  getActionYear,
  isActionInPlanning,
  MOCK_ACTIONS,
  type ActionItem,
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
const router = useRouter()
const {
  frontendOnly,
  state: actionsState,
  actionItems: liveActionItems,
  saving: isCreatingAction,
  reload: reloadActions,
  createAction,
  saveActionStickers,
} = useActions()

const demoCreatedActions = ref<ActionItem[]>([])
const sourceActions = computed<ActionItem[]>(() =>
  frontendOnly ? [...MOCK_ACTIONS, ...demoCreatedActions.value] : liveActionItems.value,
)

const availableYears = computed<number[]>(() => {
  if (frontendOnly) return [2026, 2027, 2028]
  const currentYear = new Date().getFullYear()
  const years = new Set<number>([currentYear - 1, currentYear, currentYear + 1])
  for (const action of sourceActions.value) {
    years.add(getActionYear(action))
  }
  return Array.from(years).sort((a, b) => a - b)
})

const defaultYear = computed(() => {
  const currentYear = new Date().getFullYear()
  if (availableYears.value.includes(currentYear)) return currentYear
  const planningAction = sourceActions.value.find(action => isActionInPlanning(action))
  if (planningAction) {
    const year = getActionYear(planningAction)
    if (availableYears.value.includes(year)) return year
  }
  return availableYears.value[0]!
})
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

const isLiveLoading = computed(() => !frontendOnly && (actionsState.value.status === 'idle' || actionsState.value.status === 'loading'))
const isLiveError = computed(() => !frontendOnly && actionsState.value.status === 'error')
const isLiveEmpty = computed(() => !frontendOnly && actionsState.value.status === 'ready' && sourceActions.value.length === 0)

const filteredAllActions = computed(() => {
  return sourceActions.value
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

const hasRenderableActions = computed(() =>
  !isLiveLoading.value
  && !isLiveError.value
  && !isLiveEmpty.value
  && filteredAllActions.value.length > 0,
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
const preselectedMonthLabel = ref('')

const createForm = reactive({
  title: '',
  startDate: '',
  endDate: '',
  scope: 'Stamm' as ActionScope,
  locationName: '',
  participantsCount: '',
  helpersCount: '',
  icon: DEFAULT_ACTION_APPEARANCE.icon as ActionIconKey,
  color: DEFAULT_ACTION_APPEARANCE.color as ActionColorKey,
})

function openCreateDialog(preselect?: { year: number, monthIndex: number }) {
  const targetYear = preselect?.year ?? selectedYear.value
  const targetMonth = preselect?.monthIndex ?? new Date().getMonth()
  const { startDate, endDate } = buildPreselectedMonthDates(targetYear, targetMonth, 1)

  createForm.title = ''
  createForm.startDate = startDate
  createForm.endDate = endDate
  createForm.scope = 'Stamm'
  createForm.locationName = ''
  createForm.participantsCount = ''
  createForm.helpersCount = ''
  createForm.icon = DEFAULT_ACTION_APPEARANCE.icon
  createForm.color = DEFAULT_ACTION_APPEARANCE.color
  createFormError.value = ''

  if (preselect) {
    preselectedMonthLabel.value = `${GERMAN_MONTHS[preselect.monthIndex] ?? ''} ${preselect.year}`.trim()
  }
  else {
    preselectedMonthLabel.value = ''
  }

  createModalOpen.value = true
}

function handleAddInMonth(payload: { year: number, monthIndex: number }) {
  openCreateDialog(payload)
}

function parseOptionalCount(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  if (!Number.isInteger(num) || num < 0) return Number.NaN
  return num
}

async function handleCreateSubmit() {
  createFormError.value = ''
  const participantsCount = parseOptionalCount(createForm.participantsCount)
  const helpersCount = parseOptionalCount(createForm.helpersCount)

  if (Number.isNaN(participantsCount) || Number.isNaN(helpersCount)) {
    createFormError.value = 'Bitte gib gültige ganze Zahlen für Teilnehmende und Helfende ein.'
    return
  }

  const payload = {
    title: createForm.title.trim(),
    startDate: createForm.startDate,
    endDate: createForm.endDate,
    scope: createForm.scope,
    icon: createForm.icon,
    color: createForm.color,
    locationName: createForm.locationName.trim(),
    locationAddress: '',
    participantsCount,
    helpersCount,
    participantsLabel: '',
  }

  const validationError = validateActionWritePayload(payload, false)
  if (validationError) {
    createFormError.value = validationError
    return
  }

  if (frontendOnly) {
    const newId = `demo-${Date.now()}`
    const participantsLabel = participantsCount !== null && helpersCount !== null
      ? `${participantsCount} TN · ${helpersCount} H`
      : participantsCount !== null
        ? `${participantsCount} TN`
        : helpersCount !== null
          ? `${helpersCount} H`
          : 'TN offen'
    demoCreatedActions.value = [
      ...demoCreatedActions.value,
      {
        id: newId,
        title: payload.title,
        startDate: payload.startDate,
        endDate: payload.endDate,
        location: payload.locationName || 'Ort offen',
        scope: payload.scope,
        participantsLabel,
        icon: payload.icon,
        color: payload.color,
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
    selectedYear.value = getActionYear( {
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
    await router.push(`/actions/${result.data.id}`)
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
        @click="openCreateDialog()"
      >
        <Plus class="size-4" />
        Aktion anlegen
      </Button>
      <Button
        size="icon-sm"
        class="md:hidden"
        aria-label="Aktion anlegen"
        @click="openCreateDialog()"
      >
        <Plus class="size-4" />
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
      <div
        v-if="isLiveLoading"
        class="grid grid-cols-1 gap-4 py-4 sm:grid-cols-2 lg:grid-cols-3"
        aria-busy="true"
        aria-label="Aktionen werden geladen"
      >
        <div
          v-for="idx in 6"
          :key="idx"
          class="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
        >
          <Skeleton class="h-5 w-2/3" />
          <Skeleton class="h-4 w-1/2" />
          <Skeleton class="h-8 w-24 rounded-md" />
        </div>
      </div>

      <EmptyState
        v-else-if="isLiveError"
        title="Aktionen konnten nicht geladen werden"
        :description="actionsState.error || 'Bitte prüfe deine Verbindung und versuche es erneut.'"
        action-label="Erneut versuchen"
        @action="reloadActions()"
      />

      <EmptyState
        v-else-if="isLiveEmpty"
        title="Noch keine Aktionen angelegt"
        description="Lege deine erste Aktion oder dein nächstes Lager an, um Planung, Arbeitskreise und Material zu verknüpfen."
        action-label="Aktion anlegen"
        @action="openCreateDialog()"
      />

      <template v-else>
        <!-- Content: Yearly Calendar View with Month Stacks -->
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
            :skip-initial-scroll="shouldSkipCardsInitialScroll"
            :save-stickers="saveActionStickers"
            @add-in-month="handleAddInMonth"
          />
        </TabsContent>

        <!-- Content: Continuous Multi-Year Agenda View -->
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
            :skip-initial-scroll="shouldSkipAgendaInitialScroll"
            @active-year-change="handleActiveYearChange"
            @add-in-month="handleAddInMonth"
          />
        </TabsContent>
      </template>
    </div>

    <AppModal
      v-model:open="createModalOpen"
      title="Neue Aktion anlegen"
      :description="preselectedMonthLabel
        ? `Vorausgewählter Kalendermonat: ${preselectedMonthLabel}`
        : 'Erfasse Name, Zeitraum, Ort und Erscheinungsbild der Aktion.'"
      save-label="Aktion anlegen"
      :loading="isCreatingAction"
      size="md"
      @save="handleCreateSubmit"
    >
      <form
        class="flex flex-col gap-4"
        @submit.prevent="handleCreateSubmit"
      >
        <div
          v-if="createFormError"
          role="alert"
          class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {{ createFormError }}
        </div>

        <div class="flex flex-col gap-1.5">
          <Label for="create-action-title">Aktionsname</Label>
          <div class="flex items-center gap-2">
            <ActionAppearancePicker
              v-model:icon="createForm.icon"
              v-model:color="createForm.color"
            />
            <Input
              id="create-action-title"
              v-model="createForm.title"
              placeholder="z. B. Sommerlager 2027"
              maxlength="150"
              required
              class="flex-1"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <Label for="create-action-start">Startdatum</Label>
            <Input
              id="create-action-start"
              v-model="createForm.startDate"
              type="date"
              required
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="create-action-end">Enddatum</Label>
            <Input
              id="create-action-end"
              v-model="createForm.endDate"
              type="date"
              :min="createForm.startDate || undefined"
              required
            />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <Label for="create-action-scope">Ebene / Stufe</Label>
            <Select v-model="createForm.scope">
              <SelectTrigger id="create-action-scope" class="w-full">
                <SelectValue placeholder="Stufe wählen" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="scope in ACTION_SCOPES"
                  :key="scope"
                  :value="scope"
                >
                  {{ scope }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="create-action-location">Ort (optional)</Label>
            <Input
              id="create-action-location"
              v-model="createForm.locationName"
              placeholder="z. B. Zeltplatz Westerwald"
              maxlength="200"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="flex flex-col gap-1.5">
            <Label for="create-action-participants">Teilnehmende (optional)</Label>
            <Input
              id="create-action-participants"
              v-model="createForm.participantsCount"
              type="number"
              min="0"
              max="100000"
              step="1"
              placeholder="z. B. 40"
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="create-action-helpers">Helfende (optional)</Label>
            <Input
              id="create-action-helpers"
              v-model="createForm.helpersCount"
              type="number"
              min="0"
              max="100000"
              step="1"
              placeholder="z. B. 8"
            />
          </div>
        </div>

        <p
          v-if="isCreatingAction"
          class="flex items-center gap-2 text-xs text-muted-foreground"
        >
          <Loader2 class="size-3.5 animate-spin" />
          Aktion wird gespeichert …
        </p>
      </form>
    </AppModal>
  </PageHeader>
</template>
