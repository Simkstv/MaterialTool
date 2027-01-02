<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useIntervalFn, useNow } from '@vueuse/core'
import { RefreshCw } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TableBody, TableCell, TableRow } from '@/components/ui/table'
import { accessActivityLabel } from '@/lib/auditLabels'
import { formatDateDe } from '@/lib/format'
import { organizationAccessApi, type AccessActivity, type AccessHistoryItem, type AccessPage } from '@/services/organizationAccessApi'

/** Zugriffe von Tool-Admins auf diese Organisation. Beim Organisationswechsel über `:key` neu aufbauen. */
const props = defineProps<{ organizationId: string }>()
const { frontendOnly } = useCurrentUser()
const now = useNow({ scheduler: update => useIntervalFn(update, 30_000) })

const columns = [
  { key: 'start', label: 'Beginn', colClass: 'w-40' },
  { key: 'person', label: 'Person', colClass: 'w-44' },
  { key: 'reason', label: 'Grund', colClass: 'w-72' },
  { key: 'status', label: 'Status', colClass: 'w-44' },
  { key: 'activities', label: 'Aktivitäten', colClass: 'w-36' },
]

function usePages<T>(
  fetchPage: (beforeId: string | undefined, signal: AbortSignal) => Promise<AccessPage<T>>,
  fallback: string,
  onDenied: (message: string) => void = () => {},
) {
  const state = reactive({ cursor: null as string | null, loading: false, error: '' })
  const rows = ref<T[]>([]) as { value: T[] }
  let controller: AbortController | undefined

  function clear() {
    controller?.abort()
    controller = undefined
    rows.value = []
    Object.assign(state, { cursor: null, loading: false, error: '' })
  }

  async function load(append = false) {
    if (!append) clear()
    controller?.abort()
    const current = controller = new AbortController()
    state.loading = true
    state.error = ''
    try {
      const page = await fetchPage(append ? state.cursor ?? undefined : undefined, current.signal)
      if (controller !== current) return
      rows.value = append ? [...rows.value, ...page.items] : page.items
      state.cursor = page.nextCursor
    }
    catch (e) {
      if (controller !== current) return
      const failure = e as { statusCode?: number, data?: { detail?: unknown } } | null
      const message = typeof failure?.data?.detail === 'string' ? failure.data.detail : fallback
      // Nach einer abgelehnten Anfrage bleiben keine Daten stehen.
      if (failure?.statusCode === 401 || failure?.statusCode === 403) {
        clear()
        onDenied(message)
      }
      state.error = message
    }
    finally {
      if (controller === current) state.loading = false
    }
  }

  return { state, rows, clear, load }
}

const history = usePages<AccessHistoryItem>(
  (beforeId, signal) => organizationAccessApi.history(props.organizationId, beforeId, signal),
  'Die Zugriffe konnten nicht geladen werden.',
)
const grants = computed(() => history.rows.value)

const selected = ref<AccessHistoryItem | null>(null)
const activitiesOpen = ref(false)
const activities = usePages<AccessActivity>(
  (beforeId, signal) => organizationAccessApi.activities(props.organizationId, selected.value?.id ?? '', beforeId, signal),
  'Die Aktivitäten konnten nicht geladen werden.',
  (message) => {
    activitiesOpen.value = false
    history.clear()
    history.state.error = message
  },
)
const activityRows = computed(() => activities.rows.value)

function showActivities(grant: AccessHistoryItem) {
  selected.value = grant
  activitiesOpen.value = true
  void activities.load()
}

