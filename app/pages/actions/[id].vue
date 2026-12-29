<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  LayoutGrid,
  CalendarDays,
  Package,
  Printer,
  Settings,
  Star,
  ShoppingCart,
  UsersRound,
} from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import ActionAppearancePicker from '@/components/aktionen/ActionAppearancePicker.vue'
import { useRecentActions } from '@/composables/useRecentActions'

// Lazy-load heavy tab bodies so opening /actions/[id] starts the hero card expand instantly
const ActionOverview = defineAsyncComponent(() => import('@/components/aktionen/ActionOverview.vue'))
const ActionPlaner = defineAsyncComponent(() => import('@/components/aktionen/ActionPlaner.vue'))
const ActionRecipesPrintModal = defineAsyncComponent(() => import('@/components/aktionen/ActionRecipesPrintModal.vue'))
const ActionShoppingList = defineAsyncComponent(() => import('@/components/aktionen/ActionShoppingList.vue'))
import {
  formatDateRange,
  getActionYear,
  MOCK_ACTIONS,
} from '@/lib/actionsData'
import {
  DEFAULT_ACTION_APPEARANCE,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { TabsContent } from '@/components/ui/tabs'

definePageMeta({
  hideMobileBottomNav: true,
  fixedMobileLayout: true,
})

const route = useRoute()
const router = useRouter()
const {
  recordActionVisit,
  isFavoriteAction,
  toggleFavoriteAction,
  updateRecentActionAppearance,
  updateRecentActionTitle,
} = useRecentActions()

const actionId = computed(() => String(route.params.id || 'sommerlager-2027'))
// TODO(backend): Echte Aktionsdaten über API laden statt MOCK_ACTIONS-Fallback
const matchedAction = computed(() =>
  MOCK_ACTIONS.find(action => action.id === actionId.value),
)
const actionTitle = ref(matchedAction.value?.title ?? 'Sommerlager')
const titleDraft = ref(actionTitle.value)
const titleBeforeEdit = ref(actionTitle.value)
const actionDateRange = computed(() =>
  matchedAction.value
    ? `${formatDateRange(matchedAction.value)} ${getActionYear(matchedAction.value)}`
    : '14.–27. Mai 2027',
)
const actionIcon = ref<ActionIconKey>(matchedAction.value?.icon ?? DEFAULT_ACTION_APPEARANCE.icon)
const actionColor = ref<ActionColorKey>(matchedAction.value?.color ?? DEFAULT_ACTION_APPEARANCE.color)

const currentActionShortcut = computed(() => ({
  id: actionId.value,
  title: actionTitle.value,
  url: `/actions/${actionId.value}`,
  dateRange: actionDateRange.value,
  icon: actionIcon.value,
  color: actionColor.value,
}))

const isCurrentFavorite = computed(() => isFavoriteAction(actionId.value))
const recipesPrintOpen = ref(false)
const recipesPrintMounted = ref(false)

watch(recipesPrintOpen, (open) => {
  if (open) {
    recipesPrintMounted.value = true
  }
})

function handleTitleFocus() {
  titleBeforeEdit.value = actionTitle.value
}

function handleTitleBlur() {
  const trimmed = titleDraft.value.trim()
  if (!trimmed) {
    titleDraft.value = titleBeforeEdit.value || actionTitle.value
    return
  }
  if (trimmed !== actionTitle.value) {
    actionTitle.value = trimmed
    updateRecentActionTitle(actionId.value, trimmed)
  }
  titleDraft.value = trimmed
}

function handleTitleEnter(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLInputElement) {
    target.blur()
  }
}

function handleTitleEscape(event: KeyboardEvent) {
  titleDraft.value = titleBeforeEdit.value
  const target = event.target
  if (target instanceof HTMLInputElement) {
    target.blur()
  }
}

watch([actionIcon, actionColor], ([nextIcon, nextColor]) => {
  updateRecentActionAppearance(actionId.value, {
    icon: nextIcon,
    color: nextColor,
  })
})

function trackCurrentAction() {
  recordActionVisit(currentActionShortcut.value)
}

onMounted(() => {
  trackCurrentAction()
})

