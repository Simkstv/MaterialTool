<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import PageHeader from '@/components/common/PageHeader.vue'
import AppModal from '@/components/common/AppModal.vue'
import MaterialPresetCatalogPanel from '@/components/administration/MaterialPresetCatalogPanel.vue'
import IngredientCatalogPanel from '@/components/administration/IngredientCatalogPanel.vue'
import DataTable from '@/components/common/DataTable.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TableBody, TableCell, TableRow } from '@/components/ui/table'
import { categories } from '@/components/material/materialConfig'
import { masterLocationApi, validLocationName, type MasterLocation } from '@/services/masterLocationApi'

const { user, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const allowed = computed(() => !frontendOnly && !!activeOrganization.value && hasPermission('MasterData.view'))
const canCreate = computed(() => allowed.value && hasPermission('MasterData.create'))
const canEdit = computed(() => allowed.value && hasPermission('MasterData.edit'))
const canArchive = computed(() => allowed.value && hasPermission('MasterData.delete'))
const context = computed(() => allowed.value ? JSON.stringify([user.value.id, activeOrganization.value?.id,
  canCreate.value, canEdit.value, canArchive.value]) : null)
const rows = ref<MasterLocation[]>([])
const search = ref('')
const showArchive = ref(false)
const filtered = computed(() => rows.value.filter(row => row.archived === showArchive.value
  && row.name.toLocaleLowerCase('de').includes(search.value.trim().toLocaleLowerCase('de'))))
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const dialogOpen = ref(false)
const dialogError = ref('')
const selected = ref<MasterLocation | null>(null)
const name = ref('')
const mode = ref<'create' | 'rename' | 'state'>('create')
let epoch = 0
let controller: AbortController | undefined
const columns = [{ key: 'name', label: 'Lagerort' }, { key: 'status', label: 'Status', colClass: 'w-32' },
  { key: 'actions', label: 'Aktionen', colClass: 'w-64' }]
const canSubmit = computed(() => mode.value === 'create' ? canCreate.value && validLocationName(name.value)
  : mode.value === 'rename' ? canEdit.value && !!selected.value && validLocationName(name.value)
  : canArchive.value && !!selected.value)
function message(e: unknown, fallback: string) {
  const data = (e as { data?: { message?: unknown; detail?: unknown } })?.data
  return typeof data?.message === 'string' ? data.message : typeof data?.detail === 'string' ? data.detail : fallback
}
function reset() {
  epoch++
  controller?.abort()
  rows.value = []
  search.value = ''
  showArchive.value = false
  loading.value = false
  saving.value = false
  error.value = ''
  notice.value = ''
  dialogOpen.value = false
  dialogError.value = ''
  selected.value = null
  name.value = ''
}
async function load() {
  const org = activeOrganization.value?.id
  const key = context.value
  if (!org || !key) return
  const ticket = epoch
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  error.value = ''
  try {
    const result = await masterLocationApi.list(org, request.signal)
    if (ticket === epoch && !request.signal.aborted) rows.value = result
  }
  catch (e) {
    if (ticket === epoch && !request.signal.aborted) { rows.value = []; error.value = message(e, 'Die Lagerorte konnten nicht geladen werden.') }
  }
  finally { if (ticket === epoch && !request.signal.aborted) loading.value = false }
}
function openDialog(kind: typeof mode.value, row: MasterLocation | null = null) {
  if (loading.value || saving.value) return
  mode.value = kind
  selected.value = row
  name.value = row?.name ?? ''
  dialogError.value = ''
  dialogOpen.value = true
}
async function save() {
  const org = activeOrganization.value?.id
  const key = context.value
  const ticket = epoch
  const row = selected.value
  if (!org || !key || !canSubmit.value || saving.value || !dialogOpen.value) return
  saving.value = true
  dialogError.value = ''
  notice.value = ''
  try {
    if (mode.value === 'create') await masterLocationApi.create(org, name.value)
    else if (mode.value === 'rename' && row) await masterLocationApi.rename(org, row, name.value)
    else if (row) await masterLocationApi.state(org, row, !row.archived)
    if (ticket !== epoch || key !== context.value) return
    dialogOpen.value = false
    notice.value = 'Die Stammdaten wurden gespeichert.'
    await load()
  }
  catch (e) {
    if (ticket === epoch && key === context.value) dialogError.value = message(e, 'Die Änderung konnte nicht gespeichert werden. Prüfe den aktuellen Stand vor einem erneuten Versuch.')
  }
  finally { if (ticket === epoch && key === context.value) saving.value = false }
}
onMounted(load)
watch(context, () => { reset(); void load() }, { flush: 'sync' })
onBeforeUnmount(reset)
</script>

<template>
  <PageHeader title="Stammdaten" :meta="activeOrganization?.name">
    <template #actions>
      <Button v-if="allowed" variant="outline" :disabled="loading || saving" @click="load">
        <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
      </Button>
    </template>
    <div class="flex min-h-0 flex-1 flex-col gap-4 py-4">
      <p v-if="!allowed" role="status" class="text-sm text-muted-foreground">Wähle eine Organisation mit Stammdaten-Leserechten und aktiver Backend-Verbindung.</p>
      <template v-else>
        <Card variant="tonal">
          <CardHeader><CardTitle>Materialkategorien</CardTitle></CardHeader>
          <CardContent class="flex flex-wrap gap-2">
            <Badge v-for="category in categories" :key="category.label" variant="secondary">{{ category.label }}</Badge>
            <p class="w-full text-sm text-muted-foreground">Diese Kategorien sind systemweit fest definiert und nicht veränderbar.</p>
          </CardContent>
        </Card>
        <MaterialPresetCatalogPanel :key="context ?? ''" />
        <IngredientCatalogPanel :key="'ingredients:' + context" />
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-base font-semibold">Lagerorte</h2>
          <Button v-if="canCreate" :disabled="loading || saving" @click="openDialog('create')">Lagerort anlegen</Button>
        </div>
        <p class="text-sm text-muted-foreground">Lagerorte dienen als Vorschläge beim Anlegen und Bearbeiten von Material. Umbenennen oder Archivieren verändert keine vorhandenen Materialdaten. Freitext bleibt möglich.</p>
        <div class="flex flex-wrap items-center gap-2">
          <Input v-model="search" aria-label="Lagerorte suchen" placeholder="Lagerorte suchen …" class="max-w-xs" />
          <Button :variant="showArchive ? 'outline' : 'default'" @click="showArchive = false">Aktiv</Button>
          <Button :variant="showArchive ? 'default' : 'outline'" @click="showArchive = true">Archiv</Button>
        </div>
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
        <p v-if="notice" role="status" class="text-sm text-muted-foreground">{{ notice }}</p>
        <DataTable :columns="columns" :empty="!filtered.length" table-class="min-w-[36rem]">
          <template #empty>
            <p class="p-6 text-sm text-muted-foreground" role="status">{{ loading ? 'Lagerorte werden geladen …' : 'Keine passenden Lagerorte vorhanden.' }}</p>
          </template>
          <TableBody>
            <TableRow v-for="row in filtered" :key="row.id" class="h-14">
              <TableCell class="break-words whitespace-normal">{{ row.name }}</TableCell>
              <TableCell><Badge variant="secondary">{{ row.archived ? 'Archiviert' : 'Aktiv' }}</Badge></TableCell>
              <TableCell>
                <div class="flex flex-wrap gap-2">
                  <Button v-if="canEdit && !row.archived" variant="outline" size="sm" :disabled="loading || saving" @click="openDialog('rename', row)">Bearbeiten</Button>
                  <Button v-if="canArchive" :variant="row.archived ? 'outline' : 'destructive'" size="sm" :disabled="loading || saving" @click="openDialog('state', row)">{{ row.archived ? 'Wiederherstellen' : 'Archivieren' }}</Button>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </DataTable>
      </template>
    </div>
    <AppModal v-model:open="dialogOpen" :title="mode === 'create' ? 'Lagerort anlegen' : mode === 'rename' ? 'Lagerort bearbeiten' : selected?.archived ? 'Lagerort wiederherstellen' : 'Lagerort archivieren'"
      :save-label="mode === 'state' ? (selected?.archived ? 'Wiederherstellen' : 'Archivieren') : 'Speichern'"
      :loading="saving" :prevent-close="saving" :disabled="!canSubmit" @save="save">
      <div class="flex flex-col gap-3">
        <template v-if="mode !== 'state'">
          <Label for="master-location-name">Name</Label>
          <Input id="master-location-name" v-model="name" maxlength="255" :disabled="saving" @keydown.enter.prevent="save" />
        </template>
        <p v-else class="text-sm">„{{ selected?.name }}“ {{ selected?.archived ? 'wieder in die Vorschlagsliste aufnehmen?' : 'aus der Vorschlagsliste entfernen? Bestehende Materialzuordnungen bleiben erhalten.' }}</p>
        <p v-if="dialogError" role="alert" class="text-sm text-destructive">{{ dialogError }}</p>
      </div>
    </AppModal>
  </PageHeader>
</template>
