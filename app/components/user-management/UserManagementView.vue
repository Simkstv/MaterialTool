<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Ellipsis, Plus, Users } from '@lucide/vue'
import MemberRolesModal from '@/components/user-management/MemberRolesModal.vue'
import UnsavedChangesGuard from '@/components/administration/UnsavedChangesGuard.vue'
import AppModal from '@/components/common/AppModal.vue'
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
import { assignableOrganizations, memberOrganizations, type AccessOrganization } from '@/lib/organizationAccess'
import { isValidPassword } from '@/lib/passwordPolicy'
import type { ManagedOrganization, ManagedUser, UserForm } from '@/types/dto/userManagement'

const props = defineProps<{
  scope: 'platform' | 'organization'
  /** Nur in der Tool-Verwaltung: diese statt der ausgewählten Organisation. */
  organization?: { id: string; name: string }
}>()
const { user, activeOrganization } = useCurrentUser()
const { canAccessRoute } = usePermissions()
const { withAccess } = useOrganizationAccess()
const platform = computed(() => props.scope === 'platform')
const platformAdmin = computed(() => user.value.platformRoles.includes('PlatformAdmin'))
// Auswahl für neue Mitgliedschaften, nur in der plattformweiten Liste.
const organizations = ref<ManagedOrganization[]>([])
const managedOrganization = computed(() => platform.value ? undefined : props.organization ?? activeOrganization.value ?? undefined)
const organizationId = computed(() => managedOrganization.value?.id)
const ownScope = computed<AccessOrganization[]>(() => managedOrganization.value ? [managedOrganization.value] : [])
const realtimeTarget = computed(() => {
  const orgId = organizationId.value
  // Live-Ereignisse gibt es für Mitglieder und während eines temporären Zugriffs.
  if (!user.value.organizations.some(org => org.id === orgId)) return null
  if (platform.value || !orgId || !isValidRealtimeId(orgId)) return null
  return { organizationId: orgId }
})
useRealtimeEvents({
  target: realtimeTarget,
  onEvent(event) {
    if (event.type === 'user.changed' && !loading.value && !saving.value && !modalOpen.value && !rolesMember.value && !confirmationOpen.value) {
      void load()
    }
  },
})
const canManage = computed(() => platform.value || props.organization ? platformAdmin.value
  : !!organizationId.value && canAccessRoute('/admin/UserManagement'))
const rows = ref<ManagedUser[]>([])
const cursor = ref<string | null>(null)
const search = ref('')
const appliedSearch = ref('')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const organizationError = ref('')
const modalError = ref('')
let loadVersion = 0
const columns = [
  { key: 'name', label: 'Benutzer', colClass: 'w-2/5' },
  { key: 'role', label: platform.value ? 'Organisationen' : 'Rollen' },
  { key: 'status', label: 'Status', colClass: 'w-36' },
  { key: 'menu', label: '', colClass: 'w-12' },
]
const blankForm = (): UserForm => ({ firstName: '', lastName: '', email: '', initialPassword: '', organizationId: '', organizationAdmin: false, platformAdmin: false })
const form = ref<UserForm>(blankForm())
const savedForm = ref<UserForm>(blankForm())
const modalOpen = ref(false)
const visibleModal = useAccessibleDialog(modalOpen)
const modalDirty = computed(() => modalOpen.value && JSON.stringify(form.value) !== JSON.stringify(savedForm.value))
// Offenes Aktionsmenü einer Zeile.
const menuRow = ref<string | null>(null)
const accessible = useOrganizationAccessible()
watch(accessible, (value) => { if (!value) menuRow.value = null })
const mode = ref<'create' | 'edit' | 'add'>('create')
const editing = ref<ManagedUser | null>(null)
const ownAccount = computed(() => mode.value === 'add' && editing.value?.id === user.value.id)
const selectableOrganizations = computed(() =>
  assignableOrganizations(organizations.value, ownAccount.value, memberOrganizations(user.value.organizations).map(org => org.id)))
