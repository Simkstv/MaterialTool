<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Ellipsis, Plus, Shield, Users } from '@lucide/vue'
import PageHeader from '@/components/common/PageHeader.vue'
import AppModal from '@/components/common/AppModal.vue'
import OrganizationRolesModal from './OrganizationRolesModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { TableBody, TableCell, TableRow } from '@/components/ui/table'
import { userManagementApi as api } from '@/services/userManagementApi'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import { isValidPassword } from '@/lib/passwordPolicy'
import type { ManagedOrganization, ManagedUser, UserForm } from '@/types/dto/userManagement'

const props = defineProps<{ scope: 'platform' | 'organization' }>()
const { user, activeOrganizationId, fetchUser } = useCurrentUser()
const route = useRoute()
const platform = computed(() => props.scope === 'platform')
const platformAdmin = computed(() => user.value.platformRoles.includes('PlatformAdmin'))
const organizations = ref<ManagedOrganization[]>([])
const selectedOrg = ref('')
const organizationId = computed(() => platform.value ? undefined : selectedOrg.value || undefined)
const realtimeTarget = computed(() => {
  const orgId = organizationId.value
  if (platform.value || !orgId || !isValidRealtimeId(orgId)) return null
  return { organizationId: orgId }
})
useRealtimeEvents({
  target: realtimeTarget,
  onEvent(event) {
    if ((event.type === 'user.changed' || event.type === 'organization.roles.changed') && !rolesOpen.value && !loading.value && !saving.value && !modalOpen.value && !confirmationOpen.value) {
      void load()
    }
  },
})
const canManage = computed(() => platform.value ? platformAdmin.value :
  organizations.value.some(org => org.id === selectedOrg.value) &&
  (platformAdmin.value || selectedOrg.value === activeOrganizationId.value))
