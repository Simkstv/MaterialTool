<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Pencil, Plus, Trash2 } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { organizationRolesApi as api, type OrganizationRole } from '@/services/organizationRolesApi'

const props = defineProps<{ organizationId: string; memberId?: string; memberName?: string }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ changed: [organizationId: string] }>()
const { user } = useCurrentUser()
const roles = ref<OrganizationRole[]>([])
const selected = ref<string[]>([])
const baseline = ref<string[]>([])
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const ready = ref(false)
const editing = ref(false)
const editingId = ref<string | null>(null)
const name = ref('')
const deleteOpen = ref(false)
const deleteTarget = ref<OrganizationRole | null>(null)
let generation = 0

const assignment = computed(() => Boolean(props.memberId))
const dirty = computed(() => selected.value.length !== baseline.value.length
  || selected.value.some(id => !baseline.value.includes(id)))
const validName = computed(() => name.value.trim().length > 0 && name.value.trim().length <= 100
  && !/[\x00-\x1f\x7f-\x9f]/.test(name.value.trim()))
const valid = computed(() => ready.value && !loading.value && !saving.value
  && (assignment.value ? dirty.value : editing.value && validName.value))

function message(e: unknown) {
  const response = e as { data?: { detail?: string; message?: string }; statusCode?: number }
  return response.data?.detail || response.data?.message || (response.statusCode === 403
    ? 'Du hast keine Berechtigung für diese Aktion.' : 'Die Rollen konnten nicht verarbeitet werden.')
}

function apply(data: OrganizationRole[]) {
  roles.value = data
  baseline.value = data.filter(role => role.canAssign && role.assigned).map(role => role.id)
  selected.value = [...baseline.value]
}

async function load() {
  const token = ++generation
  const org = props.organizationId
  const member = props.memberId
  loading.value = true
  ready.value = false
  error.value = ''
  roles.value = []
  editing.value = false
  deleteOpen.value = false
  deleteTarget.value = null
  try {
    const data = await api.list(org, member)
    if (token !== generation) return
    apply(data)
    ready.value = true
  } catch (e) {
    if (token === generation) error.value = message(e)
  } finally {
    if (token === generation) loading.value = false
  }
}

watch([open, () => props.organizationId, () => props.memberId, () => user.value.id], ([isOpen, org], previous) => {
  generation++
  saving.value = false
  if (previous && isOpen && previous[0] && (org !== previous[1] || user.value.id !== previous[3])) {
    open.value = false
    return
  }
  if (isOpen && org) void load()
  else { roles.value = []; selected.value = []; baseline.value = []; ready.value = false; error.value = ''; deleteOpen.value = false }
}, { immediate: true })
onBeforeUnmount(() => { generation++ })

function beginEdit(role?: OrganizationRole) {
  if (!ready.value || saving.value || role?.isProtected) return
  editing.value = true
  editingId.value = role?.id ?? null
  name.value = role?.name ?? ''
  error.value = ''
}

function toggle(role: OrganizationRole, value: boolean) {
  if (!role.canAssign || saving.value || !ready.value) return
  selected.value = value
    ? [...new Set([...selected.value, role.id])]
    : selected.value.filter(id => id !== role.id)
}

async function save() {
  if (!valid.value) return
  const token = generation
  const org = props.organizationId
  const member = props.memberId
  saving.value = true
  error.value = ''
  try {
    const data = member
      ? await api.assign(org, member, [...selected.value], [...baseline.value])
      : editingId.value ? await api.rename(org, editingId.value, name.value.trim()) : await api.create(org, name.value.trim())
    if (generation !== token) return
    apply(data)
    editing.value = false
    emit('changed', org)
    if (member) open.value = false
  } catch (e) {
    if (generation === token) error.value = message(e)
  } finally {
    if (generation === token) saving.value = false
  }
}

function askDelete(role: OrganizationRole) {
  if (!ready.value || saving.value || role.isProtected || role.memberCount !== 0) return
  deleteTarget.value = role
  deleteOpen.value = true
}

