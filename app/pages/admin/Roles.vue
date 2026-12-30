<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import RolePermissionsModal from '@/components/administration/RolePermissionsModal.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@/components/ui/alert-dialog'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isCustomOrganizationRole, organizationRoleApi, type OrganizationRole, type OrganizationRoleMember } from '@/services/organizationRoleApi'

const { activeOrganization, user, frontendOnly } = useCurrentUser()
const { canAccessRoute } = usePermissions()
const organizationId = computed(() => activeOrganization.value?.id ?? null)
const allowed = computed(() => !frontendOnly && !!organizationId.value && canAccessRoute('/admin/Roles'))
const context = computed(() => allowed.value ? JSON.stringify([user.value.id, organizationId.value]) : null)
const roles = ref<OrganizationRole[]>([])
const name = ref('')
const error = ref('')
const notice = ref('')
const loading = ref(false)
const saving = ref(false)
let generation = 0
let contextEpoch = 0
let controller: AbortController | undefined
const permissionOpen = ref(false)
const permissionRole = ref<OrganizationRole | null>(null)
const editOpen = ref(false)
const editRole = ref<OrganizationRole | null>(null)
const editName = ref('')
const editError = ref('')
const deleteOpen = ref(false)
const deleteRole = ref<OrganizationRole | null>(null)
const selectedRoleId = ref<string | null>(null)
const selectedRole = computed(() => roles.value.find(role => role.id === selectedRoleId.value && isCustomOrganizationRole(role)) ?? null)
const members = ref<OrganizationRoleMember[]>([])
const memberSearch = ref('')
const appliedSearch = ref('')
const memberCursor = ref<string | null>(null)
const membersLoading = ref(false)
const membersError = ref('')
let memberGeneration = 0
let memberController: AbortController | undefined

function clearMembers() {
  memberGeneration++
  memberController?.abort()
  selectedRoleId.value = null
  members.value = []
  memberSearch.value = ''
  appliedSearch.value = ''
  memberCursor.value = null
  membersLoading.value = false
  membersError.value = ''
}

function reset() {
  contextEpoch++
  generation++
  controller?.abort()
  roles.value = []
  name.value = ''
  error.value = ''
  notice.value = ''
  loading.value = false
  saving.value = false
  permissionOpen.value = false
  permissionRole.value = null
  editOpen.value = false
  editRole.value = null
  editName.value = ''
  editError.value = ''
  deleteOpen.value = false
  deleteRole.value = null
  clearMembers()
}

function message(error: unknown, fallback: string) {
  const data = (error as { data?: { message?: unknown; detail?: unknown } })?.data
  return typeof data?.detail === 'string' ? data.detail : typeof data?.message === 'string' ? data.message : fallback
}

async function load() {
  const org = organizationId.value
  const key = context.value
  if (!org || !key) return
  const ticket = ++generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const result = await organizationRoleApi.list(org, controller.signal)
    if (ticket === generation && key === context.value) {
      roles.value = result
      if (selectedRoleId.value && !selectedRole.value) clearMembers()
    }
  }
  catch (e) {
    if (ticket === generation && key === context.value) {
      roles.value = []
      clearMembers()
      error.value = message(e, 'Die Rollen konnten nicht geladen werden.')
    }
  }
  finally {
    if (ticket === generation && key === context.value) loading.value = false
  }
}

async function create() {
  const org = organizationId.value
  const key = context.value
  const ticket = generation
  const epoch = contextEpoch
  const value = name.value.trim()
  if (!org || !key || saving.value || loading.value || membersLoading.value || !value || value.length > 100) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await organizationRoleApi.create(org, value)
    if (ticket !== generation || key !== context.value) return
    name.value = ''
    notice.value = 'Die Rolle wurde erstellt.'
    await load()
  }
  catch (e) {
    if (ticket === generation && key === context.value)
      error.value = message(e, 'Die Rolle konnte nicht erstellt werden.')
  }
  finally {
    if (epoch === contextEpoch && key === context.value) saving.value = false
  }
}

function openPermissions(role: OrganizationRole) {
  if (!allowed.value || saving.value || loading.value || membersLoading.value) return
  permissionRole.value = role
  permissionOpen.value = true
}

function permissionsSaved() {
  notice.value = 'Die Rollenberechtigungen wurden gespeichert.'
}

function openEdit(role: OrganizationRole) {
  if (saving.value || loading.value || membersLoading.value || !isCustomOrganizationRole(role)) return
  editRole.value = role
  editName.value = role.name
  editError.value = ''
  editOpen.value = true
}

async function rename() {
  const org = organizationId.value
  const key = context.value
  const epoch = contextEpoch
  const role = editRole.value
  const value = editName.value.trim()
  if (!org || !key || !role || !isCustomOrganizationRole(role) || saving.value || !value || value.length > 100) return
  saving.value = true
  editError.value = ''
  notice.value = ''
  try {
    await organizationRoleApi.rename(org, role.id, value, role.name)
    if (epoch !== contextEpoch || key !== context.value) return
    editOpen.value = false
    notice.value = 'Die Rolle wurde umbenannt.'
    await load()
  }
  catch (e) {
    if (epoch === contextEpoch && key === context.value)
      editError.value = message(e, 'Die Rolle konnte nicht umbenannt werden.')
  }
  finally {
    if (epoch === contextEpoch && key === context.value) saving.value = false
  }
}