const backPath = computed(() => platform.value ? '/toolverwaltung' : '/toolverwaltung/StammAdministration')
const rows = ref<ManagedUser[]>([])
const cursor = ref<string | null>(null)
const search = ref('')
const appliedSearch = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const organizationError = ref('')
const modalError = ref('')
const ready = ref(false)
let loadVersion = 0
const columns = [
  { key: 'name', label: 'Benutzer', colClass: 'w-2/5' },
  { key: 'role', label: 'Rolle / Organisation' },
  { key: 'status', label: 'Status', colClass: 'w-36' },
  { key: 'menu', label: '', colClass: 'w-12' },
]
const blankForm = (): UserForm => ({ firstName: '', lastName: '', email: '', initialPassword: '', organizationId: '', organizationAdmin: false, platformAdmin: false })
const form = ref<UserForm>(blankForm())
const modalOpen = ref(false)
const rolesOpen = ref(false)
const rolesMember = ref<ManagedUser | null>(null)
const rolesOrg = ref('')
function openRoles(member?: ManagedUser) {
  if (platform.value || !canManage.value || !organizationId.value || saving.value || loading.value) return
  rolesOrg.value = organizationId.value
  rolesMember.value = member ?? null
  rolesOpen.value = true
}
async function onRolesChanged(org: string) {
  if (organizationId.value !== org) return
  if (user.value.organizations.some(item => item.id === org)) {
    try { await fetchUser() } catch { return }
  }
  await load()
}
watch([organizationId, () => user.value.id], () => { rolesOpen.value = false; rolesMember.value = null })
const mode = ref<'create' | 'edit' | 'add'>('create')
const editing = ref<ManagedUser | null>(null)
const confirmationOpen = ref(false)
const pending = ref<{ row: ManagedUser; action: 'admin' | 'status' | 'remove'; org?: string } | null>(null)
const confirmTitle = computed(() => {
  const p = pending.value
  if (!p) return 'Änderung bestätigen'
  if (p.action === 'remove') return platform.value ? 'Benutzerkonto löschen?' : 'Mitglied entfernen?'
  if (p.action === 'status') return p.row.isActive ? 'Benutzer sperren?' : 'Benutzer entsperren?'
  const current = platform.value ? p.row.isPlatformAdmin : p.row.isOrganizationAdmin
  return current ? 'Administratorrechte entziehen?' : 'Administratorrechte vergeben?'
})
const confirmDescription = computed(() => {
  const p = pending.value
  if (!p) return ''
  const name = `${p.row.firstName} ${p.row.lastName}`
  if (p.action === 'remove') return platform.value ? `${name} verliert dauerhaft den Zugang. Alle Mitgliedschaften und Rollen werden entfernt.` : `${name} verliert den Zugriff auf diese Organisation. Das globale Konto bleibt bestehen.`
  if (p.action === 'status') return p.row.isActive ? `${name} verliert den Zugriff auf alle Organisationen.` : `${name} kann sich wieder anmelden.`
  return `${name}: Die Administratorrechte werden ${platform.value ? 'plattformweit' : 'für diese Organisation'} geändert.`
})
const valid = computed(() => mode.value === 'add' ? !!form.value.organizationId : !!form.value.firstName.trim() && !!form.value.lastName.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.value.email.trim()) && (mode.value === 'edit' || isValidPassword(form.value.initialPassword)))
function message(e: unknown) {
  const response = e as { data?: { detail?: string; title?: string }; statusCode?: number }
  return response.data?.detail || (response.statusCode === 403 ? 'Du hast keine Berechtigung für diese Aktion.' : 'Die Anfrage konnte nicht abgeschlossen werden.')
}
async function load(append = false) {
  if (!platform.value && !organizationId.value) { rows.value = []; cursor.value = null; return }
  const version = ++loadVersion
  loading.value = true; error.value = ''
  if (!append) { rows.value = []; cursor.value = null }
  try {
    const result = await api.list(organizationId.value, appliedSearch.value, append ? cursor.value ?? undefined : undefined)
    if (version !== loadVersion) return
    rows.value = append ? [...rows.value, ...result.items] : result.items
    cursor.value = result.nextCursor
  } catch (e) { if (version === loadVersion) error.value = message(e) }
  finally { if (version === loadVersion) loading.value = false }
}
async function initialize() {
  if (loading.value || saving.value) return
  ready.value = false
  loading.value = true; error.value = ''; organizationError.value = ''
  try {
    const available = await api.organizations()
    // Platform admins intentionally manage any organization via the global
    // administration. Organization admins work only in the current context.
    organizations.value = platform.value || platformAdmin.value
      ? available
      : available.filter(org => org.id === activeOrganizationId.value)
    if (!platform.value) {
      const requested = route.query.organizationId
      if (typeof requested === 'string') {
        selectedOrg.value = organizations.value.some(org => org.id === requested) ? requested : ''
        if (!selectedOrg.value) organizationError.value = 'Die ausgewählte Organisation ist nicht verfügbar. Bitte wähle eine freigegebene Organisation.'
      } else {
        selectedOrg.value = organizations.value.find(org => org.id === activeOrganizationId.value)?.id
          ?? organizations.value[0]?.id ?? ''
      }
    }
  } catch (e) {
    organizations.value = []
    organizationError.value = message(e)
    if (!platform.value) selectedOrg.value = ''
  }
  try {
    await load()
    ready.value = true
  } finally { loading.value = false }
}
onMounted(initialize)
watch(selectedOrg, () => { if (ready.value) { organizationError.value = ''; search.value = ''; appliedSearch.value = ''; void load() } })
watch(modalOpen, open => { if (!open) { form.value.initialPassword = ''; modalError.value = '' } })
function runSearch() { appliedSearch.value = search.value.trim(); void load() }
function openCreate() { mode.value = 'create'; editing.value = null; form.value = blankForm(); form.value.organizationId = organizationId.value ?? ''; modalError.value = ''; modalOpen.value = true }
function openEdit(row: ManagedUser) { mode.value = 'edit'; editing.value = row; form.value = { ...blankForm(), firstName: row.firstName, lastName: row.lastName, email: row.email }; modalError.value = ''; modalOpen.value = true }
function openAdd(row: ManagedUser) { mode.value = 'add'; editing.value = row; form.value = blankForm(); modalError.value = ''; modalOpen.value = true }
async function save() {
  if (!valid.value || saving.value || !canManage.value) return
  saving.value = true; modalError.value = ''
  try {
    if (mode.value === 'create') await api.create(organizationId.value, form.value)
    else if (mode.value === 'edit' && editing.value) await api.update(organizationId.value, editing.value.id, form.value)
    else if (mode.value === 'add' && editing.value) await api.addMember(editing.value.id, form.value.organizationId, form.value.organizationAdmin)
    modalOpen.value = false
    await load()
  } catch (e) { modalError.value = message(e) }
  finally { saving.value = false }
}
function ask(row: ManagedUser, action: 'admin' | 'status' | 'remove') { pending.value = { row, action, org: organizationId.value }; confirmationOpen.value = true }
async function confirm() {
  const p = pending.value
  if (!p || saving.value || !canManage.value) return
  pending.value = null; saving.value = true; error.value = ''
  try {
    if (p.action === 'admin') await api.admin(p.org, p.row.id, !(platform.value ? p.row.isPlatformAdmin : p.row.isOrganizationAdmin))
    else if (p.action === 'status') await api.status(p.row.id, !p.row.isActive)
    else await api.remove(p.org, p.row.id)
    await load()
  } catch (e) { error.value = message(e) }
  finally { saving.value = false }
}
</script>

