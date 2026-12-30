<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { ChevronRight, RefreshCw } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { materialGroupApi } from '@/services/materialGroupApi'
import type { GroupCatalogItem } from '@/lib/materialGroups'
import {
  createGroupBookingsReadSession,
  emptyGroupBookingsState,
  formatBookingDateRange,
  formatBookingMinutes,
  type MaterialGroupBookingsSnapshot,
} from '@/lib/materialGroupBookings'

const props = defineProps<{
  groupId: number
  refreshKey?: number
  catalogLookup: ReadonlyMap<number, GroupCatalogItem>
}>()

const emit = defineEmits<{
  loaded: [snapshot: MaterialGroupBookingsSnapshot | null]
}>()

const { user, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()

const context = computed(() => {
  const organizationId = activeOrganization.value?.id
  if (
    frontendOnly
    || !user.value.id
    || !organizationId
    || !props.groupId
    || !hasPermission('Material.view')
    || !isModuleEnabled('materialGroups')
  ) return null
  return { userId: user.value.id, organizationId, groupId: props.groupId }
})

const contextKey = computed(() => context.value ? JSON.stringify(context.value) : null)
const state = ref(emptyGroupBookingsState())

const session = createGroupBookingsReadSession(
  () => context.value,
  (organizationId, groupId, signal) => materialGroupApi.getBookings(organizationId, groupId, signal),
  (next) => {
    state.value = next
    emit('loaded', next.status === 'ready' ? next.snapshot : null)
  },
)

let mounted = false
watch(contextKey, () => {
  session.invalidate()
  if (mounted && context.value) void session.load()
}, { flush: 'sync' })

watch(() => props.refreshKey, () => {
  if (mounted && context.value) void session.load()
})

onMounted(() => {
  mounted = true
  if (context.value) void session.load()
})

onScopeDispose(() => {
  mounted = false
  session.invalidate()
})

const realtimeTarget = computed(() =>
  mounted && context.value && isModuleEnabled('actions')
    ? { organizationId: context.value.organizationId }
    : null,
)

useRealtimeEvents({
  target: realtimeTarget,
  ignoreSelf: false,
  onEvent(event) {
    if (
      event.type === 'action.created'
      || event.type === 'action.updated'
      || event.type === 'action.archived'
      || event.type === 'action.material.changed'
      || event.type === 'planner.block.created'
      || event.type === 'planner.block.updated'
      || event.type === 'planner.block.moved'
      || event.type === 'planner.block.archived'
      || event.type === 'material.group.changed'
      || event.type === 'material.changed'
    ) {
      if (mounted && context.value) void session.load()
    }
  },
  onReconnect() {
    if (mounted && context.value) void session.load()
  },
})

const snapshot = computed(() => state.value.snapshot)
const canOpenActions = computed(() => hasPermission('Actions.view') && isModuleEnabled('actions'))

const itemBookingsWithEntries = computed(() => {
  const current = snapshot.value
  if (!current) return []
  return current.itemAvailability
    .filter(item => item.bookings.length > 0)
    .map(item => ({
      ...item,
      name: props.catalogLookup.get(item.materialId)?.name ?? `Material #${item.materialId}`,
    }))
})

const hasAnyBookings = computed(() =>
  Boolean(snapshot.value?.groupBookings.length || itemBookingsWithEntries.value.length),
)
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <h3 class="text-sm font-medium leading-5 text-muted-foreground">
          Geplante Buchungen
        </h3>
        <span
          v-if="snapshot?.groupBookings.length"
          class="text-xs font-medium text-muted-foreground tabular-nums"
        >
          {{ snapshot.groupBookings.length }} geplant
        </span>
      </div>
      <Tooltip v-if="context">
        <TooltipTrigger as-child>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground hover:text-foreground"
            aria-label="Buchungen aktualisieren"
            :disabled="state.status === 'loading'"
            @click="session.load()"
          >
            <RefreshCw class="size-3.5" :class="state.status === 'loading' ? 'animate-spin' : ''" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="left">
          <template v-if="snapshot">
            Aktualisieren ({{ formatBookingDateRange(snapshot.startDate, snapshot.endDate) }})
          </template>
          <template v-else>
            Aktualisieren
          </template>
        </TooltipContent>
      </Tooltip>
    </div>

    <p
      v-if="state.status === 'idle' || state.status === 'loading'"
      role="status"
      class="text-sm text-muted-foreground"
    >
      Buchungen werden geladen …
    </p>

    <div
      v-else-if="state.status === 'error'"
      role="alert"
      class="flex flex-wrap items-center gap-3"
    >
      <p class="text-sm text-destructive">
        {{ state.error }}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        @click="session.load()"
      >
        Erneut versuchen
      </Button>
    </div>

    <template v-else-if="snapshot">
      <p
        v-if="!snapshot.actionsAvailable"
        class="text-sm text-muted-foreground"
      >
        Das Aktionsmodul ist für diese Organisation nicht verfügbar. Es wird nur der aktuelle Lagerbestand berücksichtigt.
      </p>

      <p
        v-else-if="!hasAnyBookings"
        class="text-sm text-muted-foreground"
      >
        Aktuell keine geplanten Buchungen für diese Gruppe.
      </p>

      <div v-else class="flex flex-col gap-4">
        <div v-if="snapshot.groupBookings.length" class="flex flex-col">
          <div
            v-for="(booking, idx) in snapshot.groupBookings"
            :key="`${booking.actionId}-${booking.startDate}-${booking.endDate}`"
            class="relative flex items-stretch gap-3"
          >
            <div
              class="relative flex w-4 shrink-0 justify-center"
              aria-hidden="true"
            >
              <span
                class="absolute w-px bg-border"
                :class="[
                  idx === 0 ? 'top-4' : 'top-0',
                  idx === snapshot.groupBookings.length - 1
                    ? 'bottom-[calc(100%-1rem)]'
                    : 'bottom-0',
                ]"
              />
              <span class="relative z-10 mt-3.5 size-2.5 shrink-0 rounded-full border-2 border-background bg-primary ring-1 ring-border" />
            </div>

            <NuxtLink
              v-if="canOpenActions"
              :to="`/actions/${encodeURIComponent(booking.actionId)}`"
              class="group mb-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span class="w-36 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                {{ formatBookingDateRange(booking.startDate, booking.endDate) }}
              </span>
              <span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                {{ booking.actionTitle }}
              </span>
              <Badge
                v-if="booking.quantity > 1"
                variant="secondary"
                size="sm"
                class="shrink-0 tabular-nums"
              >
                {{ booking.quantity }}×
              </Badge>
              <ChevronRight class="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </NuxtLink>
            <div
              v-else
              class="mb-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2.5 py-2 text-left"
            >
              <span class="w-36 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                {{ formatBookingDateRange(booking.startDate, booking.endDate) }}
              </span>
              <span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                {{ booking.actionTitle }}
              </span>
              <Badge
                v-if="booking.quantity > 1"
                variant="secondary"
                size="sm"
                class="shrink-0 tabular-nums"
              >
                {{ booking.quantity }}×
              </Badge>
            </div>
          </div>
        </div>

        <div v-if="itemBookingsWithEntries.length" class="flex flex-col gap-2">
          <h4 class="text-xs font-semibold uppercase text-muted-foreground">
            Buchungen enthaltener Materialien
          </h4>
          <div class="divide-y rounded-lg border border-border">
            <div
              v-for="item in itemBookingsWithEntries"
              :key="item.materialId"
              class="flex flex-col gap-1.5 px-3 py-2.5"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="min-w-0 break-words text-sm font-medium text-foreground">
                  {{ item.name }}
                </p>
                <div class="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span class="text-muted-foreground">
                    Spitze gebucht: {{ item.bookedQuantity }} / {{ item.stock }} · Frei: {{ item.availableQuantity }}
                  </span>
                  <Badge v-if="item.isShortage" variant="secondary">
                    Engpass (Soll {{ item.requiredAmount }})
                  </Badge>
                </div>
              </div>
              <ul class="flex flex-col gap-1 pl-1 text-xs text-muted-foreground">
                <li
                  v-for="(booking, idx) in item.bookings"
                  :key="`${item.materialId}-${booking.source}-${booking.actionId}-${booking.blockId ?? idx}`"
                  class="flex flex-wrap items-center gap-x-2 gap-y-0.5"
                >
                  <span class="font-medium text-foreground">{{ booking.quantity }} Stk.</span>
                  <span>
                    <template v-if="booking.source === 'planner'">
                      Planer „{{ booking.blockTitle ?? 'Block' }}“ ({{ booking.actionTitle }})
                    </template>
                    <template v-else-if="booking.source === 'action_group'">
                      Gruppe „{{ booking.sourceGroupName ?? 'Gruppe' }}“ ({{ booking.actionTitle }})
                    </template>
                    <template v-else>
                      Aktion „{{ booking.actionTitle }}“
                    </template>
                  </span>
                  <span>
                    · {{ formatBookingDateRange(booking.startDate, booking.endDate) }}
                    <template v-if="formatBookingMinutes(booking.startMinutes, booking.endMinutes)">
                      · {{ formatBookingMinutes(booking.startMinutes, booking.endMinutes) }}
                    </template>
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