function openDelete(role: OrganizationRole) {
  if (saving.value || loading.value || membersLoading.value || !isCustomOrganizationRole(role)) return
  deleteRole.value = role
  deleteOpen.value = true
}

async function removeRole() {
  const org = organizationId.value
  const key = context.value
  const epoch = contextEpoch
  const role = deleteRole.value
  if (!org || !key || !role || !isCustomOrganizationRole(role) || saving.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await organizationRoleApi.remove(org, role.id)
    if (epoch !== contextEpoch || key !== context.value) return
    if (selectedRoleId.value === role.id) clearMembers()
    notice.value = 'Die Rolle wurde gelöscht.'
    await load()
  }
  catch (e) {
    if (epoch === contextEpoch && key === context.value)
      error.value = message(e, 'Die Rolle konnte nicht gelöscht werden.')
  }
  finally {
    if (epoch === contextEpoch && key === context.value) saving.value = false
  }
}

async function loadMembers(append = false) {
  const org = organizationId.value
  const key = context.value
  const role = selectedRole.value
  if (!org || !key || !role || (append && !memberCursor.value)) return
  const ticket = ++memberGeneration
  memberController?.abort()
  memberController = new AbortController()
  membersLoading.value = true
  membersError.value = ''
  if (!append) {
    members.value = []
    memberCursor.value = null
  }
  try {
    const page = await organizationRoleApi.members(org, role.id, appliedSearch.value,
      append ? memberCursor.value ?? undefined : undefined, memberController.signal)
    if (ticket !== memberGeneration || key !== context.value || role.id !== selectedRoleId.value) return
    members.value = append ? [...members.value, ...page.items] : page.items
    memberCursor.value = page.nextCursor
  }
  catch (e) {
    if (ticket === memberGeneration && key === context.value)
      membersError.value = message(e, 'Die Mitglieder konnten nicht geladen werden.')
  }
  finally {
    if (ticket === memberGeneration && key === context.value) membersLoading.value = false
  }
}

function openMembers(role: OrganizationRole) {
  if (saving.value || loading.value || membersLoading.value || !isCustomOrganizationRole(role)) return
  clearMembers()
  selectedRoleId.value = role.id
  void loadMembers()
}

function searchMembers() {
  if (saving.value || membersLoading.value) return
  appliedSearch.value = memberSearch.value.trim()
  void loadMembers()
}

async function changeMember(member: OrganizationRoleMember) {
  const org = organizationId.value
  const key = context.value
  const epoch = contextEpoch
  const role = selectedRole.value
  if (!org || !key || !role || saving.value || membersLoading.value || (!member.assigned && !member.canAssign)) return
  saving.value = true
  membersError.value = ''
  try {
    await organizationRoleApi.setMember(org, role.id, member.id, !member.assigned)
    if (epoch !== contextEpoch || key !== context.value || role.id !== selectedRoleId.value) return
    // Reload from the authoritative backend; no optimistic permission changes.
    await loadMembers()
  }
  catch (e) {
    if (epoch === contextEpoch && key === context.value)
      membersError.value = message(e, 'Die Rollenzuweisung konnte nicht geändert werden.')
  }
  finally {
    if (epoch === contextEpoch && key === context.value) saving.value = false
  }
}

async function refresh() {
  await load()
  if (selectedRole.value) await loadMembers()
}

onMounted(load)
watch(context, () => { reset(); void load() }, { flush: 'sync' })
onBeforeUnmount(reset)
</script>