watch(actionId, (nextId, prevId) => {
  if (nextId !== prevId) {
    const nextAction = MOCK_ACTIONS.find(action => action.id === nextId)
    const nextTitle = nextAction?.title ?? 'Sommerlager'
    actionTitle.value = nextTitle
    titleDraft.value = nextTitle
    titleBeforeEdit.value = nextTitle
    actionIcon.value = nextAction?.icon ?? DEFAULT_ACTION_APPEARANCE.icon
    actionColor.value = nextAction?.color ?? DEFAULT_ACTION_APPEARANCE.color
    trackCurrentAction()
  }
})

const tabs = [
  {
    label: 'Übersicht',
    value: 'overview',
    icon: LayoutGrid,
  },
  {
    label: 'Planer',
    value: 'calendar',
    icon: CalendarDays,
  },
  {
    label: 'Einkaufsliste',
    value: 'shoppinglist',
    icon: ShoppingCart,
  },
  {
    label: 'Materialliste',
    value: 'materiallist',
    icon: Package,
    // badge: 2,
  },
  {
    label: 'Teilnehmende',
    value: 'teilnehmer',
    icon: UsersRound,
  },
]

const validTabValues = new Set(tabs.map(tab => tab.value))

function resolveTabFromQuery(value: unknown): string | null {
  if (typeof value === 'string' && validTabValues.has(value)) {
    return value
  }
  return null
}

const activeTab = ref(resolveTabFromQuery(route.query.tab) ?? 'overview')
const isBodyMounted = ref(false)
const isBodyVisible = ref(false)

let bodyReadyTimer: ReturnType<typeof setTimeout> | null = null

onMounted(() => {
  // Mount right away so the real content scales & reveals directly inside the expanding clip-path mask
  isBodyMounted.value = true
  requestAnimationFrame(() => {
    isBodyVisible.value = true
  })
})

onBeforeUnmount(() => {
  if (bodyReadyTimer) {
    clearTimeout(bodyReadyTimer)
    bodyReadyTimer = null
  }
})

watch(
  () => route.query.tab,
  (tabQuery) => {
    const resolved = resolveTabFromQuery(tabQuery)
    if (resolved && resolved !== activeTab.value) {
      activeTab.value = resolved
    }
  },
)

watch(activeTab, (tab) => {
  const current = typeof route.query.tab === 'string' ? route.query.tab : undefined
  if (tab === 'overview' && !current) return
  if (current === tab) return

  const nextQuery = { ...route.query }
  if (tab !== 'shoppinglist') {
    delete nextQuery.list
  }
  if (tab === 'overview') {
    delete nextQuery.tab
  }
  else {
    nextQuery.tab = tab
  }
  router.replace({ query: nextQuery })
})
</script>