<template>
  <PageHeader
    :title="platform ? 'Globale Benutzerverwaltung' : 'Benutzerverwaltung'"
    :show-back="platform || platformAdmin"
    :parent-label="platform ? 'Administration' : 'Organisationsverwaltung'"
    :parent-to="backPath"
    @back="navigateTo(backPath)"
  >
    <template #actions>
      <Button v-if="canManage && !platform" variant="outline" :disabled="loading || saving" @click="openRoles()"><Shield class="size-4" aria-hidden="true" /> Rollen verwalten</Button>
      <Button v-if="canManage" :disabled="loading || saving" @click="openCreate"><Plus class="size-4" /> Benutzer anlegen</Button>
    </template>
    <div class="flex min-w-0 flex-col gap-4 py-4">
      <div class="flex flex-wrap items-end gap-3">
        <div v-if="!platform && organizations.length" class="flex min-w-48 flex-col gap-2">
          <Label for="managed-org">Organisation</Label>
          <Select v-model="selectedOrg" :disabled="loading || saving || modalOpen || confirmationOpen || rolesOpen">
            <SelectTrigger id="managed-org"><SelectValue placeholder="Organisation auswählen" /></SelectTrigger>
            <SelectContent><SelectItem v-for="org in organizations" :key="org.id" :value="org.id">{{ org.name }}</SelectItem></SelectContent>
          </Select>
        </div>
        <div v-if="platform || selectedOrg" class="flex flex-1 items-center gap-2">
          <SearchInput v-model="search" placeholder="Name oder E-Mail suchen …" :disabled="loading || saving" @keydown.enter="runSearch" />
          <Button variant="outline" :disabled="loading || saving" @click="runSearch">Suchen</Button>
        </div>
        <Button v-if="platform && platformAdmin && organizations.length" variant="outline" as-child><NuxtLink to="/toolverwaltung/StammAdministration">Organisationen verwalten</NuxtLink></Button>
      </div>
      <p v-if="organizationError" role="alert" class="text-sm text-destructive">
        {{ organizationError }} <Button variant="outline" size="sm" :disabled="loading || saving" @click="initialize">Erneut versuchen</Button>
      </p>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }} <Button variant="outline" size="sm" :disabled="loading || saving" @click="initialize">Erneut versuchen</Button></p>
      <p v-if="!platform && ready && !organizationError && !organizations.length" class="text-sm text-muted-foreground">Du verwaltest derzeit keine aktive Organisation.</p>
      <p v-if="loading && !rows.length" role="status" class="text-sm text-muted-foreground">Benutzer werden geladen …</p>
      <DataTable v-if="platform || selectedOrg" :columns="columns" :empty="!rows.length" table-class="min-w-[640px]">
        <template #empty>
          <div class="flex flex-col items-center gap-2 p-8 text-muted-foreground"><Users class="size-6" /><span>{{ loading ? 'Wird geladen …' : error ? 'Daten nicht verfügbar' : 'Keine Benutzer gefunden' }}</span></div>
        </template>
        <TableBody>
          <TableRow v-for="row in rows" :key="row.id">
            <TableCell><div class="truncate font-medium">{{ row.firstName }} {{ row.lastName }}</div><div class="truncate text-xs text-muted-foreground">{{ row.email }}</div></TableCell>
            <TableCell><div class="flex flex-col items-start gap-1"><Badge v-if="platform ? row.isPlatformAdmin : row.isOrganizationAdmin" variant="secondary">{{ platform ? 'Plattformadmin' : 'Organisationsadmin' }}</Badge><span class="truncate text-sm">{{ platform ? row.organizations || 'Keine Organisation' : row.organizationRoleNames || (row.isOrganizationAdmin ? '' : 'Mitglied') }}</span></div></TableCell>
            <TableCell><Badge :variant="row.isActive && (!row.membershipStatus || row.membershipStatus === 'active') ? 'secondary' : 'outline'">{{ !row.isActive ? 'Gesperrt' : row.membershipStatus === 'invited' ? 'Eingeladen' : row.membershipStatus === 'suspended' ? 'Suspendiert' : 'Aktiv' }}</Badge></TableCell>
            <TableCell>
              <DropdownMenu v-if="canManage">
                <DropdownMenuTrigger as-child><Button size="icon" variant="ghost" :disabled="loading || saving" :aria-label="`Aktionen für ${row.firstName} ${row.lastName}`"><Ellipsis class="size-4" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem @select="openEdit(row)">Bearbeiten</DropdownMenuItem>
                  <DropdownMenuItem v-if="!platform && row.isActive && row.membershipStatus === 'active'" @select="openRoles(row)">Rollen zuordnen</DropdownMenuItem>
                  <DropdownMenuItem v-if="platform && organizations.length && row.isActive" @select="openAdd(row)">Organisation hinzufügen</DropdownMenuItem>
                  <DropdownMenuItem v-if="row.id !== user.id && (platform ? row.isPlatformAdmin || (row.isActive && row.hasPassword) : row.isOrganizationAdmin || (row.isActive && row.hasPassword && row.membershipStatus === 'active'))" @select="ask(row, 'admin')">{{ (platform ? row.isPlatformAdmin : row.isOrganizationAdmin) ? 'Adminrechte entziehen' : 'Zum Admin ernennen' }}</DropdownMenuItem>
                  <DropdownMenuItem v-if="platform && row.id !== user.id" @select="ask(row, 'status')">{{ row.isActive ? 'Sperren' : 'Entsperren' }}</DropdownMenuItem>
                  <DropdownMenuSeparator v-if="row.id !== user.id" />
                  <DropdownMenuItem v-if="row.id !== user.id" @select="ask(row, 'remove')"><span class="text-destructive">{{ platform ? 'Konto löschen' : 'Mitglied entfernen' }}</span></DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        </TableBody>
      </DataTable>
      <Button v-if="cursor" variant="outline" :disabled="loading || saving" @click="load(true)">Weitere Benutzer laden</Button>
    </div>
    <AppModal v-model:open="modalOpen" :title="mode === 'create' ? 'Benutzer anlegen' : mode === 'edit' ? 'Benutzer bearbeiten' : 'Organisation hinzufügen'" :loading="saving" :disabled="!valid" @save="save">
      <div class="flex flex-col gap-4">
        <p v-if="modalError" role="alert" class="text-sm text-destructive">{{ modalError }}</p>
        <template v-if="mode !== 'add'">
          <div class="grid gap-3 sm:grid-cols-2"><div class="flex flex-col gap-2"><Label for="admin-firstname">Vorname</Label><Input id="admin-firstname" v-model="form.firstName" maxlength="100" /></div><div class="flex flex-col gap-2"><Label for="admin-lastname">Nachname</Label><Input id="admin-lastname" v-model="form.lastName" maxlength="100" /></div></div>
          <div class="flex flex-col gap-2"><Label for="admin-email">E-Mail-Adresse</Label><Input id="admin-email" v-model="form.email" type="email" maxlength="254" /></div>
          <div v-if="mode === 'create'" class="flex flex-col gap-2"><Label for="admin-password">Initiales Passwort</Label><Input id="admin-password" v-model="form.initialPassword" type="password" autocomplete="new-password" minlength="15" maxlength="1024" /><p class="text-xs text-muted-foreground">Mindestens 15 Zeichen. Das Passwort sicher und getrennt übermitteln.</p></div>
        </template>
        <template v-if="mode !== 'edit'">
          <div v-if="platform" class="flex flex-col gap-2"><Label for="admin-org">Organisation</Label><Select :model-value="form.organizationId || 'none'" @update:model-value="value => { form.organizationId = value === 'none' ? '' : String(value); if (!form.organizationId) form.organizationAdmin = false }"><SelectTrigger id="admin-org"><SelectValue placeholder="Organisation wählen" /></SelectTrigger><SelectContent><SelectItem v-if="mode === 'create'" value="none">Keine Organisation</SelectItem><SelectItem v-for="org in organizations" :key="org.id" :value="org.id">{{ org.name }}</SelectItem></SelectContent></Select></div>
          <p v-else class="text-sm text-muted-foreground">Organisation: {{ organizations.find(org => org.id === selectedOrg)?.name }}</p>
          <div v-if="!platform || form.organizationId" class="flex items-center justify-between gap-3"><Label for="admin-org-role">Organisationsadministrator</Label><Switch id="admin-org-role" v-model="form.organizationAdmin" /></div>
          <div v-if="platform && mode === 'create'" class="flex items-center justify-between gap-3"><Label for="admin-platform-role">Plattformadministrator</Label><Switch id="admin-platform-role" v-model="form.platformAdmin" /></div>
          <p v-if="form.platformAdmin" class="text-sm text-destructive">Dieser Benutzer erhält globale Administrationsrechte.</p>
        </template>
      </div>
    </AppModal>
    <OrganizationRolesModal v-if="rolesOrg" v-model:open="rolesOpen" :organization-id="rolesOrg"
      :member-id="rolesMember?.id" :member-name="rolesMember ? `${rolesMember.firstName} ${rolesMember.lastName}` : undefined"
      @changed="onRolesChanged" />
    <ConfirmDialog v-model:open="confirmationOpen" :title="confirmTitle" :description="confirmDescription" confirm-label="Bestätigen" :destructive="pending?.action !== 'admin'" @confirm="confirm" />
  </PageHeader>
</template>
