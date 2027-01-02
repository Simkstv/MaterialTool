<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RefreshCw, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TableBody, TableCell, TableRow } from '@/components/ui/table'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import {
  ACCOUNT_REQUEST_MAX_REASON_LENGTH,
  type AccountRequestRecord,
  type AccountRequestStatus,
  accountRequestErrorMessage,
  isValidRejectionReason,
} from '@/lib/accountRequests'
import { formatDateDe } from '@/lib/format'
import {
  ORGANIZATION_NAME_MAX_LENGTH,
  ORGANIZATION_SLUG_MAX_LENGTH,
  isValidOrganizationName,
  isValidOrganizationSlug,
  suggestOrganizationSlug,
} from '@/lib/organizationSlug'
import { accountRequestApi } from '@/services/accountRequestApi'

const props = withDefaults(defineProps<{
  platform: boolean
  /** Nur in der Tool-Verwaltung: Anfragen für neue Organisationen statt für Accounts. */
  newOrganizations?: boolean
}>(), {
  newOrganizations: false,
})
/** Nach jeder Entscheidung, damit Zähler außerhalb der Liste stimmen. */
const emit = defineEmits<{ changed: [] }>()
const { user, activeOrganizationId, frontendOnly } = useCurrentUser()
const { canAccessRoute } = usePermissions()
const { withAccess } = useOrganizationAccess()

const allowed = computed(() => !frontendOnly
  && canAccessRoute(!props.platform
    ? '/admin/AccountRequests'
    : props.newOrganizations ? '/toolverwaltung/OrganizationRequests' : '/toolverwaltung/AccountRequests'))
const requestsLabel = computed(() => props.newOrganizations ? 'Organisationsanfragen' : 'Account-Anfragen')
const organizationId = computed(() => props.platform ? null : activeOrganizationId.value || null)
// Changes with the signed-in user and the organization, null without access.
const context = computed(() => allowed.value && (props.platform || organizationId.value)
  ? JSON.stringify([user.value.id, organizationId.value])
  : null)

const statusLabels: Record<AccountRequestStatus, string> = {
  pending: 'Offen', approved: 'Genehmigt', rejected: 'Abgelehnt',
}
const statusVariants = { pending: 'secondary', approved: 'success', rejected: 'outline' } as const
const status = ref<AccountRequestStatus | 'all'>('pending')
const search = ref('')
const rows = ref<AccountRequestRecord[]>([])
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const approveOpen = ref(false)
const rejectOpen = ref(false)
const createOpen = ref(false)
const organizationName = ref('')
const organizationSlug = ref('')
const createError = ref('')
const validOrganization = computed(() =>
  isValidOrganizationName(organizationName.value) && isValidOrganizationSlug(organizationSlug.value))
const selected = ref<AccountRequestRecord | null>(null)
const reason = ref('')
const rejectError = ref('')
const deleteOpen = ref(false)
let controller: AbortController | undefined

const columns = computed(() => [
  { key: 'person', label: 'Person', colClass: 'w-64' },
  ...(props.platform ? [{ key: 'organization', label: 'Organisation', colClass: 'w-44' }] : []),
  { key: 'created', label: 'Angefragt am', colClass: 'w-40' },
  { key: 'status', label: 'Status', colClass: 'w-64' },
  { key: 'actions', label: '', colClass: 'w-56' },
])
const visibleRows = computed(() => {
  const term = search.value.trim().toLowerCase()
  if (!term) return rows.value
  return rows.value.filter(row =>
    [`${row.firstName} ${row.lastName}`, row.email, props.platform ? row.organizationName : '']
      .some(value => value.toLowerCase().includes(term)))
})
const emptyText = computed(() => {
  if (loading.value) return `${requestsLabel.value} werden geladen …`
  if (error.value) return 'Daten nicht verfügbar.'
  if (search.value.trim()) return `Keine passenden ${requestsLabel.value} gefunden.`
  return status.value === 'pending' ? `Keine offenen ${requestsLabel.value}.` : `Keine ${requestsLabel.value} vorhanden.`
})
const selectedName = computed(() => selected.value ? fullName(selected.value) : '')