<template>
  <div
    class="relative flex min-h-0 flex-1 flex-col bg-background"
    style="view-transition-name: action-hero-card"
  >
    <!-- TODO(backend): Platzhalter-Aktionsname und -Datum durch echte Aktionsdaten ersetzen -->
    <PageHeader
      v-model="activeTab"
      :title="actionTitle"
      :tabs="tabs"
      show-back
      sticky-tab-nav
      back-label="Zurück zu allen Aktionen"
      parent-label="Alle Aktionen"
      parent-to="/actions"
      title-transition-name="action-hero-title"
      @back="router.push('/actions')"
    >
      <template #title-prefix>
        <ActionAppearancePicker
          v-model:icon="actionIcon"
          v-model:color="actionColor"
          trigger-transition-name="action-hero-icon"
        />
      </template>

      <template #title>
        <div class="inline-grid max-w-full min-w-0 items-center">
          <h1 class="sr-only">
            {{ actionTitle }}
          </h1>
          <span
            aria-hidden="true"
            class="invisible col-start-1 row-start-1 truncate pr-1.5 text-base font-semibold leading-6 whitespace-pre md:text-2xl md:leading-8"
          >{{ titleDraft || 'Aktionsname …' }}</span>
          <Input
            id="action-title-input"
            v-model="titleDraft"
            name="action-title"
            size="1"
            aria-label="Aktionsname"
            placeholder="Aktionsname …"
            class="col-start-1 row-start-1 -ml-1.5 h-8 w-[calc(100%+0.875rem)] min-w-0 rounded-md border-transparent bg-transparent px-1.5 py-0 font-sans text-base font-semibold leading-6 tracking-normal text-foreground shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:border-ring focus-visible:bg-background focus-visible:shadow-xs md:h-9 md:text-2xl md:leading-8 dark:bg-transparent dark:focus-visible:bg-input/30"
            style="view-transition-name: action-hero-title"
            @focus="handleTitleFocus"
            @blur="handleTitleBlur"
            @keydown.enter.prevent="handleTitleEnter"
            @keydown.esc.prevent="handleTitleEscape"
          />
        </div>
      </template>

      <template #title-suffix>
        <Button
          variant="ghost"
          size="icon-sm"
          class="hidden -ml-0.5 shrink-0 text-muted-foreground hover:text-foreground md:inline-flex"
          :title="isCurrentFavorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'"
          :aria-label="isCurrentFavorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'"
          :aria-pressed="isCurrentFavorite"
          @click="toggleFavoriteAction(currentActionShortcut)"
        >
          <Star
            :class="cn(
              'size-4',
              isCurrentFavorite && 'fill-amber-500 text-amber-500',
            )"
          />
        </Button>
      </template>

      <template #actions>
        <Button
          variant="ghost"
          size="icon-sm"
          class="md:hidden"
          aria-label="Alle Rezepte drucken"
          @click="recipesPrintOpen = true"
        >
          <Printer class="size-4" />
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          class="md:hidden"
          :aria-label="isCurrentFavorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'"
          :aria-pressed="isCurrentFavorite"
          @click="toggleFavoriteAction(currentActionShortcut)"
        >
          <Star
            :class="cn(
              'size-4',
              isCurrentFavorite && 'fill-amber-500 text-amber-500',
            )"
          />
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          class="md:hidden"
          aria-label="Einstellungen"
        >
          <Settings class="size-4" />
        </Button>

        <Button
          variant="outline"
          size="sm"
          class="hidden md:inline-flex"
          @click="recipesPrintOpen = true"
        >
          <Printer class="size-4" />
          Rezepte drucken
        </Button>

        <Button
          variant="outline"
          size="sm"
          class="hidden md:inline-flex"
        >
          <Settings class="size-4" />
          Einstellungen
        </Button>
      </template>

      <!-- Übersicht -->
      <TabsContent value="overview" class="m-0 flex min-h-0 flex-1 flex-col overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1rem)] lg:-mb-4 lg:overflow-hidden lg:pt-0 lg:pb-0">
        <div
          :class="cn(
            'flex min-h-0 flex-1 origin-center flex-col transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)]',
            isBodyVisible ? 'scale-100 opacity-100' : 'scale-[0.94] opacity-0',
          )"
        >
          <ActionOverview
            v-if="isBodyMounted"
            :action-title="actionTitle"
            :initial-location="matchedAction?.location"
            @navigate-tab="activeTab = $event"
          />
        </div>
      </TabsContent>

      <!-- Planer -->
      <TabsContent value="calendar" class="m-0 flex min-h-0 flex-1 flex-col pt-0 md:pt-4">
        <ActionPlaner />
      </TabsContent>

      <!-- Einkaufsliste -->
      <TabsContent value="shoppinglist" class="m-0 flex min-h-0 flex-1 flex-col overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+5.25rem)] md:overflow-visible md:pt-4 md:pb-0">
        <ActionShoppingList
          :action-title="actionTitle"
          @open-planer="activeTab = 'calendar'"
        />
      </TabsContent>

      <!-- TODO(backend): Platzhalter-Inhalte für Materialliste & Teilnehmende umsetzen -->
      <!-- Materialliste -->
      <TabsContent value="materiallist" class="m-0 min-h-0 flex-1 overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:pt-4 md:pb-0">
        <div>
          Materialliste
        </div>
      </TabsContent>

      <!-- Teilnehmer -->
      <TabsContent value="teilnehmer" class="m-0 min-h-0 flex-1 overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:pt-4 md:pb-0">
        <div>
          Teilnehmer
        </div>
      </TabsContent>
    </PageHeader>

    <ActionRecipesPrintModal
      v-if="recipesPrintMounted"
      v-model:open="recipesPrintOpen"
      :action-title="actionTitle"
      @open-planer="activeTab = 'calendar'"
    />
  </div>
</template>