<template>
  <PageHeader title="Rollenverwaltung" :meta="activeOrganization?.name">
    <template #actions>
      <Button v-if="allowed" variant="outline" size="sm" :disabled="loading || saving || membersLoading" @click="refresh">
        <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
      </Button>
    </template>
    <div class="flex flex-col gap-4 py-4">
      <p v-if="!allowed" role="status" class="text-sm text-muted-foreground">
        {{ frontendOnly ? 'Die Rollenverwaltung benötigt eine Backend-Verbindung.' : 'Wähle eine Organisation aus, für die du Administratorrechte hast.' }}
      </p>
      <template v-else>
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
        <p v-if="notice" role="status" class="text-sm text-muted-foreground">{{ notice }}</p>
        <Card variant="tonal">
          <CardHeader><CardTitle>Individuelle Rolle erstellen</CardTitle></CardHeader>
          <CardContent>
            <form class="flex flex-col gap-3" @submit.prevent="create">
              <Label for="role-name">Rollenname</Label>
              <Input id="role-name" v-model="name" maxlength="100" required :disabled="saving" />
              <p class="text-sm text-muted-foreground">Neue Rollen besitzen noch keine Berechtigungen oder Mitglieder.</p>
              <div><Button type="submit" :disabled="loading || saving || membersLoading || !name.trim()">{{ saving ? 'Wird erstellt …' : 'Rolle erstellen' }}</Button></div>
            </form>
          </CardContent>
        </Card>
        <Card variant="tonal">
          <CardHeader><CardTitle>Vorhandene Rollen</CardTitle></CardHeader>
          <CardContent>
            <p v-if="loading" role="status" class="text-sm text-muted-foreground">Rollen werden geladen …</p>
            <p v-else-if="!roles.length && !error" class="text-sm text-muted-foreground">Keine Rollen vorhanden.</p>
            <ul v-else class="flex flex-col gap-3">
              <li v-for="role in roles" :key="role.id" class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex min-w-0 flex-wrap items-center gap-2">
                  <span class="break-words text-sm font-medium">{{ role.name }}</span>
                  <Badge variant="secondary">{{ role.isSystem ? 'Systemrolle' : isCustomOrganizationRole(role) ? 'Individuelle Rolle' : 'Standardrolle' }}</Badge>
                </div>
                <div class="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" :disabled="saving || loading || membersLoading" @click="openPermissions(role)">Berechtigungen</Button>
                  <template v-if="isCustomOrganizationRole(role)">
                    <Button variant="outline" size="sm" :disabled="saving || loading || membersLoading" @click="openMembers(role)">Mitglieder</Button>
                    <Button variant="outline" size="sm" :disabled="saving || loading || membersLoading" @click="openEdit(role)">Bearbeiten</Button>
                    <Button variant="destructive" size="sm" :disabled="saving || loading || membersLoading" @click="openDelete(role)">Löschen</Button>
                  </template>
                </div>
              </li>
            </ul>
          </CardContent>
        </Card>
        <Card v-if="selectedRole" variant="tonal">
          <CardHeader><CardTitle>Mitglieder: {{ selectedRole.name }}</CardTitle></CardHeader>
          <CardContent class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <SearchInput v-model="memberSearch" aria-label="Mitglieder suchen" placeholder="Name suchen …"
                clearable :disabled="saving || membersLoading" @keydown.enter="searchMembers" @clear="searchMembers" />
              <Button variant="outline" :disabled="saving || membersLoading" @click="searchMembers">Suchen</Button>
              <Button variant="ghost" :disabled="saving" @click="clearMembers">Schließen</Button>
            </div>
            <p v-if="membersError" role="alert" class="text-sm text-destructive">{{ membersError }}</p>
            <p v-if="membersLoading" role="status" class="text-sm text-muted-foreground">Mitglieder werden geladen …</p>
            <p v-else-if="!members.length && !membersError" class="text-sm text-muted-foreground">Keine Mitglieder gefunden.</p>
            <ul class="flex flex-col gap-3">
              <li v-for="member in members" :key="member.id" class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex min-w-0 flex-wrap items-center gap-2">
                  <span class="break-words text-sm">{{ member.firstName }} {{ member.lastName }}</span>
                  <Badge v-if="!member.canAssign" variant="secondary">Inaktiv</Badge>
                  <Badge v-if="member.assigned" variant="secondary">Zugewiesen</Badge>
                </div>
                <Button variant="outline" size="sm" :disabled="saving || membersLoading || (!member.assigned && !member.canAssign)"
                  :aria-label="(member.assigned ? 'Rolle entziehen: ' : 'Rolle zuweisen: ') + member.firstName + ' ' + member.lastName"
                  @click="changeMember(member)">{{ member.assigned ? 'Entziehen' : 'Zuweisen' }}</Button>
              </li>
            </ul>
            <div v-if="memberCursor"><Button variant="outline" :disabled="saving || membersLoading" @click="loadMembers(true)">Weitere laden</Button></div>
          </CardContent>
        </Card>
      </template>
    </div>
    <RolePermissionsModal v-if="permissionOpen && permissionRole && organizationId && context"
      :key="context + ':' + permissionRole.id" v-model:open="permissionOpen" :organization-id="organizationId"
      :role="permissionRole" @saved="permissionsSaved" />
    <AppModal v-model:open="editOpen" title="Rolle bearbeiten" :loading="saving" :disabled="!editName.trim() || editName.trim().length > 100" @save="rename">
      <div class="flex flex-col gap-3">
        <Label for="edit-role-name">Rollenname</Label>
        <Input id="edit-role-name" v-model="editName" maxlength="100" :disabled="saving" @keydown.enter.prevent="rename" />
        <p v-if="editError" role="alert" class="text-sm text-destructive">{{ editError }}</p>
      </div>
    </AppModal>
    <AlertDialog v-model:open="deleteOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Rolle löschen?</AlertDialogTitle>
          <AlertDialogDescription>
            „{{ deleteRole?.name }}“ wird dauerhaft gelöscht. Vorhandene Rollenberechtigungen werden entfernt.
            Die Rolle kann erst gelöscht werden, wenn ihr keine Mitglieder mehr zugewiesen sind.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction as-child><Button variant="destructive" @click="removeRole">Löschen</Button></AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </PageHeader>
</template>
