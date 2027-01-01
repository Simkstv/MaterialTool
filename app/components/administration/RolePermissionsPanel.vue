<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { groupRolePermissions, coveredByWildcard, samePermissionKeys } from '@/lib/rolePermissions'
import { isCustomOrganizationRole, organizationRoleApi, type OrganizationRole, type OrganizationRolePermission } from '@/services/organizationRoleApi'

/** Berechtigungen einer Rolle; je Rolle neu einbinden (`:key`). */
const props = defineProps<{ organizationId: string, role: OrganizationRole }>()
const unsaved = defineModel<boolean>('dirty', { default: false })
const readonlyRole = computed(() => !isCustomOrganizationRole(props.role))
const catalog = ref<OrganizationRolePermission[]>([])
const expected = ref<string[]>([])
const selected = ref<string[]>([])
const loading = ref(false)
const loaded = ref(false)
const saving = ref(false)
const error = ref('')
const groups = computed(() => groupRolePermissions(catalog.value))
const dirty = computed(() => !samePermissionKeys(expected.value, selected.value))
watch(dirty, value => { unsaved.value = value })
let generation = 0
let controller: AbortController | undefined

function message(e: unknown, fallback: string) {
  const data = (e as { data?: { message?: unknown; detail?: unknown } })?.data
  return typeof data?.detail === 'string' ? data.detail : typeof data?.message === 'string' ? data.message : fallback
}

async function load() {
  const ticket = ++generation
  controller?.abort()
  controller = new AbortController()
  loaded.value = false
  loading.value = true
  error.value = ''
  catalog.value = []
  expected.value = []
  selected.value = []
  try {
    const result = await organizationRoleApi.permissions(props.organizationId, props.role.id, controller.signal)
    if (ticket !== generation) return
    catalog.value = result
    expected.value = result.filter(p => p.assigned).map(p => p.key)
    selected.value = [...expected.value]
    loaded.value = true
  }
  catch (e) {
    if (ticket === generation) error.value = message(e, 'Die Berechtigungen konnten nicht geladen werden.')
  }
  finally {
    if (ticket === generation) loading.value = false
  }
}

function toggle(key: string, enabled: boolean) {
  if (readonlyRole.value || saving.value || !loaded.value || !catalog.value.some(p => p.key === key)) return
  selected.value = enabled ? [...new Set([...selected.value, key])] : selected.value.filter(k => k !== key)
}

async function save() {
  if (readonlyRole.value || !loaded.value || loading.value || saving.value || !dirty.value) return
  const ticket = generation
  saving.value = true
  error.value = ''
  try {
    await organizationRoleApi.updatePermissions(props.organizationId, props.role.id, [...selected.value], [...expected.value])
    if (ticket !== generation) return
    expected.value = [...selected.value]
    toast.success('Die Berechtigungen wurden gespeichert.')
  }
  catch (e) {
    if (ticket === generation)
      error.value = message(e, 'Die Berechtigungen konnten nicht gespeichert werden.')
  }
  finally {
    if (ticket === generation) saving.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => { generation++; controller?.abort() })
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="readonlyRole" class="text-sm text-muted-foreground">Diese Standard- oder Systemrolle ist geschützt. Ihre Berechtigungen können nur angesehen werden.</p>
    <p class="text-sm text-muted-foreground">
      Die Auswahl gilt für diese Rolle. Weitere Rollen eines Mitglieds können zusätzliche Rechte gewähren.
      Ein Recht mit „.all“ gewährt alle Rechte des Bereichs, auch künftig hinzugefügte.
      Der Katalog enthält auch Rechte für noch nicht vollständig implementierte Funktionen.
      Verwaltungsaktionen können zusätzlich eine Administratorrolle erfordern.
    </p>
    <p v-if="loading" role="status" class="text-sm text-muted-foreground">Berechtigungen werden geladen …</p>
    <div v-if="error" class="flex flex-col gap-2">
      <p role="alert" class="text-sm text-destructive">{{ error }}</p>
      <div><Button variant="outline" :disabled="saving || loading" @click="load">Neu laden (Auswahl zurücksetzen)</Button></div>
    </div>
    <p v-if="loaded && !catalog.length" role="status" class="text-sm text-muted-foreground">Keine Berechtigungen vorhanden.</p>
    <p v-if="loaded" role="status" class="text-sm font-medium">{{ selected.length }} direkt zugewiesene Berechtigungen</p>
    <fieldset v-for="group in groups" :key="group.root" class="flex min-w-0 flex-col gap-3">
      <legend class="mb-2 text-sm font-semibold">{{ group.label }}</legend>
      <div v-for="permission in group.entries" :key="permission.key" class="flex items-start gap-3 rounded-md bg-muted/50 p-3">
        <Checkbox :id="'role-permission-' + permission.key" :model-value="selected.includes(permission.key)"
          :disabled="readonlyRole || saving || !loaded"
          @update:model-value="value => toggle(permission.key, value === true)" />
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <Label :for="'role-permission-' + permission.key" class="break-words">{{ permission.description }}</Label>
          <span class="break-all text-xs text-muted-foreground">{{ permission.key }}</span>
          <div v-if="coveredByWildcard(permission.key, selected)"><Badge variant="secondary">Über .all gewährt</Badge></div>
        </div>
      </div>
    </fieldset>
    <div v-if="!readonlyRole && loaded" class="flex flex-wrap gap-2">
      <Button :disabled="saving || !dirty" @click="save">{{ saving ? 'Wird gespeichert …' : 'Speichern' }}</Button>
      <Button variant="outline" :disabled="saving || !dirty" @click="selected = [...expected]">Verwerfen</Button>
    </div>
  </div>
</template>
