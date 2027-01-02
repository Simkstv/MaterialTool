<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import DataTable from '@/components/common/DataTable.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TableBody, TableCell, TableRow } from '@/components/ui/table'
import { auditLogApi, type AuditScope, type AuditEntry, type AuditQuery, type AuditDetail, type AuditOrganization } from '@/services/auditLogApi'
import { auditActionLabel, auditDetailRows, auditTargetLabel, groupAuditActions } from '@/lib/auditLabels'
import { AccessDeclinedError, type AccessOrganization } from '@/lib/organizationAccess'
import { auditDateRangeValid, formatAuditTime } from '@/lib/auditLog'

const props = defineProps<{
  platform: boolean
  /** Nur in der Tool-Verwaltung: auf eine Organisation festgelegt, ohne Auswahl. */
  organizationId?: string
  organizationName?: string
}>()
const { user, activeOrganization, frontendOnly } = useCurrentUser()
const { canAccessRoute } = usePermissions()
const { ensureAccess, withAccess } = useOrganizationAccess()
const route = computed(() => props.platform ? '/toolverwaltung/AuditLog' : '/admin/AuditLog')
const allowed = computed(() => !frontendOnly && canAccessRoute(route.value))
const context = computed(() => allowed.value
  ? JSON.stringify([user.value.id, props.platform ? 'platform' : activeOrganization.value?.id ?? null]) : null)
const defaultOrganization = props.organizationId ?? 'all'
const organization = ref(defaultOrganization)
const organizations = ref<AuditOrganization[]>([])
// Bleibt auch bekannt, wenn die Filterliste gerade leer ist.
const chosen = ref<AccessOrganization | null>(null)
const actions = ref<string[]>([])
const actionGroups = computed(() => groupAuditActions(actions.value))
const blank = (): AuditQuery => ({ search: '', action: '', from: '', to: '' })
const draft = ref<AuditQuery>(blank())
const applied = ref<AuditQuery>(blank())
// Select kennt keinen leeren Wert.
const selectedAction = computed({
  get: () => draft.value.action || 'all',
  set: (value) => { draft.value.action = value === 'all' ? '' : value },
})
const rows = ref<AuditEntry[]>([])
const cursor = ref<string | null>(null)
const loading = ref(false)
const filtersLoading = ref(false)
const error = ref('')
const filtersError = ref('')
const detailOpen = ref(false)
const visibleDetail = useAccessibleDialog(detailOpen)
const actionsOpen = ref(false)
const visibleActions = useAccessibleDialog(actionsOpen)
const accessible = useOrganizationAccessible()
const detailLoading = ref(false)
const detailError = ref('')
const detail = ref<AuditDetail | null>(null)
let generation = 0
let filterGeneration = 0
let selectGeneration = 0
let detailGeneration = 0
let listController: AbortController | undefined
let filterController: AbortController | undefined
let detailController: AbortController | undefined

