<!-- Deprecated: Automatische Änderungen sind jetzt direkt im einheitlichen MaterialLiveLogbook.vue integriert. -->
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { materialApi } from '@/services/materialApi'
import { createMaterialHistorySession, emptyMaterialHistory } from '@/lib/materialHistory'
import MaterialTimelineLog from './MaterialTimelineLog.vue'

const props = defineProps<{ materialId: number }>()
const { user, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()
const state = ref(emptyMaterialHistory())
const context = computed(() => {
  const organizationId = activeOrganization.value?.id
  if (frontendOnly || !user.value.id || !organizationId || !props.materialId
    || !hasPermission('Material.view') || !hasPermission('Material.history') || !isModuleEnabled('material')) return null
  return { userId: user.value.id, organizationId, materialId: props.materialId }
})
const contextKey = computed(() => context.value ? JSON.stringify(context.value) : null)
const session = createMaterialHistorySession(() => context.value,
  (scope, beforeId, signal) => materialApi.getHistory(scope.organizationId, scope.materialId, beforeId, signal),
  next => { state.value = next })
let mounted = false
watch(contextKey, () => {
  session.invalidate()
  if (mounted && context.value) void session.reload()
}, { flush: 'sync' })
onMounted(() => { mounted = true; if (context.value) void session.reload() })
onScopeDispose(() => { mounted = false; session.invalidate() })
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-sm font-medium leading-5 text-muted-foreground">Logbuch</h3>
      <Button v-if="context" variant="outline" size="sm" :disabled="state.status === 'loading'" @click="session.reload">
        Aktualisieren
      </Button>
    </div>
    <p v-if="!context" class="text-sm text-muted-foreground">Du hast keine Berechtigung für das Materiallogbuch.</p>
    <template v-else>
      <p class="text-xs text-muted-foreground">Automatischer Änderungsverlauf. Zeitangaben wie in der Datenbank gespeichert.</p>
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
  </div>
</template>
