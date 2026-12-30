<script setup lang="ts">
import { computed, onBeforeUnmount, watch, ref } from 'vue'
import { Input } from '@/components/ui/input'
import { masterLocationApi } from '@/services/masterLocationApi'

const props = defineProps<{ id: string; active: boolean; disabled?: boolean }>()
const value = defineModel<string>({ required: true })
const { user, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()
const context = computed(() => props.active && !frontendOnly && activeOrganization.value
  && hasPermission('Material.view') && isModuleEnabled('material')
  ? JSON.stringify([user.value.id, activeOrganization.value.id]) : null)
const locations = ref<string[]>([])
const failed = ref(false)
let generation = 0
let controller: AbortController | undefined
watch(context, async key => {
  const ticket = ++generation
  controller?.abort()
  locations.value = []
  failed.value = false
  if (!key || !activeOrganization.value) return
  const org = activeOrganization.value.id
  controller = new AbortController()
  try {
    const result = await masterLocationApi.suggestions(org, controller.signal)
    if (ticket === generation && key === context.value) locations.value = result
  }
  catch {
    if (ticket === generation && key === context.value) failed.value = true
  }
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { generation++; controller?.abort() })
</script>

<template>
  <div class="flex flex-col gap-1">
    <Input :id="id" v-model="value" :list="id + '-suggestions'" :disabled="disabled" maxlength="255" placeholder="Lagerort eingeben" />
    <datalist :id="id + '-suggestions'"><option v-for="name in locations" :key="name" :value="name" /></datalist>
    <p v-if="failed" role="status" class="text-xs text-muted-foreground">Lagerortvorschläge konnten nicht geladen werden. Freitext bleibt möglich.</p>
  </div>
</template>