const confirmationOpen = ref(false)
const visibleConfirmation = useAccessibleDialog(confirmationOpen)
const pending = ref<{ row: ManagedUser; action: 'admin' | 'status' | 'remove'; org?: string } | null>(null)
const confirmTitle = computed(() => {
  const p = pending.value
  if (!p) return 'Änderung bestätigen'
  if (p.action === 'remove') return platform.value ? 'Benutzerkonto löschen?' : 'Mitglied entfernen?'
  if (p.action === 'status') return p.row.isActive ? 'Benutzer sperren?' : 'Benutzer entsperren?'
  return p.row.isPlatformAdmin ? 'Administratorrechte entziehen?' : 'Administratorrechte vergeben?'
})
const confirmDescription = computed(() => {
  const p = pending.value
  if (!p) return ''
  const name = `${p.row.firstName} ${p.row.lastName}`
  if (p.action === 'remove') return platform.value ? `${name} verliert dauerhaft den Zugang. Alle Mitgliedschaften und Rollen werden entfernt.` : `${name} verliert den Zugriff auf diese Organisation. Das globale Konto bleibt bestehen.`
  if (p.action === 'status') return p.row.isActive ? `${name} verliert den Zugriff auf alle Organisationen.` : `${name} kann sich wieder anmelden.`
  return `${name}: Die Administratorrechte werden plattformweit geändert.`
})
const valid = computed(() => mode.value === 'add' ? !!form.value.organizationId : !!form.value.firstName.trim() && !!form.value.lastName.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.value.email.trim()) && (mode.value === 'edit' || isValidPassword(form.value.initialPassword)))
function message(e: unknown) {
  const response = e as { data?: { detail?: string; title?: string }; statusCode?: number }
  return response.data?.detail || (response.statusCode === 403 ? 'Du hast keine Berechtigung für diese Aktion.' : 'Die Anfrage konnte nicht abgeschlossen werden.')
}
async function load(append = false) {
  const version = ++loadVersion
  if (!platform.value && !organizationId.value) { rows.value = []; cursor.value = null; loading.value = false; return }
  loading.value = true; error.value = ''
  if (!append) { rows.value = []; cursor.value = null }
  try {
    const [org, query, after] = [organizationId.value, appliedSearch.value, append ? cursor.value ?? undefined : undefined]
    const result = await withAccess(ownScope.value, () => api.list(org, query, after), { reload: true })
    if (version !== loadVersion) return
    rows.value = append ? [...rows.value, ...result.items] : result.items
    cursor.value = result.nextCursor
  } catch (e) { if (version === loadVersion) error.value = message(e) }
  finally { if (version === loadVersion) loading.value = false }
}
async function initialize() {
  if (loading.value || saving.value) return
  organizationError.value = ''
  if (platform.value) {
    loading.value = true
    try { organizations.value = await api.organizations() }
    catch (e) {
      organizations.value = []
      organizationError.value = message(e)
    }
  }
  await load()
}
onMounted(initialize)
watch(organizationId, () => { modalOpen.value = false; rolesMember.value = null; confirmationOpen.value = false; search.value = ''; appliedSearch.value = ''; void load() })
watch(modalOpen, open => { if (!open) { form.value.initialPassword = ''; modalError.value = '' } })
function runSearch() { appliedSearch.value = search.value.trim(); void load() }
function openModal() { savedForm.value = { ...form.value }; modalError.value = ''; modalOpen.value = true }
function openCreate() { mode.value = 'create'; editing.value = null; form.value = blankForm(); form.value.organizationId = organizationId.value ?? ''; openModal() }
function openEdit(row: ManagedUser) { mode.value = 'edit'; editing.value = row; form.value = { ...blankForm(), firstName: row.firstName, lastName: row.lastName, email: row.email }; openModal() }
function openAdd(row: ManagedUser) { mode.value = 'add'; editing.value = row; form.value = blankForm(); openModal() }
/** Name und E-Mail gelten in jeder Organisation des Kontos; das Backend verlangt für jede fremde eine Freigabe. */
async function organizationsOf(row: ManagedUser): Promise<AccessOrganization[]> {
  if (!platformAdmin.value || row.id === user.value.id) return ownScope.value
  return [...ownScope.value, ...(await api.get(row.id)).memberOrganizations]
}
async function save() {
  if (!valid.value || saving.value || !canManage.value) return
  saving.value = true; modalError.value = ''
  const [org, row, values] = [organizationId.value, editing.value, { ...form.value }]
  const chosen = platform.value ? organizations.value.filter(item => item.id === values.organizationId) : ownScope.value
  try {
    if (mode.value === 'create') await withAccess(chosen, () => api.create(org, values))
    else if (mode.value === 'edit' && row) await withAccess(await organizationsOf(row), () => api.update(org, row.id, values))
    else if (mode.value === 'add' && row) await withAccess(chosen, () => api.addMember(row.id, values.organizationId, values.organizationAdmin))
    modalOpen.value = false
    await load()
  } catch (e) { modalError.value = message(e) }
  finally { saving.value = false }
}
const rolesMember = ref<ManagedUser | null>(null)
const rolesOpen = computed({ get: () => !!rolesMember.value, set: open => { if (!open) rolesMember.value = null } })
function ask(row: ManagedUser, action: 'admin' | 'status' | 'remove') { pending.value = { row, action, org: organizationId.value }; confirmationOpen.value = true }
async function confirm() {
  const p = pending.value
  if (!p || saving.value || !canManage.value) return
  pending.value = null; saving.value = true; error.value = ''
  try {
    if (p.action === 'admin') await api.platformAdmin(p.row.id, !p.row.isPlatformAdmin)
    else if (p.action === 'status') await api.status(p.row.id, !p.row.isActive)
    else await withAccess(ownScope.value, () => api.remove(p.org, p.row.id))
    await load()
  } catch (e) { error.value = message(e) }
  finally { saving.value = false }
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4 py-4">
    <div class="flex flex-wrap items-end gap-3">
      <div v-if="platform || organizationId" class="flex flex-1 items-center gap-2">
        <SearchInput v-model="search" placeholder="Name oder E-Mail suchen …" :disabled="loading || saving" @keydown.enter="runSearch" />
        <Button variant="outline" :disabled="loading || saving" @click="runSearch">Suchen</Button>
      </div>
      <Button v-if="canManage" :disabled="loading || saving" @click="openCreate"><Plus class="size-4" /> Benutzer anlegen</Button>
    </div>
    <p v-if="organizationError" role="alert" class="text-sm text-destructive">
      {{ organizationError }} <Button variant="outline" size="sm" :disabled="loading || saving" @click="initialize">Erneut versuchen</Button>
    </p>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }} <Button variant="outline" size="sm" :disabled="loading || saving" @click="initialize">Erneut versuchen</Button></p>
    <p v-if="!platform && !organizationId" class="text-sm text-muted-foreground">Wähle eine Organisation aus, um ihre Mitglieder zu verwalten.</p>
    <p v-if="loading && !rows.length" role="status" class="text-sm text-muted-foreground">Benutzer werden geladen …</p>
    <DataTable v-if="platform || organizationId" :columns="columns" :empty="!rows.length" table-class="min-w-[640px]">
      <template #empty>
        <div class="flex flex-col items-center gap-2 p-8 text-muted-foreground"><Users class="size-6" /><span>{{ loading ? 'Wird geladen …' : error ? 'Daten nicht verfügbar' : 'Keine Benutzer gefunden' }}</span></div>
      </template>
      <TableBody>
        <TableRow v-for="row in rows" :key="row.id">
          <TableCell><div class="truncate font-medium">{{ row.firstName }} {{ row.lastName }}</div><div class="truncate text-xs text-muted-foreground">{{ row.email }}</div></TableCell>
          <TableCell>
            <div v-if="platform" class="flex flex-col items-start gap-1"><Badge v-if="row.isPlatformAdmin" variant="secondary">Plattformadmin</Badge><span class="truncate text-sm">{{ row.organizations || 'Keine Organisation' }}</span></div>
            <div v-else class="flex flex-wrap gap-1"><Badge v-for="role in row.roles" :key="role.id" variant="secondary">{{ role.name }}</Badge><span v-if="!row.roles.length" class="text-sm text-muted-foreground">Keine Rolle</span></div>
          </TableCell>
          <TableCell><Badge :variant="row.isActive && (!row.membershipStatus || row.membershipStatus === 'active') ? 'secondary' : 'outline'">{{ !row.isActive ? 'Gesperrt' : row.membershipStatus === 'invited' ? 'Eingeladen' : row.membershipStatus === 'suspended' ? 'Suspendiert' : 'Aktiv' }}</Badge></TableCell>
          <TableCell>
            <DropdownMenu v-if="canManage" :open="menuRow === row.id" @update:open="open => { menuRow = open ? row.id : null }">
              <DropdownMenuTrigger as-child><Button size="icon" variant="ghost" :disabled="loading || saving" :aria-label="`Aktionen für ${row.firstName} ${row.lastName}`"><Ellipsis class="size-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem @select="openEdit(row)">Bearbeiten</DropdownMenuItem>
                <DropdownMenuItem v-if="!platform" @select="rolesMember = row">Rollen ändern</DropdownMenuItem>
                <DropdownMenuItem v-if="platform && organizations.length && row.isActive" @select="openAdd(row)">Organisation hinzufügen</DropdownMenuItem>
                <DropdownMenuItem v-if="platform && row.id !== user.id && (row.isPlatformAdmin || (row.isActive && row.hasPassword))" @select="ask(row, 'admin')">{{ row.isPlatformAdmin ? 'Adminrechte entziehen' : 'Zum Admin ernennen' }}</DropdownMenuItem>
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
    <AppModal v-model:open="visibleModal" :title="mode === 'create' ? 'Benutzer anlegen' : mode === 'edit' ? 'Benutzer bearbeiten' : 'Organisation hinzufügen'" :loading="saving" :disabled="!valid" @save="save">
      <div class="flex flex-col gap-4">
        <p v-if="modalError" role="alert" class="text-sm text-destructive">{{ modalError }}</p>
        <template v-if="mode !== 'add'">
          <div class="grid gap-3 sm:grid-cols-2"><div class="flex flex-col gap-2"><Label for="admin-firstname">Vorname</Label><Input id="admin-firstname" v-model="form.firstName" maxlength="100" /></div><div class="flex flex-col gap-2"><Label for="admin-lastname">Nachname</Label><Input id="admin-lastname" v-model="form.lastName" maxlength="100" /></div></div>
          <div class="flex flex-col gap-2"><Label for="admin-email">E-Mail-Adresse</Label><Input id="admin-email" v-model="form.email" type="email" maxlength="254" /></div>
          <div v-if="mode === 'create'" class="flex flex-col gap-2"><Label for="admin-password">Initiales Passwort</Label><Input id="admin-password" v-model="form.initialPassword" type="password" autocomplete="new-password" minlength="15" maxlength="1024" /><p class="text-xs text-muted-foreground">Mindestens 15 Zeichen. Das Passwort sicher und getrennt übermitteln.</p></div>
        </template>
        <template v-if="mode !== 'edit'">
          <div v-if="platform" class="flex flex-col gap-2"><Label for="admin-org">Organisation</Label><Select :model-value="form.organizationId || 'none'" @update:model-value="value => { form.organizationId = value === 'none' ? '' : String(value); if (!form.organizationId) form.organizationAdmin = false }"><SelectTrigger id="admin-org" :disabled="!selectableOrganizations.length"><SelectValue placeholder="Organisation wählen" /></SelectTrigger><SelectContent><SelectItem v-if="mode === 'create'" value="none">Keine Organisation</SelectItem><SelectItem v-for="org in selectableOrganizations" :key="org.id" :value="org.id">{{ org.name }}</SelectItem></SelectContent></Select><p v-if="ownAccount" class="text-xs text-muted-foreground">In fremde Organisationen kannst du dich nicht selbst eintragen. Das muss dort ein Admin übernehmen.</p></div>
          <p v-else class="text-sm text-muted-foreground">Organisation: {{ managedOrganization?.name }}</p>
          <div v-if="!platform || form.organizationId" class="flex items-center justify-between gap-3"><Label for="admin-org-role">Organisationsadmin / Stammesvorstand</Label><Switch id="admin-org-role" v-model="form.organizationAdmin" /></div>
          <div v-if="platform && mode === 'create'" class="flex items-center justify-between gap-3"><Label for="admin-platform-role">Plattformadministrator</Label><Switch id="admin-platform-role" v-model="form.platformAdmin" /></div>
          <p v-if="form.platformAdmin" class="text-sm text-destructive">Dieser Benutzer erhält globale Administrationsrechte.</p>
        </template>
      </div>
    </AppModal>
    <MemberRolesModal v-if="rolesMember && organizationId" :key="rolesMember.id" v-model:open="rolesOpen" :organization-id="organizationId" :member="rolesMember" @saved="load()" />
    <UnsavedChangesGuard :dirty="modalDirty" />
    <ConfirmDialog v-model:open="visibleConfirmation" :title="confirmTitle" :description="confirmDescription" confirm-label="Bestätigen" :destructive="pending?.action !== 'admin'" @confirm="confirm" />
  </div>
</template>