function fullName(row: AccountRequestRecord) {
  return `${row.firstName} ${row.lastName}`
}

/** Anfragen für neue Organisationen gehören noch zu keiner und brauchen keine Freigabe. */
function organizationsOf(row: AccountRequestRecord) {
  return row.organizationId === null ? [] : [{ id: row.organizationId, name: row.organizationName }]
}

function formatTime(value: string) {
  return formatDateDe(value, { dateStyle: 'medium', timeStyle: 'short' })
}

async function load() {
  controller?.abort()
  if (!context.value) {
    rows.value = []
    loading.value = false
    return
  }
  const current = controller = new AbortController()
  const filter = status.value === 'all' ? undefined : status.value
  loading.value = true
  error.value = ''
  try {
    const items = organizationId.value
      ? await accountRequestApi.list(organizationId.value, filter, current.signal)
      : (await accountRequestApi.listForPlatform(filter, current.signal))
          .filter(item => item.isNewOrganization === props.newOrganizations)
    if (!current.signal.aborted) rows.value = items
  }
  catch (e) {
    if (current.signal.aborted) return
    rows.value = []
    error.value = accountRequestErrorMessage(e, `Die ${requestsLabel.value} konnten nicht geladen werden.`)
  }
  finally {
    if (controller === current) loading.value = false
  }
}

function openApprove(row: AccountRequestRecord) {
  selected.value = row
  if (row.organizationId === null) {
    organizationName.value = row.organizationName
    organizationSlug.value = suggestOrganizationSlug(row.organizationName)
    createError.value = ''
    createOpen.value = true
    return
  }
  approveOpen.value = true
}

function openReject(row: AccountRequestRecord) {
  selected.value = row
  reason.value = ''
  rejectError.value = ''
  rejectOpen.value = true
}

function openDelete(row: AccountRequestRecord) {
  selected.value = row
  deleteOpen.value = true
}

async function deleteRequest() {
  const row = selected.value
  if (!row || saving.value) return
  saving.value = true
  let failure = ''
  try {
    await withAccess(organizationsOf(row), () => accountRequestApi.deleteNewOrganizationRequest(row.id))
    toast.success(`Die Anfrage für ${row.organizationName} wurde gelöscht.`)
  }
  catch (e) {
    failure = accountRequestErrorMessage(e, 'Die Anfrage konnte nicht gelöscht werden.')
  }
  saving.value = false
  emit('changed')
  await load()
  if (failure) error.value = failure
}

async function approve() {
  const row = selected.value
  const organization = row?.organizationId
  if (!row || !organization || saving.value) return
  saving.value = true
  let failure = ''
  try {
    await withAccess(organizationsOf(row), () => accountRequestApi.approve(organization, row.id))
    toast.success(`${fullName(row)} kann sich jetzt anmelden.`)
  }
  catch (e) {
    failure = accountRequestErrorMessage(e, 'Die Account-Anfrage konnte nicht genehmigt werden.')
  }
  saving.value = false
  emit('changed')
  await load()
  if (failure) error.value = failure
}

async function approveNewOrganization() {
  const row = selected.value
  if (!row || saving.value || !validOrganization.value) return
  saving.value = true
  createError.value = ''
  try {
    const name = organizationName.value.trim()
    await accountRequestApi.approveNewOrganization(row.id, { name, slug: organizationSlug.value })
    createOpen.value = false
    toast.success(`${name} wurde angelegt. ${fullName(row)} kann sich jetzt anmelden.`)
  }
  catch (e) {
    createError.value = accountRequestErrorMessage(e, 'Die Organisation konnte nicht angelegt werden.')
  }
  saving.value = false
  emit('changed')
  await load()
}

