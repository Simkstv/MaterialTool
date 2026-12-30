<!-- Deprecated: Automatische Änderungen sind jetzt direkt im einheitlichen MaterialGroupLiveLogbook.vue integriert. -->
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { ChevronDown, Info, RefreshCw } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { materialGroupApi } from '@/services/materialGroupApi'
import { createMaterialGroupHistorySession, emptyMaterialGroupHistory } from '@/lib/materialGroupHistory'
import MaterialTimelineLog from './MaterialTimelineLog.vue'

const props = withDefaults(defineProps<{
  groupId: number
  refreshKey?: number
}>(), {
  refreshKey: 0,
})

const { user, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()
const state = ref(emptyMaterialGroupHistory())
const context = computed(() => {
  const organizationId = activeOrganization.value?.id
  if (frontendOnly || !user.value.id || !organizationId || !props.groupId
    || !hasPermission('Material.view') || !hasPermission('Material.history')
    || !isModuleEnabled('materialGroups')) return null
  return { userId: user.value.id, organizationId, groupId: props.groupId }
})
const contextKey = computed(() => context.value ? JSON.stringify(context.value) : null)
const session = createMaterialGroupHistorySession(
  () => context.value,
  (scope, beforeId, signal) => materialGroupApi.getHistory(scope.organizationId, scope.groupId, beforeId, signal),
  next => { state.value = next },
)
const open = ref(false)
let mounted = false
watch(contextKey, () => {
  session.invalidate()
  if (mounted && context.value) void session.reload()
}, { flush: 'sync' })
watch(() => props.refreshKey, (next, prev) => {
  if (mounted && context.value && next !== prev) void session.reload()
})
onMounted(() => { mounted = true; if (context.value) void session.reload() })
onScopeDispose(() => { mounted = false; session.invalidate() })
</script>

<template>
  <Collapsible
    v-model:open="open"
    class="flex flex-col gap-3"
  >
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <CollapsibleTrigger as-child>
          <button
            type="button"
            class="group inline-flex items-center gap-1.5 rounded-sm text-sm font-medium leading-5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>Gruppenlogbuch</span>
            <ChevronDown
              class="size-3.5 transition-transform duration-200"
              :class="!open && '-rotate-90'"
            />
          </button>
        </CollapsibleTrigger>
        <Tooltip>
          <TooltipTrigger as-child>
            <button
              type="button"
              class="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Hinweis zum Gruppenlogbuch"
            >
              <Info class="size-3.5" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" class="max-w-xs">
            Automatischer Änderungsverlauf. Zeitangaben wie in der Datenbank gespeichert.
          </TooltipContent>
        </Tooltip>
      </div>
      <Tooltip v-if="context && open">
        <TooltipTrigger as-child>
          <Button
            variant="ghost"
            size="icon-sm"
            class="text-muted-foreground hover:text-foreground"
            aria-label="Gruppenlogbuch aktualisieren"
            :disabled="state.status === 'loading'"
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
    <CollapsibleContent class="flex flex-col gap-3">
      <p v-if="!context" class="text-sm text-muted-foreground">Du hast keine Berechtigung für das Gruppenlogbuch.</p>
      <template v-else>
        <p v-if="state.status === 'idle' || state.status === 'loading'" role="status" class="text-sm text-muted-foreground">Logbuch wird geladen …</p>
        <p v-if="state.status === 'error'" role="alert" class="text-sm text-destructive">{{ state.error }}</p>
        <MaterialTimelineLog
          v-if="state.status === 'ready' || state.entries.length"
          :entries="state.entries"
          current-user-name=""
          :show-composer="false"
          :show-filters="false"
          :show-pinned="false"
          audit-mode
          empty-text="Noch keine protokollierten Änderungen."
        />
        <Button v-if="state.nextBeforeId" variant="outline" size="sm" :disabled="state.status === 'loading'" @click="session.loadOlder">
          Ältere Einträge laden
        </Button>
      </template>
    </CollapsibleContent>
  </Collapsible>
</template>