const scope = computed<AuditScope | null>(() => {
  if (!context.value) return null
  if (props.platform) return { platform: true, organizationId: organization.value === 'all' ? undefined : organization.value }
  const id = activeOrganization.value?.id
  return id ? { platform: false, organizationId: id } : null
})
/** Organisationen, für die eine Abfrage der Tool-Verwaltung eine Freigabe braucht. */
const scopeOrganizations = computed<AccessOrganization[]>(() => {
  if (!props.platform || organization.value === 'all') return []
  if (organization.value === props.organizationId) return [{ id: organization.value, name: props.organizationName ?? `Organisation ${organization.value}` }]
  return chosen.value ? [chosen.value] : []
})
// Die Auswahl gilt erst mit Zugriff; bei Abbruch bleibt die bisherige stehen.
const selectedOrganization = computed({
  get: () => organization.value,
  set: (value) => { void selectOrganization(value) },
})
async function selectOrganization(id: string) {
  const ticket = ++selectGeneration
  const target = organizations.value.find(org => org.id === id)
  if (target && !await ensureAccess(target)) return
  if (ticket !== selectGeneration) return
  chosen.value = target ?? null
  organization.value = id
}
// Nur die plattformweite Liste enthält mehrere Organisationen.
const showOrganization = props.platform && !props.organizationId
const columns = [
  { key: 'time', label: 'Protokollzeit', colClass: 'w-48' },
  { key: 'org', label: 'Organisation', colClass: 'w-44' },
  { key: 'actor', label: 'Ausgeführt von', colClass: 'w-44' },
  { key: 'action', label: 'Aktion', colClass: 'w-64' },
  { key: 'target', label: 'Ziel', colClass: 'w-40' },
  { key: 'details', label: 'Details', colClass: 'w-28' },
].filter(column => column.key !== 'org' || showOrganization)
function message(e: unknown, fallback: string) {
  const data = (e as { data?: { message?: unknown; detail?: unknown } })?.data
  return typeof data?.detail === 'string' ? data.detail : typeof data?.message === 'string' ? data.message : fallback
}
function isAccessDenied(e: unknown) {
  const failure = e as { statusCode?: number; status?: number }
  const status = failure?.statusCode ?? failure?.status
  return status === 401 || status === 403
}
/** Zugriff abgelaufen und nicht neu gestartet: zurück zur Gesamtliste. */
function leaveOrganization() {
  if (organization.value === defaultOrganization) return false
  selectGeneration++
  organization.value = defaultOrganization
  return true
}
function closeDetail() {
  detailGeneration++
  detailController?.abort()
  detailOpen.value = false
  detail.value = null
  detailLoading.value = false
  detailError.value = ''
}
function clearRows() {
  generation++
  listController?.abort()
  rows.value = []
  cursor.value = null
  error.value = ''
  loading.value = false
  closeDetail()
}
function reset() {
  clearRows()
  filterGeneration++
  filterController?.abort()
  selectGeneration++
  organization.value = defaultOrganization
  organizations.value = []
  actions.value = []
  draft.value = blank()
  applied.value = blank()
  filtersLoading.value = false
  filtersError.value = ''
}
async function loadFilters() {
  const current = scope.value
  if (!current) return
  const ticket = ++filterGeneration
  filterController?.abort()
  const { signal } = filterController = new AbortController()
  filtersLoading.value = true
  filtersError.value = ''
  try {
    const data = await withAccess(scopeOrganizations.value, () => auditLogApi.filters(current, signal), { reload: true })
    if (ticket !== filterGeneration) return
    organizations.value = data.organizations
    actions.value = data.actions
  }
  catch (e) {
    if (ticket === filterGeneration) {
      if (e instanceof AccessDeclinedError && leaveOrganization()) return
      organizations.value = []
      actions.value = []
      if (isAccessDenied(e)) clearRows()
      filtersError.value = message(e, 'Die Filter konnten nicht geladen werden.')
    }
  }
  finally { if (ticket === filterGeneration) filtersLoading.value = false }
}
async function load(append = false) {
  const current = scope.value
  if (!current || (append && !cursor.value)) return
  if (!append) clearRows()
  const ticket = ++generation
  listController?.abort()
  const { signal } = listController = new AbortController()
  const [query, before] = [applied.value, append ? cursor.value ?? undefined : undefined]
  loading.value = true
  error.value = ''
  try {
    const data = await withAccess(scopeOrganizations.value, () => auditLogApi.list(current, query, before, signal), { reload: true })
    if (ticket !== generation) return
    rows.value = append ? [...rows.value, ...data.items] : data.items
    cursor.value = data.nextCursor
  }
  catch (e) {
    if (ticket === generation) {
      if (e instanceof AccessDeclinedError && leaveOrganization()) return
      // Do not retain potentially unauthorized data after a failed authorization check.
      rows.value = []
      cursor.value = null
      closeDetail()
      if (isAccessDenied(e)) {
        filterGeneration++
        filterController?.abort()
        filtersLoading.value = false
        organizations.value = []
        actions.value = []
      }
      error.value = message(e, 'Das Änderungsprotokoll konnte nicht geladen werden.')
    }
  }
  finally { if (ticket === generation) loading.value = false }
}
function apply() {
  if (!auditDateRangeValid(draft.value.from, draft.value.to)) {
    error.value = 'Bitte überprüfe den Datumsbereich.'
    return
  }
  applied.value = { ...draft.value, search: draft.value.search.trim() }
  void load()
}
function resetFilters() {
  draft.value = blank()
  applied.value = blank()
  if (organization.value !== defaultOrganization) organization.value = defaultOrganization
  else { void loadFilters(); void load() }
}
async function showDetail(entry: AuditEntry) {
  const current = scope.value
  if (!current) return
  closeDetail()
  const ticket = ++detailGeneration
  // Auch in der Gesamtliste gehört der Eintrag zu seiner Organisation. Erst fragen, dann öffnen.
  const owners = props.platform && entry.organizationId
    ? [{ id: entry.organizationId, name: entry.organizationName || 'Organisation ' + entry.organizationId }] : []
  if (owners[0] && !await ensureAccess(owners[0])) return
  if (ticket !== detailGeneration) return
  const { signal } = detailController = new AbortController()
  detailOpen.value = true
  detailLoading.value = true
  try {
    const data = await withAccess(owners, () => auditLogApi.detail(current, entry.id, signal), { reload: true })
    if (ticket === detailGeneration && detailOpen.value) detail.value = data
  }
  catch (e) {
    if (ticket === detailGeneration && detailOpen.value) {
      if (isAccessDenied(e)) {
        clearRows()
        filterGeneration++
        filterController?.abort()
        filtersLoading.value = false
        organizations.value = []
        actions.value = []
        error.value = message(e, 'Du hast keinen Zugriff mehr auf das Änderungsprotokoll.')
      }
      else detailError.value = message(e, 'Die Details konnten nicht geladen werden.')
    }
  }
  finally { if (ticket === detailGeneration) detailLoading.value = false }
}
watch(accessible, (value) => { if (!value) { closeDetail(); actionsOpen.value = false } })
watch(detailOpen, open => { if (!open) closeDetail() }, { flush: 'sync' })
watch(context, () => { reset(); void loadFilters(); void load() }, { flush: 'sync' })
watch(organization, () => {
  if (!props.platform || !context.value) return
  draft.value.action = ''
  applied.value = { ...applied.value, action: '' }
  actions.value = []
  void loadFilters()
  void load()
}, { flush: 'sync' })
onMounted(() => { void loadFilters(); void load() })
onBeforeUnmount(() => { generation++; filterGeneration++; detailGeneration++; listController?.abort(); filterController?.abort(); detailController?.abort() })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-4 py-4">
    <p v-if="!allowed" role="status" class="text-sm text-muted-foreground">Das Änderungsprotokoll benötigt eine Backend-Verbindung und die entsprechende Berechtigung.</p>
    <template v-else>
      <form class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" @submit.prevent="apply">
        <div class="flex flex-col gap-2">
          <Label for="audit-search">Suche</Label>
          <SearchInput id="audit-search" v-model="draft.search" aria-label="Suche nach Aktion, Person oder Ziel" placeholder="Aktion, Person, Ziel …" />
        </div>
        <div v-if="platform && !organizationId" class="flex flex-col gap-2">
          <Label for="audit-org">Organisation</Label>
          <Select v-model="selectedOrganization">
            <SelectTrigger id="audit-org" class="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle inkl. globale Ereignisse</SelectItem>
              <SelectItem v-for="org in organizations" :key="org.id" :value="org.id">{{ org.name }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="flex flex-col gap-2">
          <Label for="audit-action">Aktion</Label>
          <Select v-model="selectedAction" v-model:open="visibleActions">
            <SelectTrigger id="audit-action" class="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle Aktionen</SelectItem>
              <SelectGroup v-for="group in actionGroups" :key="group.label">
                <SelectLabel>{{ group.label }}</SelectLabel>
                <SelectItem v-for="action in group.actions" :key="action.key" :value="action.key">{{ action.label }}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div class="flex flex-col gap-2">
          <Label for="audit-from">Von (inklusive)</Label>
          <Input id="audit-from" v-model="draft.from" type="date" />
        </div>
        <div class="flex flex-col gap-2">
          <Label for="audit-to">Bis (inklusive)</Label>
          <Input id="audit-to" v-model="draft.to" type="date" />
        </div>
        <div class="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-5">
          <Button type="submit" :disabled="loading || draft.search.length > 150">Filter anwenden</Button>
          <Button type="button" variant="outline" @click="resetFilters">Zurücksetzen</Button>
          <Button type="button" variant="outline" class="sm:ml-auto" :disabled="loading || filtersLoading" @click="loadFilters(); load()">
            <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
          </Button>
        </div>
      </form>
      <p class="text-xs text-muted-foreground">Neueste Einträge zuerst. Bei älteren Einträgen kann die Uhrzeit von der Berliner Ortszeit abweichen.</p>
      <p v-if="filtersError" role="alert" class="text-sm text-destructive">{{ filtersError }}</p>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <DataTable :columns="columns" :empty="!rows.length" :table-class="showOrganization ? 'min-w-[72rem]' : 'min-w-[60rem]'">
        <template #empty>
          <p class="p-6 text-center text-sm text-muted-foreground" role="status">{{ loading ? 'Einträge werden geladen …' : error ? 'Keine Einträge verfügbar.' : 'Keine passenden Einträge gefunden.' }}</p>
        </template>
        <TableBody>
          <TableRow v-for="entry in rows" :key="entry.id" class="h-14">
            <TableCell class="whitespace-normal">{{ formatAuditTime(entry.recordedAt) }}</TableCell>
            <TableCell v-if="showOrganization" class="break-words whitespace-normal">{{ entry.organizationName || (entry.organizationId ? 'Organisation ' + entry.organizationId : 'Plattform') }}</TableCell>
            <TableCell class="break-words whitespace-normal">{{ entry.actorName || (entry.actorId ? 'Benutzer ' + entry.actorId : 'Nicht angemeldet / System') }}</TableCell>
            <TableCell class="break-words whitespace-normal">{{ auditActionLabel(entry.action) }}</TableCell>
            <TableCell class="break-words whitespace-normal">{{ auditTargetLabel(entry) }}</TableCell>
            <TableCell><Button size="sm" variant="outline" :aria-label="'Details zu Eintrag ' + entry.id" @click="showDetail(entry)">Details</Button></TableCell>
          </TableRow>
        </TableBody>
      </DataTable>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p role="status" class="text-sm text-muted-foreground">{{ rows.length }} Einträge geladen{{ loading ? ' · Wird geladen …' : '' }}</p>
        <Button v-if="cursor" variant="outline" :disabled="loading" @click="load(true)">Weitere 50 laden</Button>
      </div>
    </template>
    <AppModal v-model:open="visibleDetail" title="Protokolleintrag" :show-footer="false" size="lg">
      <p v-if="detailLoading" role="status" class="text-sm text-muted-foreground">Details werden geladen …</p>
      <p v-if="detailError" role="alert" class="text-sm text-destructive">{{ detailError }}</p>
      <div v-if="detail" class="flex flex-col gap-4">
        <dl class="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt class="text-muted-foreground">Eintrag</dt><dd class="break-all">{{ detail.entry.id }}</dd></div>
          <div><dt class="text-muted-foreground">Protokollzeit</dt><dd>{{ formatAuditTime(detail.entry.recordedAt) }}</dd></div>
          <div><dt class="text-muted-foreground">Organisation</dt><dd class="break-words">{{ detail.entry.organizationName || (detail.entry.organizationId ? 'Organisation ' + detail.entry.organizationId : 'Plattform') }}</dd></div>
          <div><dt class="text-muted-foreground">Ausgeführt von</dt><dd class="break-words">{{ detail.entry.actorName || (detail.entry.actorId ? 'Benutzer ' + detail.entry.actorId : 'Nicht angemeldet / System') }}</dd></div>
          <div><dt class="text-muted-foreground">Aktion</dt><dd class="break-words">{{ auditActionLabel(detail.entry.action) }}</dd></div>
          <div><dt class="text-muted-foreground">Ziel</dt><dd class="break-words">{{ auditTargetLabel(detail.entry) }}</dd></div>
          <div><dt class="text-muted-foreground">Technische Kennung</dt><dd class="break-all">{{ detail.entry.action }}</dd></div>
        </dl>
        <div v-if="detail.details" class="flex flex-col gap-2">
          <h3 class="text-sm font-semibold">Änderungsdetails</h3>
          <dl class="grid gap-3 text-sm sm:grid-cols-2">
            <div v-for="row in auditDetailRows(detail.details)" :key="row.label">
              <dt class="text-muted-foreground">{{ row.label }}</dt>
              <dd v-for="value in row.values" :key="value" class="break-words">{{ value }}</dd>
            </div>
          </dl>
        </div>
        <p v-else class="text-sm text-muted-foreground">{{ detail.detailsRestricted ? 'Weitere Details werden aus Datenschutz- und Sicherheitsgründen nicht angezeigt.' : 'Keine weiteren Details gespeichert.' }}</p>
      </div>
    </AppModal>
  </div>
</template>
