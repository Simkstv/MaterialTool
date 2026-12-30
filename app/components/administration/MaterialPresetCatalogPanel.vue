<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription,
  AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog'
import { categories, type MaterialCategory } from '@/components/material/materialConfig'
import { validMaterialPresetCatalogWrite, type MaterialPresetCatalogEntry, type MaterialPresetCatalogWritePayload } from '@/lib/materialPresetCatalog'

const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()
const { frontendOnly } = useCurrentUser()
const canView = computed(() => !frontendOnly && hasPermission('MasterData.view')
  && hasPermission('Material.view') && isModuleEnabled('material'))
const canCreate = computed(() => canView.value && hasPermission('Material.create'))
const canEdit = computed(() => canView.value && hasPermission('Material.edit'))
const canArchive = computed(() => canView.value && hasPermission('Material.delete'))
const { state, contextKey, saving, reload, create, update, archive } = useMaterialPresets({ enabled: () => canView.value })
const editOpen = ref(false)
const archiveOpen = ref(false)
const selected = ref<MaterialPresetCatalogEntry | null>(null)
const archiveTarget = ref<MaterialPresetCatalogEntry | null>(null)
const error = ref('')
const notice = ref('')
const name = ref('')
const category = ref<MaterialCategory>('zelt')
interface DraftItem { key: number; name: string; amount: string; isPool: boolean }
let nextKey = 0
const newItem = (): DraftItem => ({ key: ++nextKey, name: '', amount: '1', isPool: false })
const items = ref<DraftItem[]>([])
const payload = computed<MaterialPresetCatalogWritePayload>(() => ({
  name: name.value.trim(), category: category.value,
  ...(selected.value ? { revision: selected.value.revision } : {}),
  items: items.value.map(item => ({ name: item.name.trim(), amount: Number(item.amount), isPool: item.isPool })),
}))
const valid = computed(() => (selected.value ? canEdit.value : canCreate.value)
  && validMaterialPresetCatalogWrite(payload.value, selected.value ?? undefined))
let generation = 0
const ready = computed(() => state.value.status === 'ready')
watch([contextKey, canCreate, canEdit, canArchive], () => {
  generation++
  editOpen.value = false
  archiveOpen.value = false
  selected.value = null
  archiveTarget.value = null
  name.value = ''
  items.value = []
  error.value = ''
  notice.value = ''
}, { flush: 'sync' })

function edit(row: MaterialPresetCatalogEntry | null) {
  if (!ready.value || saving.value || (row ? !canEdit.value : !canCreate.value)) return
  selected.value = row
  name.value = row?.name ?? ''
  category.value = row?.category ?? 'zelt'
  items.value = row ? row.items.map(item => ({
    key: ++nextKey, name: item.name, amount: String(item.amount), isPool: item.isPool,
  })) : [newItem()]
  error.value = ''
  notice.value = ''
  editOpen.value = true
}
function addItem() {
  if (!saving.value && items.value.length < 50) items.value.push(newItem())
}
async function save() {
  if (!editOpen.value || !valid.value || !ready.value || saving.value || !contextKey.value) return
  const ticket = generation
  const row = selected.value
  error.value = ''
  const result = row ? await update(row.id, payload.value) : (await create(payload.value)).result
  if (ticket !== generation) return
  if (result.status === 'success') {
    editOpen.value = false
    notice.value = 'Die Materialvorlage wurde gespeichert.'
  }
  else if (result.status === 'error') error.value = result.message
}
function requestArchive(row: MaterialPresetCatalogEntry) {
  if (!canArchive.value || !ready.value || saving.value) return
  archiveTarget.value = row
  error.value = ''
  notice.value = ''
  archiveOpen.value = true
}
async function confirmArchive() {
  const row = archiveTarget.value
  if (!row || !canArchive.value || !ready.value || saving.value || !contextKey.value) return
  const ticket = generation
  const result = await archive(row.id, row.revision)
  if (ticket !== generation) return
  if (result.status === 'success') notice.value = 'Die Materialvorlage wurde archiviert.'
  else if (result.status === 'error') error.value = result.message
}
</script>

