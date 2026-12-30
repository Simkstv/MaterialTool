<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Plus, Tent } from '@lucide/vue'
import { toast } from 'vue-sonner'
import ActionCard from '@/components/aktionen/ActionCard.vue'
import DashboardNewsCard, { type DashboardNewsItem, type DashboardNewsKind } from '@/components/dashboard/DashboardNewsCard.vue'
import DashboardStatsRow from '@/components/dashboard/DashboardStatsRow.vue'
import DashboardTodosCard, { type DashboardTodoItem } from '@/components/dashboard/DashboardTodosCard.vue'
import PastActionsStackCard from '@/components/dashboard/PastActionsStackCard.vue'
import PastActionsSwiperModal from '@/components/dashboard/PastActionsSwiperModal.vue'
import ShoppingQuickAccessButton from '@/components/navigation/ShoppingQuickAccessButton.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useActions } from '@/composables/useActions'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { getDurationDays, type ActionItem } from '@/lib/actionsData'
import { berlinCalendarDate } from '@/lib/format'

interface ApiDashboardTodoDto {
  id: string
  actionId: string
  actionTitle: string
  title: string
  done: boolean
  dueDate: string | null
  assignedUserId: string | null
  position: number
  revision: number
}

interface ApiDashboardNewsItemDto {
  id: string
  kind: DashboardNewsKind
  actor: string
  verb: string
  subject: string
  areaLabel: string
  createdAt: string
  to: string | null
}

interface ApiDashboardSummaryDto {
  todos: {
    totalCount: number
    doneCount: number
    openTodos: ApiDashboardTodoDto[]
  }
  news: ApiDashboardNewsItemDto[]
}

const router = useRouter()
const { user, activeOrganization, activeOrganizationId, frontendOnly } = useCurrentUser()
const { actionItems: liveActionItems } = useActions()

// Dev-only demo actions matching app/pages/actions/index.vue
const demoSeedActions = ref<ActionItem[]>([])
if (import.meta.dev && frontendOnly) {
  void import('@/mocks/actions').then(({ MOCK_ACTIONS }) => {
    demoSeedActions.value = MOCK_ACTIONS
  })
}

const sourceActions = computed<ActionItem[]>(() =>
  import.meta.dev && frontendOnly
    ? demoSeedActions.value
    : liveActionItems.value,
)

const todayIso = computed(() => {
  const d = berlinCalendarDate(new Date())
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
})

const upcomingActions = computed<ActionItem[]>(() =>
  sourceActions.value
    .filter(a => a.endDate >= todayIso.value)
    .sort((a, b) => a.startDate.localeCompare(b.startDate)),
)

const displayedUpcoming = computed<ActionItem[]>(() =>
  upcomingActions.value.slice(0, 2),
)

const pastActions = computed<ActionItem[]>(() =>
  sourceActions.value
    .filter(a => a.endDate < todayIso.value)
    .sort((a, b) => b.startDate.localeCompare(a.startDate)),
)

const totalPastDays = computed(() =>
  pastActions.value.reduce((sum, a) => sum + getDurationDays(a), 0),
)

const firstUpcoming = computed(() => upcomingActions.value[0] ?? null)

const daysUntilNext = computed(() => {
  if (!firstUpcoming.value) return null
  const todayMs = berlinCalendarDate(new Date()).getTime()
  const [y, m, d] = firstUpcoming.value.startDate.split('-').map(Number)
  const startMs = Date.UTC(y ?? 2027, (m ?? 1) - 1, d ?? 1)
  return Math.max(0, Math.round((startMs - todayMs) / 86_400_000))
})

const nextActionValue = computed(() => {
  if (!firstUpcoming.value || daysUntilNext.value === null) return 'Keine'
  if (daysUntilNext.value === 0) return 'Heute'
  if (daysUntilNext.value === 1) return 'Morgen'
  return `in ${daysUntilNext.value} Tg.`
})

const nextActionSub = computed(() =>
  firstUpcoming.value ? firstUpcoming.value.title : 'aktuell nichts geplant',
)

const greetingTitle = computed(() => {
  const first = user.value.firstName?.trim()
  return first ? `Gut Pfad, ${first}` : 'Gut Pfad!'
})

const formattedDateMeta = computed(() => {
  const formatted = new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date())
  return activeOrganization.value?.name
    ? `${formatted} · ${activeOrganization.value.name}`
    : formatted
})

