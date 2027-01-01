<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Plus } from '@lucide/vue'
import { toast } from 'vue-sonner'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import RoleMembersPanel from '@/components/administration/RoleMembersPanel.vue'
import RolePermissionsPanel from '@/components/administration/RolePermissionsPanel.vue'
import UnsavedChangesGuard from '@/components/administration/UnsavedChangesGuard.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { accountApiError } from '@/services/accountApi'
import { isCustomOrganizationRole, organizationRoleApi, type OrganizationRole } from '@/services/organizationRoleApi'

/** Rollen einer Organisation; je Organisation neu einbinden (`:key`). */
const props = defineProps<{ organizationId: string }>()
const { frontendOnly } = useCurrentUser()

const roles = ref<OrganizationRole[]>([])
const selectedId = ref('')
const selected = computed(() => roles.value.find(role => role.id === selectedId.value) ?? null)
const loading = ref(false)
const error = ref('')
const section = ref('mitglieder')
const permissionsDirty = ref(false)
const guard = ref<InstanceType<typeof UnsavedChangesGuard> | null>(null)
let generation = 0

const roleKind = (role: OrganizationRole) => role.isSystem ? 'Administration'
  : isCustomOrganizationRole(role) ? 'Individuell' : 'Standard'

async function load() {
  if (frontendOnly) return
  const ticket = ++generation
  loading.value = true
  error.value = ''
  try {
    const result = await organizationRoleApi.list(props.organizationId)
    if (ticket !== generation) return
    roles.value = result
    if (!selected.value) selectedId.value = result[0]?.id ?? ''
  }
  catch (e) {
    if (ticket === generation) error.value = accountApiError(e, 'Die Rollen konnten nicht geladen werden.')
  }
  finally { if (ticket === generation) loading.value = false }
}
onMounted(load)

function leavePermissions(action: () => void) {
  guard.value?.guard(() => { permissionsDirty.value = false; action() })
}
function select(role: OrganizationRole) {
  if (role.id !== selectedId.value) leavePermissions(() => { selectedId.value = role.id })
}
const activeSection = computed({
  get: () => section.value,
  set: value => leavePermissions(() => { section.value = value }),
})

const nameOpen = ref(false)
const renaming = ref<OrganizationRole | null>(null)
const name = ref('')
const nameError = ref('')
const saving = ref(false)
const validName = computed(() => !!name.value.trim() && name.value.trim().length <= 100)
function openName(role: OrganizationRole | null) {
  renaming.value = role
  name.value = role?.name ?? ''
  nameError.value = ''
  nameOpen.value = true
}
async function saveName() {
  if (!validName.value || saving.value) return
  const role = renaming.value
  saving.value = true
  nameError.value = ''
  try {
    const result = role
      ? await organizationRoleApi.rename(props.organizationId, role.id, name.value.trim(), role.name)
      : await organizationRoleApi.create(props.organizationId, name.value.trim())
    nameOpen.value = false
    toast.success(role ? 'Die Rolle wurde umbenannt.' : 'Die Rolle wurde erstellt. Lege jetzt ihre Berechtigungen fest.')
    await load()
    if (!role) { selectedId.value = result.id; section.value = 'berechtigungen' }
  }
  catch (e) { nameError.value = accountApiError(e, 'Die Rolle konnte nicht gespeichert werden.') }
  finally { saving.value = false }
}

const deleteOpen = ref(false)
async function remove() {
  const role = selected.value
  if (!role || saving.value) return
  saving.value = true
  error.value = ''
  try {
    await organizationRoleApi.remove(props.organizationId, role.id)
    permissionsDirty.value = false
    toast.success('Die Rolle wurde gelöscht.')
    await load()
  }
  catch (e) { error.value = accountApiError(e, 'Die Rolle konnte nicht gelöscht werden.') }
  finally { saving.value = false }
}
</script>