<template>
  <Card v-if="canView" variant="tonal">
    <CardHeader>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Materialvorlagen</CardTitle>
        <div class="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" :disabled="saving || state.status === 'loading'" @click="reload()">Aktualisieren</Button>
          <Button v-if="canCreate" size="sm" :disabled="saving || !ready" @click="edit(null)">Vorlage anlegen</Button>
        </div>
      </div>
    </CardHeader>
    <CardContent class="flex flex-col gap-3">
      <p class="text-sm text-muted-foreground">Vorlagen stehen im Materialdialog „Aus Vorlage“ zur Verfügung. Änderungen betreffen keine bereits erzeugten Materialien. Es gelten die Materialberechtigungen deiner Organisation.</p>
      <p v-if="state.status === 'loading' || state.status === 'idle'" role="status" class="text-sm text-muted-foreground">Vorlagen werden geladen …</p>
      <p v-if="state.error" role="alert" class="text-sm text-destructive">{{ state.error }}</p>
      <p v-if="error && !editOpen" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <p v-if="notice" role="status" class="text-sm text-muted-foreground">{{ notice }}</p>
      <p v-if="ready && !state.entries.length" class="text-sm text-muted-foreground">Keine Materialvorlagen vorhanden.</p>
      <ul class="flex flex-col gap-3">
        <li v-for="row in state.entries" :key="row.id" class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="break-words text-sm font-medium">{{ row.name }}</p>
            <p class="text-xs text-muted-foreground">{{ categories[row.category].label }} · {{ row.items.length }} Teile</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button v-if="canEdit" size="sm" variant="outline" :disabled="saving || !ready" @click="edit(row)">Bearbeiten</Button>
            <Button v-if="canArchive" size="sm" variant="destructive" :disabled="saving || !ready" @click="requestArchive(row)">Archivieren</Button>
          </div>
        </li>
      </ul>
    </CardContent>
    <AppModal v-model:open="editOpen" :title="selected ? 'Vorlage bearbeiten' : 'Vorlage anlegen'"
      size="lg" :loading="saving" :prevent-close="saving" :disabled="!valid || !ready" @save="save">
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <Label for="master-preset-name">Vorlagenname</Label>
          <Input id="master-preset-name" v-model="name" maxlength="135" :disabled="saving" />
        </div>
        <div class="flex flex-col gap-2">
          <Label for="master-preset-category">Kategorie</Label>
          <Select v-model="category" :disabled="saving">
            <SelectTrigger id="master-preset-category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem v-for="(meta, key) in categories" :key="key" :value="key">{{ meta.label }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <h3 class="text-sm font-semibold">Teile ({{ items.length }}/50)</h3>
        <div v-for="item in items" :key="item.key" class="flex flex-col gap-2 rounded-md bg-muted/50 p-3">
          <Label :for="'preset-item-name-' + item.key">Bezeichnung</Label>
          <Input :id="'preset-item-name-' + item.key" v-model="item.name" maxlength="150" :disabled="saving" />
          <Label :for="'preset-item-amount-' + item.key">Menge pro Set</Label>
          <Input :id="'preset-item-amount-' + item.key" :model-value="item.amount"
            @update:model-value="value => item.amount = String(value)" type="number" min="1" max="4294967295" step="1" :disabled="saving" />
          <div class="flex items-center gap-2">
            <Checkbox :id="'preset-item-pool-' + item.key" :model-value="item.isPool" :disabled="saving"
              @update:model-value="value => item.isPool = value === true" />
            <Label :for="'preset-item-pool-' + item.key">Pool-Material</Label>
          </div>
          <div><Button variant="outline" size="sm" :disabled="saving || items.length <= 1" @click="items = items.filter(other => other.key !== item.key)">Teil entfernen</Button></div>
        </div>
        <div><Button variant="outline" :disabled="saving || items.length >= 50" @click="addItem">Teil hinzufügen</Button></div>
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      </div>
    </AppModal>
    <AlertDialog v-model:open="archiveOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Vorlage archivieren?</AlertDialogTitle>
          <AlertDialogDescription>„{{ archiveTarget?.name }}“ wird aus der Vorlagenauswahl entfernt. Bereits angelegte Materialien bleiben erhalten. Eine Wiederherstellung ist in dieser Ansicht nicht vorgesehen.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction as-child><Button variant="destructive" @click="confirmArchive">Archivieren</Button></AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Card>
</template>