function formatShortDueDate(isoDate: string | null): string | null {
  if (!isoDate) return null
  const [y, m, d] = isoDate.split('-').map(Number)
  if (!y || !m || !d) return null
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: 'short',
    timeZone: 'Europe/Berlin',
  }).format(new Date(Date.UTC(y, m - 1, d, 12)))
}

function formatRelativeTime(isoDateTime: string): string {
  const ts = Date.parse(isoDateTime)
  if (Number.isNaN(ts)) return ''
  const diffMinutes = Math.max(0, Math.floor((Date.now() - ts) / 60_000))
  if (diffMinutes < 1) return 'Gerade eben'
  if (diffMinutes < 60) return `${diffMinutes} Min.`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} Std.`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return 'Gestern'
  if (diffDays < 7) return `${diffDays} Tg.`
  const diffWeeks = Math.floor(diffDays / 7)
  return `${diffWeeks} Wo.`
}

// Live backend summary (action_tasks + audit_logs)
const liveTodosTotal = ref(0)
const liveTodosDone = ref(0)
const liveTodoRows = ref<ApiDashboardTodoDto[]>([])
const liveNewsRows = ref<ApiDashboardNewsItemDto[]>([])

async function loadDashboardSummary() {
  if (frontendOnly) return
  const orgId = activeOrganizationId.value
  if (!orgId) {
    liveTodosTotal.value = 0
    liveTodosDone.value = 0
    liveTodoRows.value = []
    liveNewsRows.value = []
    return
  }

  try {
    const data = await $fetch<ApiDashboardSummaryDto>(
      `/api/organizations/${orgId}/dashboard/summary`,
    )
    liveTodosTotal.value = data.todos.totalCount
    liveTodosDone.value = data.todos.doneCount
    liveTodoRows.value = data.todos.openTodos
    liveNewsRows.value = data.news
  }
  catch {
    liveTodosTotal.value = 0
    liveTodosDone.value = 0
    liveTodoRows.value = []
    liveNewsRows.value = []
  }
}

watch(
  activeOrganizationId,
  () => {
    void loadDashboardSummary()
  },
  { immediate: true },
)

const isDevDemo = import.meta.dev && frontendOnly

// Dev/frontendOnly preview examples (live mode renders real DB data or clean empty states).
const demoTodos = ref<DashboardTodoItem[]>(
  isDevDemo
    ? [
        {
          id: 'dash-todo-1',
          actionId: 'winterlager-2027',
          actionTitle: 'Winterlager 2027',
          title: 'Feuerholz & Zeltplatz abklären',
          done: false,
          dueDate: '05. Jan',
          targetLabel: 'Öffnen',
        },
        {
          id: 'dash-todo-2',
          actionId: 'leiterrunde',
          actionTitle: 'Leiterrunde',
          title: 'Essen geplant',
          done: false,
          dueDate: '08. Jan',
          targetLabel: 'Einkaufsliste',
          targetTab: 'shoppinglist',
        },
        {
          id: 'dash-todo-3',
          actionId: 'winterlager-2027',
          actionTitle: 'Winterlager 2027',
          title: 'Material geplant',
          done: false,
          dueDate: '20. Jan',
          targetLabel: 'Materialliste',
          targetTab: 'materiallist',
        },
        {
          id: 'dash-todo-done-1',
          actionId: 'leiterrunde',
          actionTitle: 'Leiterrunde',
          title: 'Ort reserviert',
          done: true,
        },
        {
          id: 'dash-todo-done-2',
          actionId: 'winterlager-2027',
          actionTitle: 'Winterlager 2027',
          title: 'Anmeldung gestartet',
          done: true,
        },
      ]
    : [],
)

const demoNews = computed<DashboardNewsItem[]>(() =>
  isDevDemo
    ? [
        {
          id: 'news-1',
          kind: 'recipe',
          actor: 'Anna',
          verb: 'hat ein Rezept angelegt:',
          subject: 'Rotes Linsen-Dal',
          areaLabel: 'Kochbuch',
          timeLabel: '2 Std.',
          to: '/cookbook',
        },
        {
          id: 'news-2',
          kind: 'material',
          actor: 'Lukas',
          verb: 'hat die Packliste ergänzt:',
          subject: 'Winterlager 2027',
          areaLabel: 'Material',
          timeLabel: 'Gestern',
          to: '/material',
        },
        {
          id: 'news-3',
          kind: 'action',
          actor: 'Miriam',
          verb: 'hat eine Aktion erstellt:',
          subject: 'Tagesaktion Orientierung',
          areaLabel: 'Aktionen',
          timeLabel: '2 Tg.',
          to: '/actions',
        },
        {
          id: 'news-4',
          kind: 'signup',
          actor: 'Tim',
          verb: 'hat sich angemeldet:',
          subject: 'Leiterrunde',
          areaLabel: 'Anmeldung',
          timeLabel: '4 Tg.',
          to: '/actions',
        },
        {
          id: 'news-5',
          kind: 'todo',
          actor: 'Ben',
          verb: 'hat ein To-Do erledigt:',
          subject: 'Bus anfragen',
          areaLabel: 'To-Do',
          timeLabel: '1 Wo.',
          to: '/actions',
        },
        {
          id: 'news-6',
          kind: 'action',
          actor: 'Clara',
          verb: 'hat einen Termin angepasst:',
          subject: 'Pfingstlager',
          areaLabel: 'Aktionen',
          timeLabel: '1 Wo.',
          to: '/actions',
        },
        {
          id: 'news-7',
          kind: 'material',
          actor: 'Jonas',
          verb: 'hat ein Zelt als repariert markiert',
          subject: '',
          areaLabel: 'Material',
          timeLabel: '2 Wo.',
          to: '/material',
        },
      ]
    : [],
)

const displayedTodos = computed<DashboardTodoItem[]>(() =>
  isDevDemo
    ? demoTodos.value
    : liveTodoRows.value.map(t => ({
        id: t.id,
        actionId: t.actionId,
        actionTitle: t.actionTitle,
        title: t.title,
        done: t.done,
        dueDate: formatShortDueDate(t.dueDate),
        targetLabel: 'Öffnen',
      })),
)

const displayedTodosTotal = computed(() =>
  isDevDemo ? demoTodos.value.length : liveTodosTotal.value,
)

const displayedTodosDone = computed(() =>
  isDevDemo ? demoTodos.value.filter(t => t.done).length : liveTodosDone.value,
)

const displayedNews = computed<DashboardNewsItem[]>(() =>
  isDevDemo
    ? demoNews.value
    : liveNewsRows.value.map(n => ({
        id: n.id,
        kind: n.kind,
        actor: n.actor,
        verb: n.verb,
        subject: n.subject,
        areaLabel: n.areaLabel,
        timeLabel: formatRelativeTime(n.createdAt),
        to: n.to ?? undefined,
      })),
)

async function handleToggleTodo(payload: { id: string, done: boolean }) {
  if (isDevDemo) {
    const item = demoTodos.value.find(t => t.id === payload.id)
    if (item) {
      item.done = payload.done
    }
    return
  }

  const orgId = activeOrganizationId.value
  const target = liveTodoRows.value.find(t => t.id === payload.id)
  if (!orgId || !target) return

  try {
    await $fetch(`/api/organizations/${orgId}/actions/${target.actionId}/tasks/${target.id}`, {
      method: 'PUT',
      body: {
        title: target.title,
        isDone: payload.done,
        dueDate: target.dueDate,
        assignedUserId: target.assignedUserId,
        position: target.position,
        revision: target.revision,
      },
    })
    await loadDashboardSummary()
  }
  catch {
    toast.error('Aufgabe konnte nicht aktualisiert werden.')
  }
}

const isPastModalOpen = ref(false)

function openAction(id: string) {
  isPastModalOpen.value = false
  void router.push(`/actions/${id}`)
}
</script>

<template>
  <div class="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
    <!-- Calm greeting header with generous top whitespace (no redundant CTA button) -->
    <header class="flex shrink-0 flex-col gap-1 pt-4 pb-2 md:pt-8 md:pb-3">
      <h1 class="text-2xl font-semibold leading-8 tracking-tight text-foreground md:text-[28px] md:leading-9">
        {{ greetingTitle }}
      </h1>
      <p class="text-sm leading-5 text-muted-foreground">
        {{ formattedDateMeta }}
      </p>
    </header>

    <!-- Row 1: 3-column personal stats with real mini visualizations -->
      <DashboardStatsRow
        :past-actions="pastActions"
        :upcoming-actions="upcomingActions"
        :total-past-days="totalPastDays"
        :next-action-value="nextActionValue"
        :next-action-sub="nextActionSub"
        :days-until-next="daysUntilNext"
      />

      <!-- Row 2: Exact 3-column one-pager grid (16px padding/gaps everywhere, zero scroll on desktop) -->
      <div class="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-3 lg:items-stretch">
        <!-- Left (Cols 1-2): 2 ActionCards (top) + Vergangene Aktionen & Offene To-Dos (bottom) -->
        <div class="flex min-h-0 min-w-0 flex-col gap-4 lg:col-span-2">
          <!-- Section: Deine Aktionen (only section besides Neuigkeiten with an external header) -->
          <section class="flex shrink-0 flex-col gap-3">
            <div class="flex h-7 shrink-0 items-center gap-2">
              <h2 class="text-sm font-medium leading-5 text-muted-foreground">
                Deine Aktionen
              </h2>
              <Badge variant="secondary" size="sm" class="tabular-nums">
                {{ upcomingActions.length }} anstehend
              </Badge>
            </div>

            <!-- 2 upcoming actions (strict native 1.68:1 aspect ratio, 16px grid gap) -->
            <div
              v-if="displayedUpcoming.length >= 2"
              class="grid w-full grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <ActionCard
                v-for="action in displayedUpcoming"
                :key="action.id"
                :action="action"
              />
            </div>

            <!-- 1 upcoming action (native 1.68:1 card + matching dashed placeholder) -->
            <div
              v-else-if="displayedUpcoming.length === 1 && displayedUpcoming[0]"
              class="grid w-full grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <ActionCard
                :action="displayedUpcoming[0]"
              />

              <button
                type="button"
                class="flex min-h-[168px] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background px-5 py-6 text-center transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:aspect-[1.68/1]"
                @click="router.push('/actions')"
              >
                <span class="flex size-9 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                  <Plus class="size-4" />
                </span>
                <span class="text-sm font-medium text-foreground">
                  Weitere Aktion planen
                </span>
                <span class="text-xs text-muted-foreground">
                  Klicken, um eine neue Aktion anzulegen
                </span>
              </button>
            </div>

            <!-- 0 upcoming actions -->
            <div
              v-else
              class="flex min-h-[200px] flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-border px-6 py-8 text-center"
            >
              <span class="flex size-10 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                <Tent class="size-5" />
              </span>
              <h3 class="text-sm font-semibold text-foreground">
                Gerade stehen keine Aktionen an
              </h3>
              <p class="max-w-sm text-xs leading-5 text-muted-foreground">
                Sobald eine Aktion geplant wird, an der du teilnimmst, erscheint sie hier als Karte.
              </p>
              <Button
                size="sm"
                class="mt-0.5"
                @click="router.push('/actions')"
              >
                <Plus class="size-4" />
                Neue Aktion erstellen
              </Button>
            </div>
          </section>

          <!-- Bottom Row (Cols 1-2): Vergangene Aktionen (left) + Neuigkeiten (middle) -->
          <div class="grid min-h-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
            <PastActionsStackCard
              :actions="pastActions"
              @open="isPastModalOpen = true"
            />

            <DashboardNewsCard
              :items="displayedNews"
            />
          </div>
        </div>

        <!-- Right (Col 3): Full-height Offene To-Dos column (matching external header baseline) -->
        <div class="flex min-h-0 min-w-0 flex-col gap-3">
          <div class="flex h-7 shrink-0 items-center gap-2">
            <h2 class="text-sm font-medium leading-5 text-muted-foreground">
              Offene To-Dos
            </h2>
            <Badge
              v-if="displayedTodosTotal > 0"
              variant="secondary"
              size="sm"
              class="tabular-nums"
            >
              {{ Math.max(0, displayedTodosTotal - displayedTodosDone) }} offen
            </Badge>
          </div>

          <DashboardTodosCard
            :todos="displayedTodos"
            :total-count="displayedTodosTotal"
            :done-count="displayedTodosDone"
            class="min-h-0 flex-1"
            @toggle="handleToggleTodo"
          />
        </div>
      </div>
    </div>

  <PastActionsSwiperModal
    v-model:open="isPastModalOpen"
    :actions="pastActions"
    @open-action="openAction"
  />

  <ShoppingQuickAccessButton />
</template>
