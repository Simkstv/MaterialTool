<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  LayoutGrid,
  CalendarDays,
  CalendarRange,
  Package,
  Settings,
  Star,
  ShoppingCart,
  UsersRound,
} from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import ActionPlaner from '@/components/aktionen/ActionPlaner.vue'
import ActionShoppingList from '@/components/aktionen/ActionShoppingList.vue'
import { useRecentActions } from '@/composables/useRecentActions'
import {
  formatDateRange,
  getActionYear,
  MOCK_ACTIONS,
} from '@/lib/actionsData'
import {
  getActionColorConfig,
  getActionIconComponent,
} from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'

definePageMeta({
  hideMobileBottomNav: true,
  fixedMobileLayout: true,
})

const route = useRoute()
const router = useRouter()
const { recordActionVisit, isFavoriteAction, toggleFavoriteAction } = useRecentActions()

const actionId = computed(() => String(route.params.id || 'sommerlager-2027'))
// TODO(backend): Echte Aktionsdaten über API laden statt MOCK_ACTIONS-Fallback
const matchedAction = computed(() =>
  MOCK_ACTIONS.find(action => action.id === actionId.value),
)
const actionTitle = computed(() => matchedAction.value?.title ?? 'Sommerlager')
const actionDateRange = computed(() =>
  matchedAction.value
    ? `${formatDateRange(matchedAction.value)} ${getActionYear(matchedAction.value)}`
    : '14.–27. Mai 2027',
)
const actionIcon = computed(() => matchedAction.value?.icon ?? 'tent')
const actionColor = computed(() => matchedAction.value?.color ?? 'indigo')
const actionColorConfig = computed(() => getActionColorConfig(actionColor.value))

const currentActionShortcut = computed(() => ({
  id: actionId.value,
  title: actionTitle.value,
  url: `/actions/${actionId.value}`,
  dateRange: actionDateRange.value,
  icon: actionIcon.value,
  color: actionColor.value,
}))

const isCurrentFavorite = computed(() => isFavoriteAction(actionId.value))

function trackCurrentAction() {
  recordActionVisit(currentActionShortcut.value)
}

onMounted(() => {
  trackCurrentAction()
})

watch(actionId, (nextId, prevId) => {
  if (nextId !== prevId) {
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
    label: 'Helfende',
    value: 'helfende',
    icon: UsersRound,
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
        <span
          :class="cn(
            'flex size-6 shrink-0 items-center justify-center rounded-md md:size-8 md:rounded-lg',
            actionColorConfig.badgeClass,
          )"
          style="view-transition-name: action-hero-icon"
          aria-hidden="true"
        >
          <component
            :is="getActionIconComponent(actionIcon)"
            class="size-3.5 shrink-0 md:size-4"
          />
        </span>
      </template>

      <template #meta>
        <CalendarRange class="size-3.5 shrink-0" />
        <span>{{ actionDateRange }}</span>
      </template>

      <template #actions>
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
          :variant="isCurrentFavorite ? 'secondary' : 'outline'"
          size="icon-sm"
          class="hidden md:inline-flex"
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

        <Button
          variant="outline"
          size="sm"
          class="hidden md:inline-flex"
        >
          <Settings class="size-4" />
          Einstellungen
        </Button>
      </template>

      <!-- TODO(backend): Platzhalter-Inhalt für Übersicht durch echte Aktionsdaten ersetzen -->
      <!-- Übersicht -->
      <TabsContent value="overview" class="m-0 min-h-0 flex-1 overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:pt-4 md:pb-0">
        <div>
          Aktionsübersicht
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

      <!-- TODO(backend): Platzhalter-Inhalte für Materialliste, Helfende & Teilnehmende umsetzen -->
      <!-- Materialliste -->
      <TabsContent value="materiallist" class="m-0 min-h-0 flex-1 overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:pt-4 md:pb-0">
        <div>
          Materialliste
        </div>
      </TabsContent>

      <!-- Helfende -->
      <TabsContent value="helfende" class="m-0 min-h-0 flex-1 overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:pt-4 md:pb-0">
        <div>
          Helfende
        </div>
      </TabsContent>

      <!-- Teilnehmer -->
      <TabsContent value="teilnehmer" class="m-0 min-h-0 flex-1 overflow-y-auto pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:pt-4 md:pb-0">
        <div>
          Teilnehmer
        </div>
      </TabsContent>
    </PageHeader>
  </div>
</template>