async function remove() {
  const target = deleteTarget.value
  if (!target || saving.value || !ready.value) return
  const token = generation
  const org = props.organizationId
  saving.value = true
  error.value = ''
  try {
    const data = await api.remove(org, target.id)
    if (generation !== token) return
    apply(data)
    editing.value = false
    emit('changed', org)
  } catch (e) {
    if (generation === token) error.value = message(e)
  } finally {
    if (generation === token) { saving.value = false; deleteTarget.value = null }
  }
}
</script>

<template>
  <AppModal v-model:open="open" :title="assignment ? 'Rollen zuordnen' : 'Organisationsrollen'"
    :description="assignment ? (memberName || 'Mitglied') : 'Verwalte individuelle Rollen dieser Organisation.'"
    :show-footer="assignment || editing" :loading="saving" :disabled="!valid"
    :prevent-close="saving" @save="save">
    <div class="flex flex-col gap-4">
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <p v-if="loading" role="status" class="text-sm text-muted-foreground">Rollen werden geladen …</p>
      <Button v-if="!ready && !loading" variant="outline" :disabled="saving" @click="load">Erneut versuchen</Button>
      <template v-if="ready">
        <p v-if="assignment" class="text-sm text-muted-foreground">
          Administratorrechte und die Basisrolle Mitglied werden separat verwaltet.
        </p>
        <template v-else>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-sm text-muted-foreground">Standardrollen sind geschützt. Neue Rollen haben zunächst keine eigenen Berechtigungen.</p>
            <Button size="sm" :disabled="saving || editing" @click="beginEdit()"><Plus class="size-4" aria-hidden="true" /> Rolle anlegen</Button>
          </div>
          <div v-if="editing" class="flex flex-col gap-2">
            <Label for="organization-role-name">{{ editingId ? 'Rollenname ändern' : 'Name der neuen Rolle' }}</Label>
            <Input id="organization-role-name" v-model="name" maxlength="100" :disabled="saving" @keydown.enter.prevent="save" />
            <Button variant="ghost" size="sm" :disabled="saving" @click="editing = false">Bearbeitung abbrechen</Button>
          </div>
        </template>
        <p v-if="!roles.length" class="text-sm text-muted-foreground">Keine Rollen vorhanden.</p>
        <div v-for="role in roles" :key="role.id" class="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="break-words text-sm font-medium">{{ role.name }}</span>
              <Badge v-if="role.isProtected" variant="outline">{{ role.isSystem ? 'System' : 'Standard' }}</Badge>
            </div>
            <p v-if="!assignment" class="text-xs text-muted-foreground">{{ role.memberCount }} Zuordnungen · {{ role.permissionCount }} Rechte</p>
          </div>
          <Switch v-if="assignment" :model-value="role.canAssign ? selected.includes(role.id) : role.assigned"
            :disabled="!role.canAssign || saving" :aria-label="role.name" @update:model-value="value => toggle(role, value === true)" />
          <template v-else-if="!role.isProtected">
            <Button size="icon" variant="ghost" :disabled="saving || editing" :aria-label="`${role.name} bearbeiten`" @click="beginEdit(role)">
              <Pencil class="size-4" aria-hidden="true" />
            </Button>
            <Button size="icon" variant="destructive" :disabled="saving || editing || role.memberCount !== 0"
              :aria-label="`${role.name} löschen`" @click="askDelete(role)">
              <Trash2 class="size-4" aria-hidden="true" />
            </Button>
          </template>
        </div>
      </template>
    </div>
  </AppModal>
  <ConfirmDialog v-model:open="deleteOpen" title="Rolle löschen?"
    :description="`Die Rolle „${deleteTarget?.name ?? ''}“ und ihre Berechtigungszuordnungen werden gelöscht. Mitgliedskonten bleiben erhalten.`"
    @confirm="remove" />
</template>
