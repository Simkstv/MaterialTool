<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { Info, RefreshCw } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { materialGroupLogApi } from '@/services/materialGroupLogApi'
import { materialLogApi } from '@/services/materialLogApi'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import {
  type MaterialGroupLogContext,
  type MaterialGroupLogEntryRecord,
  createMaterialGroupLogSession,
  emptyMaterialGroupLogState,
  isMaterialLogRevisionConflict,
  mapComposerTypeToEntryType,
  materialLogErrorMessage,
  toGroupTimelineEntry,
} from '@/lib/materialGroupLogEntries'
import { isEntryPinned, type MaterialLogEntry } from './materialConfig'
import MaterialGroupAuditHistory from './MaterialGroupAuditHistory.vue'
import MaterialTimelineLog, { type AddLogEntryPayload } from './MaterialTimelineLog.vue'

const props = withDefaults(defineProps<{
  groupId: number
  refreshKey?: number
  showPinned?: boolean
  clickableSources?: boolean
}>(), {
  refreshKey: 0,
  showPinned: true,
  clickableSources: false,
})

const emit = defineEmits<{
  'update:pinned': [entries: MaterialLogEntry[]]
  'source-click': [materialId: number]
}>()

const { user, fullName, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()

const state = ref(emptyMaterialGroupLogState())
const mutationError = ref('')
const creating = ref(false)
const busyIds = ref<Set<string>>(new Set())
const timelineLogRef = ref<InstanceType<typeof MaterialTimelineLog> | null>(null)

const context = computed<MaterialGroupLogContext | null>(() => {
  const organizationId = activeOrganization.value?.id
  if (
    frontendOnly
    || !user.value.id
    || !organizationId
    || !props.groupId
    || !hasPermission('Material.view')
    || !hasPermission('Material.history')
    || !isModuleEnabled('materialGroups')
  ) {
    return null
  }
  return { userId: user.value.id, organizationId, groupId: props.groupId }
})

const contextKey = computed(() => (context.value ? JSON.stringify(context.value) : null))
const isBusy = computed(() => creating.value || busyIds.value.size > 0)

const session = createMaterialGroupLogSession(
  () => context.value,
  (scope, signal) => materialGroupLogApi.getFeed(scope.organizationId, scope.groupId, signal),
  (next) => { state.value = next },
)

const realtimeTarget = computed(() => {
  const ctx = context.value
  if (!ctx || !isValidRealtimeId(ctx.organizationId)) return null
  return { organizationId: ctx.organizationId }
})

useRealtimeEvents({
  target: realtimeTarget,
  onEvent(event) {
    const ctx = context.value
    if (!ctx) return
    if (
      (event.type === 'material.group.log.changed' && (!event.entityId || event.entityId === String(ctx.groupId)))
      || event.type === 'material.log.changed'
    ) {
      void session.load()
    }
  },
  onReconnect() {
    if (context.value) void session.load()
  },
})

const recordByTimelineId = computed(() => {
  const map = new Map<string, MaterialGroupLogEntryRecord>()
  for (const entry of state.value.entries) {
    map.set(entry.timelineId, entry)
  }
  return map
})

const timelineEntries = computed<MaterialLogEntry[]>(() =>
  state.value.entries.map(toGroupTimelineEntry),
)

const pinnedEntries = computed<MaterialLogEntry[]>(() =>
  timelineEntries.value.filter(isEntryPinned),
)

watch(pinnedEntries, (next) => {
  emit('update:pinned', next)
}, { immediate: true })

function handleSourceClick(entry: MaterialLogEntry) {
  const record = recordByTimelineId.value.get(entry.id)
  if (record?.sourceType === 'material' && record.materialId != null) {
    emit('source-click', record.materialId)
  }
}

const currentUserDisplayName = computed(() => fullName.value.trim())

function setBusy(timelineId: string, busy: boolean) {
  const next = new Set(busyIds.value)
  if (busy) next.add(timelineId)
  else next.delete(timelineId)
  busyIds.value = next
}

async function handleMutationError(error: unknown, fallback: string) {
  const message = materialLogErrorMessage(error, fallback)
  mutationError.value = message
  toast.error(message)
  if (isMaterialLogRevisionConflict(error)) {
    await session.reload()
  }
}

async function handleAddEntry(payload: AddLogEntryPayload) {
  const scope = context.value
  if (!scope || creating.value) return
  mutationError.value = ''
  creating.value = true
  try {
    await materialGroupLogApi.create(scope.organizationId, scope.groupId, {
      entryType: mapComposerTypeToEntryType(payload.type, payload.title),
      body: payload.text.trim(),
      isPinned: payload.type === 'damage',
    })
    if (payload.photoUrl) {
      toast.info('Hinweis: Foto-Anhänge werden im Gruppenlogbuch noch nicht serverseitig gespeichert.')
    }
    toast.success('Gruppen-Logbucheintrag gespeichert.')
    await session.reload()
  } catch (error) {
    await handleMutationError(error, 'Der Gruppen-Logbucheintrag konnte nicht gespeichert werden.')
  } finally {
    creating.value = false
  }
}

async function handleUpdateNote(payload: { id: string; text: string }) {
  const scope = context.value
  const record = recordByTimelineId.value.get(payload.id)
  if (!scope || !record || record.sourceType !== 'group' || busyIds.value.has(record.timelineId)) return
  mutationError.value = ''
  setBusy(record.timelineId, true)
  try {
    await materialGroupLogApi.update(scope.organizationId, scope.groupId, record.id, record.revision, {
      body: payload.text.trim(),
    })
    toast.success('Eintrag aktualisiert.')
    await session.reload()
  } catch (error) {
    await handleMutationError(error, 'Der Eintrag konnte nicht aktualisiert werden.')
  } finally {
    setBusy(record.timelineId, false)
  }
}

async function handleDeleteNote(entryId: string) {
  const scope = context.value
  const record = recordByTimelineId.value.get(entryId)
  if (!scope || !record || record.sourceType !== 'group' || busyIds.value.has(record.timelineId)) return
  mutationError.value = ''
  setBusy(record.timelineId, true)
  try {
    await materialGroupLogApi.remove(scope.organizationId, scope.groupId, record.id, record.revision)
    toast.success('Eintrag gelöscht.')
    await session.reload()
  } catch (error) {
    await handleMutationError(error, 'Der Eintrag konnte nicht gelöscht werden.')
  } finally {
    setBusy(record.timelineId, false)
  }
}

// Resolving or pinning a material entry from inside a group updates the real
// material_log_entries row so it immediately reflects on the single material too.
async function handleTogglePin(entry: MaterialLogEntry) {
  const scope = context.value
  const record = recordByTimelineId.value.get(entry.id)
  if (!scope || !record || busyIds.value.has(record.timelineId)) return
  mutationError.value = ''
  setBusy(record.timelineId, true)
  try {
    const flags = { isPinned: !record.isPinned }
    if (record.sourceType === 'material' && record.materialId != null) {
      await materialLogApi.updateFlags(scope.organizationId, record.materialId, record.id, record.revision, flags)
    } else {
      await materialGroupLogApi.updateFlags(scope.organizationId, scope.groupId, record.id, record.revision, flags)
    }
    await session.reload()
  } catch (error) {
    await handleMutationError(error, 'Die Markierung konnte nicht gespeichert werden.')
  } finally {
    setBusy(record.timelineId, false)
  }
}

async function handleResolveEntry(entry: MaterialLogEntry) {
  const scope = context.value
  const record = recordByTimelineId.value.get(entry.id)
  if (!scope || !record || busyIds.value.has(record.timelineId)) return
  mutationError.value = ''
  setBusy(record.timelineId, true)
  try {
    const flags = { isResolved: true, isPinned: false }
    if (record.sourceType === 'material' && record.materialId != null) {
      await materialLogApi.updateFlags(scope.organizationId, record.materialId, record.id, record.revision, flags)
      toast.success(`Problem bei „${record.materialName ?? 'Material'}“ als behoben markiert.`)
    } else {
      await materialGroupLogApi.updateFlags(scope.organizationId, scope.groupId, record.id, record.revision, flags)
      toast.success('Eintrag als erledigt markiert.')
    }
    await session.reload()
  } catch (error) {
    await handleMutationError(error, 'Der Eintrag konnte nicht als erledigt markiert werden.')
  } finally {
    setBusy(record.timelineId, false)
  }
}

let mounted = false
watch(contextKey, () => {
  mutationError.value = ''
  busyIds.value = new Set()
  creating.value = false
  timelineLogRef.value?.resetState()
  session.invalidate()
  if (mounted && context.value) void session.reload()
}, { flush: 'sync' })
watch(() => props.refreshKey, (next, prev) => {
  if (mounted && context.value && next !== prev) void session.reload()
})
onMounted(() => { mounted = true; if (context.value) void session.reload() })
onScopeDispose(() => { mounted = false; session.invalidate() })

defineExpose({
  togglePin: handleTogglePin,
  resolveEntry: handleResolveEntry,
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-col gap-3">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <h3 class="text-sm font-medium leading-5 text-muted-foreground">Logbuch</h3>
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Hinweis zum Logbuch"
              >
                <Info class="size-3.5" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" class="max-w-xs">
              Eigene Gruppennotizen bleiben nur in der Gruppe. Einträge von enthaltenen Einzelmaterialien erscheinen hier live – werden Probleme dort als behoben markiert, wird das auch beim Einzelmaterial übernommen.
            </TooltipContent>
          </Tooltip>
        </div>
        <Tooltip v-if="context">
          <TooltipTrigger as-child>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="text-muted-foreground hover:text-foreground"
              aria-label="Logbuch aktualisieren"
              :disabled="state.status === 'loading' || isBusy"
              @click="session.reload"
            >
              <RefreshCw class="size-3.5" :class="state.status === 'loading' ? 'animate-spin' : ''" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">
            Aktualisieren
          </TooltipContent>
        </Tooltip>
      </div>

      <p v-if="!context" class="text-sm text-muted-foreground">
        Du hast keine Berechtigung für das Gruppenlogbuch.
      </p>

      <template v-else>
        <p v-if="state.status === 'idle' || state.status === 'loading'" role="status" class="text-sm text-muted-foreground">
          Logbucheinträge werden geladen …
        </p>
        <p v-if="state.status === 'error'" role="alert" class="text-sm text-destructive">
          {{ state.error }}
        </p>
        <p v-if="mutationError" role="alert" class="text-sm text-destructive">
          {{ mutationError }}
        </p>

        <MaterialTimelineLog
          v-if="state.status === 'ready' || state.entries.length > 0"
          ref="timelineLogRef"
          :entries="timelineEntries"
          :current-user-name="currentUserDisplayName"
          :show-composer="true"
          :show-filters="false"
          :show-pinned="showPinned"
          :clickable-sources="clickableSources"
          composer-placeholder="Gruppennotiz schreiben …"
          empty-text="Noch keine Logbucheinträge in dieser Gruppe."
          @add-entry="handleAddEntry"
          @update-note="handleUpdateNote"
          @delete-note="handleDeleteNote"
          @toggle-pin="handleTogglePin"
          @resolve-entry="handleResolveEntry"
          @source-click="handleSourceClick"
        />
      </template>
    </div>

    <div v-if="context" class="border-t border-border pt-5">
      <MaterialGroupAuditHistory :group-id="groupId" :refresh-key="refreshKey" />
    </div>
  </div>
</template>