const dateTime = (value: string) => formatDateDe(value, {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

function status(grant: AccessHistoryItem) {
  if (grant.endedAt) return { label: 'Beendet', variant: 'secondary' as const, time: dateTime(grant.endedAt) }
  return Date.parse(grant.expiresAt) > now.value.getTime()
    ? { label: 'Läuft', variant: 'default' as const, time: `bis ${dateTime(grant.expiresAt)}` }
    : { label: 'Abgelaufen', variant: 'outline' as const, time: dateTime(grant.expiresAt) }
}

watch(activitiesOpen, (open) => { if (!open) activities.clear() })
onMounted(() => { if (!frontendOnly) void history.load() })
onBeforeUnmount(() => { history.clear(); activities.clear() })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-4 py-4">
    <p v-if="frontendOnly" role="status" class="text-sm text-muted-foreground">Die Zugriffe benötigen eine Backend-Verbindung.</p>
    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-muted-foreground">Zugriffe von Tool-Admins, die kein Mitglied eurer Organisation sind. Einträge werden nach 12 Monaten gelöscht.</p>
        <Button variant="outline" :disabled="history.state.loading" @click="history.load()">
          <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
        </Button>
      </div>

      <DataTable :columns="columns" :empty="!grants.length" table-class="min-w-[60rem]">
        <template #empty>
          <p v-if="history.state.loading" class="p-6 text-center text-sm text-muted-foreground" role="status">Zugriffe werden geladen …</p>
          <div v-else-if="history.state.error" role="alert">
            <EmptyState compact title="Das hat nicht geklappt" :description="history.state.error" action-label="Erneut versuchen" @action="history.load()" />
          </div>
          <EmptyState v-else compact title="Noch keine Zugriffe" description="Hier siehst du, wer wann und warum auf eure Organisation zugegriffen hat." />
        </template>
        <TableBody>
          <TableRow v-for="grant in grants" :key="grant.id" class="h-14">
            <TableCell class="whitespace-normal">{{ dateTime(grant.createdAt) }}</TableCell>
            <TableCell class="break-words whitespace-normal">{{ grant.personName }}</TableCell>
            <TableCell class="break-words whitespace-normal">{{ grant.reason }}</TableCell>
            <TableCell class="whitespace-normal">
              <div class="flex flex-col gap-1">
                <Badge size="sm" :variant="status(grant).variant">{{ status(grant).label }}</Badge>
                <span class="text-xs text-muted-foreground">{{ status(grant).time }}</span>
              </div>
            </TableCell>
            <TableCell>
              <Button
                size="sm"
                variant="outline"
                :aria-label="`${grant.activityCount} ${grant.activityCount === 1 ? 'Aktivität' : 'Aktivitäten'} von ${grant.personName} ab ${dateTime(grant.createdAt)} anzeigen`"
                @click="showActivities(grant)"
              >
                {{ grant.activityCount }} anzeigen
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </DataTable>

      <div v-if="grants.length" class="flex flex-wrap items-center justify-between gap-2">
        <p v-if="history.state.error" role="alert" class="text-sm text-destructive">{{ history.state.error }}</p>
        <p v-else role="status" class="text-sm text-muted-foreground">{{ grants.length }} {{ grants.length === 1 ? 'Zugriff' : 'Zugriffe' }} geladen{{ history.state.loading ? ' · Wird geladen …' : '' }}</p>
        <Button v-if="history.state.cursor" variant="outline" :disabled="history.state.loading" @click="history.load(true)">Weitere 50 laden</Button>
      </div>
    </template>

    <AppModal v-model:open="activitiesOpen" title="Aktivitäten" :show-footer="false" size="lg">
      <div class="flex flex-col gap-4">
        <dl v-if="selected" class="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt class="text-muted-foreground">Person</dt><dd class="break-words">{{ selected.personName }}</dd></div>
          <div><dt class="text-muted-foreground">Beginn</dt><dd>{{ dateTime(selected.createdAt) }}</dd></div>
          <div class="sm:col-span-2"><dt class="text-muted-foreground">Grund</dt><dd class="break-words">{{ selected.reason }}</dd></div>
        </dl>

        <template v-if="activityRows.length">
          <p class="text-xs text-muted-foreground">Neueste zuerst. Auch abgelehnte Versuche stehen hier.</p>
          <ul class="flex flex-col gap-3">
            <li v-for="activity in activityRows" :key="activity.id" class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
              <span class="min-w-0 break-words">{{ accessActivityLabel(activity) }}{{ activity.targetId ? ` · Nr. ${activity.targetId}` : '' }}</span>
              <time :datetime="activity.createdAt" class="text-muted-foreground">{{ dateTime(activity.createdAt) }}</time>
            </li>
          </ul>
        </template>

        <p v-if="activities.state.loading" role="status" class="text-sm text-muted-foreground">Aktivitäten werden geladen …</p>
        <div v-else-if="activities.state.error" class="flex flex-wrap items-center justify-between gap-2">
          <p role="alert" class="text-sm text-destructive">{{ activities.state.error }}</p>
          <Button variant="outline" @click="activities.load(activityRows.length > 0)">Erneut versuchen</Button>
        </div>
        <p v-else-if="!activityRows.length" role="status" class="text-sm text-muted-foreground">Keine Aktivitäten vorhanden.</p>
        <Button v-else-if="activities.state.cursor" variant="outline" class="self-start" @click="activities.load(true)">Weitere 50 laden</Button>
      </div>
    </AppModal>
  </div>
</template>