<template>
  <div class="flex flex-col gap-4 py-4">
    <p v-if="frontendOnly" role="status" class="text-sm text-muted-foreground">Die Rollenverwaltung benötigt eine Backend-Verbindung.</p>
    <p v-if="error" role="alert" class="flex flex-wrap items-center gap-2 text-sm text-destructive">
      {{ error }} <Button variant="outline" size="sm" :disabled="loading || saving" @click="load">Erneut versuchen</Button>
    </p>
    <p v-if="loading && !roles.length" role="status" class="text-sm text-muted-foreground">Rollen werden geladen …</p>

    <div v-if="roles.length" class="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
      <Card variant="tonal">
        <CardHeader class="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Rollen</CardTitle>
          <Button variant="outline" size="sm" :disabled="saving" @click="leavePermissions(() => openName(null))">
            <Plus class="size-4" aria-hidden="true" /> Neue Rolle
          </Button>
        </CardHeader>
        <CardContent>
          <ul class="flex flex-col gap-1">
            <li v-for="role in roles" :key="role.id">
              <button
                type="button"
                class="flex min-h-14 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :class="role.id === selectedId && 'bg-secondary'"
                :aria-pressed="role.id === selectedId" @click="select(role)"
              >
                <span class="flex min-w-0 flex-col">
                  <span class="break-words">{{ role.name }}</span>
                  <span class="text-xs font-normal text-muted-foreground">{{ roleKind(role) }}</span>
                </span>
                <Badge variant="outline" :aria-label="`${role.memberCount} Mitglieder`">{{ role.memberCount }}</Badge>
              </button>
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card v-if="selected" variant="tonal" class="lg:col-span-2">
        <CardHeader class="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>{{ selected.name }}</CardTitle>
          <div v-if="isCustomOrganizationRole(selected)" class="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" :disabled="saving" @click="openName(selected)">Umbenennen</Button>
            <Button variant="destructive" size="sm" :disabled="saving || selected.memberCount > 0" @click="deleteOpen = true">Löschen</Button>
          </div>
        </CardHeader>
        <CardContent>
          <p v-if="isCustomOrganizationRole(selected) && selected.memberCount > 0" class="pb-4 text-xs text-muted-foreground">
            Löschen geht erst, wenn niemand mehr diese Rolle hat.
          </p>
          <Tabs v-model="activeSection" activation-mode="manual">
            <TabsList :aria-label="`Rolle ${selected.name}`">
              <TabsTrigger value="mitglieder">Mitglieder</TabsTrigger>
              <TabsTrigger value="berechtigungen">Berechtigungen</TabsTrigger>
            </TabsList>
            <TabsContent value="mitglieder" class="pt-2">
              <RoleMembersPanel :key="selected.id" :organization-id="organizationId" :role="selected" @changed="load" />
            </TabsContent>
            <TabsContent value="berechtigungen" class="pt-2">
              <RolePermissionsPanel :key="selected.id" v-model:dirty="permissionsDirty" :organization-id="organizationId" :role="selected" />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>

    <AppModal
      v-model:open="nameOpen" :title="renaming ? 'Rolle umbenennen' : 'Neue Rolle'"
      :save-label="renaming ? 'Speichern' : 'Rolle erstellen'" :loading="saving" :prevent-close="saving"
      :disabled="!validName" @save="saveName"
    >
      <div class="flex flex-col gap-2">
        <Label for="role-name">Rollenname</Label>
        <Input id="role-name" v-model="name" maxlength="100" :disabled="saving" @keydown.enter.prevent="saveName" />
        <p v-if="!renaming" class="text-xs text-muted-foreground">Neue Rollen haben noch keine Berechtigungen und keine Mitglieder.</p>
        <p v-if="nameError" role="alert" class="text-sm text-destructive">{{ nameError }}</p>
      </div>
    </AppModal>
    <ConfirmDialog
      v-model:open="deleteOpen" title="Rolle löschen?"
      :description="`„${selected?.name}“ wird mit ihren Berechtigungen dauerhaft gelöscht.`" @confirm="remove"
    />
    <UnsavedChangesGuard ref="guard" :dirty="permissionsDirty" />
  </div>
</template>