async function reject() {
  const row = selected.value
  if (!row || saving.value) return
  if (!isValidRejectionReason(reason.value)) {
    rejectError.value = `Die Begründung darf maximal ${ACCOUNT_REQUEST_MAX_REASON_LENGTH} Zeichen lang sein.`
    return
  }
  saving.value = true
  rejectError.value = ''
  try {
    await withAccess(organizationsOf(row), () => accountRequestApi.reject(row.organizationId, row.id, reason.value))
    rejectOpen.value = false
    toast.success(`Die Anfrage von ${fullName(row)} wurde abgelehnt.`)
  }
  catch (e) {
    rejectError.value = accountRequestErrorMessage(e, 'Die Anfrage konnte nicht abgelehnt werden.')
  }
  saving.value = false
  emit('changed')
  await load()
}

useRealtimeEvents({
  target: computed(() => context.value && organizationId.value ? { organizationId: organizationId.value } : null),
  onEvent(event) { if (event.type === 'account_request.changed') void load() },
  onReconnect: () => void load(),
})
watch(context, () => {
  approveOpen.value = false
  createOpen.value = false
  rejectOpen.value = false
  deleteOpen.value = false
  selected.value = null
  rows.value = []
  void load()
})
watch(status, () => void load())
onMounted(load)
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-4 py-4">
    <p v-if="!context" role="status" class="text-sm text-muted-foreground">
      {{ requestsLabel }} benötigen eine Backend-Verbindung, eine aktive Organisation und die entsprechende Berechtigung.
    </p>
    <template v-else>
      <div class="flex flex-wrap items-center gap-2">
        <Select v-model="status">
          <SelectTrigger aria-label="Nach Status filtern" class="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="(label, value) in statusLabels" :key="value" :value="value">{{ label }}</SelectItem>
            <SelectItem value="all">Alle</SelectItem>
          </SelectContent>
        </Select>
        <SearchInput
          v-model="search"
          :aria-label="`${requestsLabel} durchsuchen`"
          :placeholder="platform ? 'Name, E-Mail, Organisation …' : 'Name oder E-Mail …'"
        />
        <Button variant="outline" class="sm:ml-auto" :disabled="loading || saving" @click="load">
          <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
        </Button>
      </div>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <DataTable :columns="columns" :empty="!visibleRows.length" table-class="min-w-[56rem]">
        <template #empty>
          <p class="p-6 text-center text-sm text-muted-foreground" role="status">{{ emptyText }}</p>
        </template>
        <TableBody>
          <TableRow v-for="row in visibleRows" :key="row.id" class="h-14">
            <TableCell>
              <div class="truncate font-medium">{{ fullName(row) }}</div>
              <div class="truncate text-xs text-muted-foreground" :title="row.email">{{ row.email }}</div>
            </TableCell>
            <TableCell v-if="platform" class="truncate" :title="row.organizationName">{{ row.organizationName }}</TableCell>
            <TableCell>{{ formatTime(row.createdAt) }}</TableCell>
            <TableCell class="whitespace-normal">
              <Badge :variant="statusVariants[row.status]">{{ statusLabels[row.status] }}</Badge>
              <div v-if="row.reviewedAt" class="mt-1 text-xs text-muted-foreground">
                {{ formatTime(row.reviewedAt) }}{{ row.reviewedByName ? ` · ${row.reviewedByName}` : '' }}
              </div>
              <div v-if="row.rejectionReason" class="mt-1 break-words text-xs text-muted-foreground">
                Begründung: {{ row.rejectionReason }}
              </div>
            </TableCell>
            <TableCell>
              <div class="flex justify-end gap-2">
                <Button
                  v-if="newOrganizations && row.organizationId === null"
                  size="icon-sm"
                  variant="ghost"
                  :disabled="saving"
                  :aria-label="`Anfrage für ${row.organizationName} löschen`"
                  @click="openDelete(row)"
                >
                  <Trash2 class="size-4 text-destructive" />
                </Button>
                <template v-if="row.status === 'pending'">
                  <Button size="sm" variant="outline" :disabled="saving" :aria-label="`Anfrage von ${fullName(row)} ablehnen`" @click="openReject(row)">Ablehnen</Button>
                  <Button size="sm" :disabled="saving" :aria-label="`Anfrage von ${fullName(row)} genehmigen`" @click="openApprove(row)">Genehmigen</Button>
                </template>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </DataTable>
    </template>

    <ConfirmDialog
      v-model:open="approveOpen"
      title="Account-Anfrage genehmigen?"
      :description="`${selectedName} (${selected?.email ?? ''}) erhält ein Konto und wird Mitglied von ${selected?.organizationName ?? ''}. Es wird keine E-Mail verschickt, sag der Person bitte selbst Bescheid.`"
      confirm-label="Genehmigen"
      :destructive="false"
      @confirm="approve"
    />
    <ConfirmDialog
      v-model:open="deleteOpen"
      title="Organisationsanfrage löschen?"
      :description="`Die Anfrage von ${selectedName} für ${selected?.organizationName ?? ''} wird endgültig entfernt. Es wird keine Organisation und kein Konto angelegt.`"
      @confirm="deleteRequest"
    />
    <AppModal
      v-model:open="createOpen"
      title="Neue Organisation genehmigen"
      save-label="Genehmigen"
      :loading="saving"
      :disabled="!validOrganization"
      @save="approveNewOrganization"
    >
      <div class="flex flex-col gap-4">
        <p class="text-sm">
          Die Organisation wird angelegt. {{ selectedName }} ({{ selected?.email }}) erhält ein Konto und wird Organisationsadmin.
          Es wird keine E-Mail verschickt, sag der Person bitte selbst Bescheid.
        </p>
        <div class="flex flex-col gap-2">
          <Label for="request-org-name">Name</Label>
          <Input id="request-org-name" v-model="organizationName" :maxlength="ORGANIZATION_NAME_MAX_LENGTH" :disabled="saving" />
        </div>
        <div class="flex flex-col gap-2">
          <Label for="request-org-slug">Eindeutige Kennung</Label>
          <Input id="request-org-slug" v-model="organizationSlug" :maxlength="ORGANIZATION_SLUG_MAX_LENGTH" :disabled="saving" aria-describedby="request-org-slug-hint" />
          <p id="request-org-slug-hint" class="text-xs text-muted-foreground">Nur Kleinbuchstaben, Zahlen und einzelne Bindestriche.</p>
        </div>
        <p v-if="createError" role="alert" class="text-sm text-destructive">{{ createError }}</p>
      </div>
    </AppModal>
    <AppModal v-model:open="rejectOpen" :title="newOrganizations ? 'Organisationsanfrage ablehnen' : 'Account-Anfrage ablehnen'" size="sm" :loading="saving">
      <form id="reject-account-request" class="flex flex-col gap-4" @submit.prevent="reject">
        <p class="text-sm">{{ selectedName }} erhält kein Konto. Eine neue Anfrage bleibt möglich.</p>
        <div class="flex flex-col gap-2">
          <Label for="account-request-reason">Begründung (optional)</Label>
          <Input
            id="account-request-reason"
            v-model="reason"
            :maxlength="ACCOUNT_REQUEST_MAX_REASON_LENGTH"
            aria-describedby="account-request-reason-hint"
          />
          <p id="account-request-reason-hint" class="text-xs text-muted-foreground">Nur für Admins sichtbar.</p>
        </div>
        <p v-if="rejectError" role="alert" class="text-sm text-destructive">{{ rejectError }}</p>
      </form>
      <template #footer>
        <Button variant="outline" :disabled="saving" @click="rejectOpen = false">Abbrechen</Button>
        <Button type="submit" form="reject-account-request" variant="destructive" :disabled="saving">
          {{ saving ? 'Wird abgelehnt …' : 'Ablehnen' }}
        </Button>
      </template>
    </AppModal>
  </div>
</template>
