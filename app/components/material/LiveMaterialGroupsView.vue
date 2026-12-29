<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDown, ChevronUp, Lock, Package, Pencil, Plus, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import QuantityStepper from '@/components/common/QuantityStepper.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useMaterialGroups } from '@/composables/useMaterialGroups'
import { usePermissions } from '@/composables/usePermissions'
import { groupDraft, groupItemUnavailable, materialGroupSummary, validGroupWrite, type LiveMaterialGroup, type MaterialGroupWritePayload } from '@/lib/materialGroups'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'
import { cn } from '@/lib/utils'
import MaterialStatusBadge from './MaterialStatusBadge.vue'
import { MATERIAL_GROUP_CATEGORIES, getGroupCategoryMeta } from './materialGroupsConfig'

const { state, contextKey, saving, reload, create, update, archive } = useMaterialGroups()
const { hasPermission } = usePermissions()
const route = useRoute()
const canCreate = computed(() => hasPermission('Material.create'))
const canEdit = computed(() => hasPermission('Material.edit'))
const canDelete = computed(() => hasPermission('Material.delete'))
const groups = computed(() => state.value.snapshot?.groups ?? [])
const catalog = computed(() => state.value.snapshot?.catalog ?? [])
const lookup = computed(() => new Map(catalog.value.map(item => [item.id, item])))
const selectedId = ref<number | null>(null)
const activeGroup = computed(() => groups.value.find(group => group.id === selectedId.value))
const summary = computed(() => activeGroup.value ? materialGroupSummary(activeGroup.value, lookup.value) : null)
const search = ref('')
const sections = computed(() => MATERIAL_GROUP_CATEGORIES.map(meta => ({ meta, items: groups.value.filter(group =>
  group.category === meta.key && (!search.value.trim() || matchesFuzzyQuery(search.value, [group.name,
    ...group.items.map(item => lookup.value.get(item.materialId)?.name ?? '')]))) })).filter(section => section.items.length))

const editorOpen = ref(false)
const editId = ref<number | null>(null)
const draft = ref<MaterialGroupWritePayload>(groupDraft())
const catalogSearch = ref('')
const selectedMaterial = ref('')
const editorError = ref('')
const deleteOpen = ref(false)
const deleteTarget = ref<{ id: number; revision: number; name: string } | null>(null)
const original = computed(() => groups.value.find(group => group.id === editId.value))
const conflict = computed(() => editId.value !== null && state.value.status === 'ready'
  && original.value?.revision !== draft.value.revision)
const canSave = computed(() => state.value.status === 'ready' && !saving.value && !conflict.value
  && (editId.value === null ? canCreate.value : canEdit.value && !!original.value)
  && validGroupWrite(draft.value, catalog.value, original.value))
const availableMaterials = computed(() => {
  const selected = new Set(draft.value.items.map(item => item.materialId))
  return catalog.value.filter(item => !item.archived && !selected.has(item.id)
    && (!catalogSearch.value.trim() || matchesFuzzyQuery(catalogSearch.value, [item.name, item.inventoryNumber ?? '', item.location])))
})
const visibleMaterials = computed(() => availableMaterials.value.slice(0, 100))
const canAdd = computed(() => !saving.value && draft.value.items.length < 250
  && visibleMaterials.value.some(item => String(item.id) === selectedMaterial.value))

function findRequestedGroup() {
  const q = route.query.group
  if (typeof q !== 'string') return undefined
  const text = q.trim().toLocaleLowerCase('de-DE')
  return groups.value.find(group => String(group.id) === text || group.name.toLocaleLowerCase('de-DE') === text)
}
watch(() => state.value.snapshot, snapshot => {
  if (!snapshot) return
  if (!snapshot.groups.some(group => group.id === selectedId.value))
    selectedId.value = findRequestedGroup()?.id ?? snapshot.groups[0]?.id ?? null
})
watch(() => route.query.group, () => { const group = findRequestedGroup(); if (group) selectedId.value = group.id })
watch(contextKey, () => {
  // No draft, selection, pending delete or catalog search may cross a context boundary.
  editorOpen.value = false; deleteOpen.value = false; deleteTarget.value = null
  selectedId.value = null; editId.value = null; draft.value = groupDraft()
  editorError.value = ''; catalogSearch.value = ''; selectedMaterial.value = ''; search.value = ''
}, { flush: 'sync' })
watch(catalogSearch, () => { selectedMaterial.value = '' })
watch(editorOpen, open => { if (!open) { editId.value = null; draft.value = groupDraft(); editorError.value = ''; catalogSearch.value = ''; selectedMaterial.value = '' } })

function openEditor(group?: LiveMaterialGroup) {
  if (saving.value || state.value.status !== 'ready' || (group ? !canEdit.value : !canCreate.value)) return
  editId.value = group?.id ?? null
  draft.value = groupDraft(group)
  editorError.value = ''; catalogSearch.value = ''; selectedMaterial.value = ''
  editorOpen.value = true
}
function acceptCurrentRevision() {
  if (!original.value || saving.value) return
  draft.value = groupDraft(original.value)
  editorError.value = ''
}
function addMaterial() {
  if (!canAdd.value) return
  draft.value.items.push({ materialId: Number(selectedMaterial.value), amount: 1 })
  selectedMaterial.value = ''
}
function moveMaterial(index: number, offset: number) {
  const target = index + offset
  if (saving.value || target < 0 || target >= draft.value.items.length) return
  const item = draft.value.items.splice(index, 1)[0]
  if (item) draft.value.items.splice(target, 0, item)
}
function removeMaterial(index: number) { if (!saving.value) draft.value.items.splice(index, 1) }
async function saveGroup() {
  if (!canSave.value) return
  const id = editId.value
  const payload = { ...draft.value, items: draft.value.items.map(item => ({ ...item })) }
  editorError.value = ''
  let result
  let createdId: number | null = null
  if (id === null) {
    const response = await create(payload)
    result = response.result; createdId = response.id
  } else result = await update(id, payload)
  if (result.status === 'stale') return
  if (result.status === 'error') { editorError.value = result.message; return }
  selectedId.value = id ?? createdId ?? selectedId.value
  editorOpen.value = false
  toast.success(id === null ? 'Materialgruppe angelegt.' : 'Materialgruppe gespeichert.')
}
function requestArchive(group: LiveMaterialGroup) {
  if (!canDelete.value || saving.value) return
  deleteTarget.value = { id: group.id, revision: group.revision, name: group.name }
  deleteOpen.value = true
}
async function confirmArchive() {
  const target = deleteTarget.value
  deleteTarget.value = null
  if (!target || !canDelete.value || saving.value) return
  const result = await archive(target.id, target.revision)
  if (result.status === 'success') toast.success('Materialgruppe archiviert. Materialien bleiben erhalten.')
  else if (result.status === 'error') toast.error(result.message)
}
function groupSummary(group: LiveMaterialGroup) { return materialGroupSummary(group, lookup.value) }
function availableQuantity(id: number) { const item = lookup.value.get(id); return !item || item.archived ? 0 : item.quantity }
function rowShortage(id: number, amount: number) {
  return groupItemUnavailable({ materialId: id, amount }, lookup.value.get(id))
}
</script>

<template>
  <PageHeader title="Materialgruppen" :show-border="false">
    <template #actions>
      <Button variant="outline" size="sm" :disabled="saving || state.status === 'loading' || editorOpen" @click="reload">Aktualisieren</Button>
      <Button v-if="canCreate" size="sm" :disabled="saving || state.status !== 'ready'" @click="openEditor()"><Plus class="size-4" /> Neue Gruppe</Button>
    </template>
    <p v-if="!contextKey" role="alert" class="py-4 text-sm text-muted-foreground">Keine aktive Organisation oder keine Berechtigung für Materialgruppen.</p>
    <p v-else-if="state.status === 'idle' || state.status === 'loading'" role="status" class="py-4 text-sm text-muted-foreground">Materialgruppen werden geladen …</p>
    <div v-else-if="state.status === 'error'" role="alert" class="flex flex-wrap items-center gap-3 py-4">
      <p class="text-sm text-destructive">{{ state.error }}</p>
      <Button variant="outline" size="sm" :disabled="saving" @click="reload">Erneut versuchen</Button>
    </div>
    <div v-else class="flex min-h-0 flex-1 flex-col gap-4 md:flex-row md:gap-0">
      <aside class="flex min-w-0 flex-col gap-3 md:w-72 md:shrink-0 md:border-r md:pr-4">
        <SearchInput v-model="search" placeholder="Suche nach Gruppe" aria-label="Materialgruppen suchen" />
        <div class="flex min-h-0 flex-col gap-3 overflow-y-auto" aria-label="Materialgruppen">
          <div v-for="section in sections" :key="section.meta.key" class="flex flex-col gap-1">
            <h3 class="px-3 text-xs font-semibold uppercase text-muted-foreground">{{ section.meta.heading }} ({{ section.items.length }})</h3>
            <button v-for="group in section.items" :key="group.id" type="button"
              :aria-current="selectedId === group.id ? 'true' : undefined"
              :class="cn('flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', selectedId === group.id ? 'bg-secondary' : 'hover:bg-muted')"
              @click="selectedId = group.id">
              <component :is="section.meta.icon" class="size-4 shrink-0" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">{{ group.name }}</span>
                <span class="block truncate text-xs text-muted-foreground">{{ group.items.length }} Materialien · {{ groupSummary(group).label }}</span>
              </span>
              <Lock v-if="group.isLocked" class="size-4 shrink-0 text-muted-foreground" aria-label="Gesperrt" />
            </button>
          </div>
          <EmptyState v-if="!sections.length" compact title="Keine Gruppen gefunden" description="Lege eine Gruppe an oder passe die Suche an." />
        </div>
      </aside>
      <section v-if="activeGroup && summary" class="flex min-w-0 flex-1 flex-col gap-6 md:overflow-y-auto md:pl-6">
        <div class="flex flex-wrap items-center gap-3">
          <component :is="getGroupCategoryMeta(activeGroup.category).icon" class="size-5" />
          <h2 class="min-w-0 flex-1 break-words text-lg font-semibold">{{ activeGroup.name }}</h2>
          <Badge variant="secondary">{{ summary.label }}</Badge>
          <Button v-if="canEdit" variant="outline" size="sm" :disabled="saving" @click="openEditor(activeGroup)"><Pencil class="size-4" /> Bearbeiten</Button>
          <Button v-if="canDelete" variant="ghost" size="icon-sm" aria-label="Gruppe archivieren" :disabled="saving" @click="requestArchive(activeGroup)"><Trash2 class="size-4" /></Button>
        </div>
        <p v-if="activeGroup.isLocked && activeGroup.lockReason" class="text-sm text-muted-foreground">Sperrgrund: {{ activeGroup.lockReason }}</p>
        <p v-if="summary.issueCount" class="text-sm text-muted-foreground">{{ summary.issueCount }} Materialpositionen mit Hinweisen · {{ summary.shortages }} mit Fehlmenge oder nicht verfügbar.</p>
        <div class="flex flex-col gap-2">
          <h3 class="text-sm font-medium text-muted-foreground">Enthaltene Materialien</h3>
          <div v-if="activeGroup.items.length" class="divide-y rounded-lg border">
            <div v-for="item in activeGroup.items" :key="item.materialId" class="flex flex-wrap items-center gap-3 px-3 py-3">
              <Package class="size-4 shrink-0 text-muted-foreground" />
              <div class="min-w-0 flex-1">
                <p class="break-words text-sm font-medium">{{ lookup.get(item.materialId)?.name }}</p>
                <p class="break-words text-xs text-muted-foreground">{{ lookup.get(item.materialId)?.inventoryNumber ?? 'Keine Inventarnummer' }} · {{ lookup.get(item.materialId)?.location }}</p>
              </div>
              <div class="text-sm tabular-nums"><span class="font-medium">{{ item.amount }} Stk.</span><p class="text-xs text-muted-foreground">Bestand: {{ availableQuantity(item.materialId) }}</p></div>
              <Badge v-if="lookup.get(item.materialId)?.archived" variant="secondary">Archiviert</Badge>
              <MaterialStatusBadge v-else-if="lookup.get(item.materialId)" :status="lookup.get(item.materialId)!.status" />
              <Badge v-if="rowShortage(item.materialId, item.amount)" variant="secondary">Fehlmenge / nicht verfügbar</Badge>
            </div>
          </div>
          <EmptyState v-else compact title="Noch keine Materialien" description="Füge bestehende Materialien über Bearbeiten hinzu." />
          <p class="text-xs text-muted-foreground">Die Mengen sind Soll-Zuordnungen, keine Reservierungen. Der Status berücksichtigt die direkt zugeordneten Materialdatensätze.</p>
        </div>
        <div v-if="activeGroup.notes" class="flex flex-col gap-2">
          <h3 class="text-sm font-medium text-muted-foreground">Gruppennotizen</h3>
          <p class="whitespace-pre-wrap break-words text-sm">{{ activeGroup.notes }}</p>
        </div>
        <p class="text-sm text-muted-foreground">Buchungen und das Gruppenlogbuch sind noch nicht angebunden.</p>
      </section>
      <div v-else class="flex flex-1 items-center justify-center"><EmptyState title="Keine Gruppe ausgewählt" description="Wähle eine Materialgruppe aus der Liste." /></div>
    </div>
    <AppModal v-model:open="editorOpen" :title="editId === null ? 'Materialgruppe anlegen' : 'Materialgruppe bearbeiten'"
      description="Verknüpfe vorhandene Materialien und lege die benötigten Mengen fest." size="lg" :loading="saving" :disabled="!canSave" @save="saveGroup">
      <div class="flex flex-col gap-4">
        <p v-if="editorError" role="alert" class="text-sm text-destructive">{{ editorError }}</p>
        <div v-if="conflict" role="alert" class="flex flex-col gap-2">
          <p class="text-sm text-destructive">Die Gruppe wurde geändert oder archiviert. Dein Entwurf kann nicht mehr gespeichert werden.</p>
          <Button v-if="original" variant="outline" size="sm" :disabled="saving" @click="acceptCurrentRevision">Aktuellen Stand übernehmen (Entwurf verwerfen)</Button>
        </div>
        <div v-if="state.status === 'error'" role="alert" class="flex flex-wrap items-center gap-2">
          <p class="text-sm text-destructive">{{ state.error }}</p><Button variant="outline" size="sm" :disabled="saving" @click="reload">Neu laden</Button>
        </div>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-2"><Label for="group-name">Gruppenname</Label><Input id="group-name" v-model="draft.name" maxlength="150" :disabled="saving" /></div>
          <div class="flex flex-col gap-2"><Label for="group-category">Kategorie</Label>
            <Select v-model="draft.category" :disabled="saving"><SelectTrigger id="group-category"><SelectValue /></SelectTrigger><SelectContent><SelectItem v-for="cat in MATERIAL_GROUP_CATEGORIES" :key="cat.key" :value="cat.key">{{ cat.label }}</SelectItem></SelectContent></Select>
          </div>
        </div>
        <div class="flex flex-col gap-2"><Label for="group-notes">Gruppennotizen</Label><Textarea id="group-notes" v-model="draft.notes" :disabled="saving" maxlength="2000" rows="3" /></div>
        <label class="flex items-center gap-2 text-sm"><Checkbox v-model="draft.isLocked" :disabled="saving" /> Gruppe sperren</label>
        <div v-if="draft.isLocked" class="flex flex-col gap-2"><Label for="group-lock-reason">Sperrgrund (optional)</Label><Input id="group-lock-reason" :model-value="draft.lockReason ?? ''" :disabled="saving" maxlength="255" @update:model-value="draft.lockReason = String($event)" /></div>
        <div class="flex flex-col gap-2">
          <h3 class="text-sm font-medium">Material hinzufügen</h3>
          <Input v-model="catalogSearch" aria-label="Material suchen" placeholder="Name, Inventarnummer oder Lagerort" :disabled="saving" />
          <div class="flex items-center gap-2">
            <Select v-model="selectedMaterial" :disabled="saving || !visibleMaterials.length || draft.items.length >= 250">
              <SelectTrigger class="min-w-0 flex-1" aria-label="Material auswählen"><SelectValue placeholder="Material auswählen" /></SelectTrigger>
              <SelectContent><SelectItem v-for="item in visibleMaterials" :key="item.id" :value="String(item.id)">{{ item.name }} · {{ item.inventoryNumber ?? `#${item.id}` }} ({{ item.quantity }} Stk.)</SelectItem></SelectContent>
            </Select>
            <Button type="button" variant="outline" :disabled="!canAdd" @click="addMaterial"><Plus class="size-4" /> Hinzufügen</Button>
          </div>
          <p v-if="availableMaterials.length > 100" class="text-xs text-muted-foreground">Die ersten 100 Treffer werden angezeigt. Verfeinere die Suche.</p>
          <p v-if="!availableMaterials.length" class="text-xs text-muted-foreground">Keine weiteren passenden Materialien verfügbar.</p>
          <div v-if="draft.items.length" class="divide-y rounded-lg border">
            <div v-for="(item, index) in draft.items" :key="item.materialId" class="flex flex-wrap items-center gap-2 p-3">
              <div class="min-w-0 flex-1"><p class="break-words text-sm font-medium">{{ lookup.get(item.materialId)?.name ?? `Material #${item.materialId}` }}</p><p class="text-xs text-muted-foreground">{{ lookup.get(item.materialId)?.archived ? 'Archiviert – Zuordnung kann entfernt werden.' : `Bestand: ${availableQuantity(item.materialId)}` }}</p></div>
              <span v-if="saving || lookup.get(item.materialId)?.archived || !lookup.has(item.materialId)" class="text-sm tabular-nums">{{ item.amount }} Stk.</span>
              <QuantityStepper v-else v-model="item.amount" :min="1" :max="4294967295" :aria-label="`Sollmenge für ${lookup.get(item.materialId)?.name}`" />
              <Button type="button" variant="ghost" size="icon-sm" :disabled="saving || index === 0" aria-label="Material nach oben verschieben" @click="moveMaterial(index, -1)"><ChevronUp class="size-4" /></Button>
              <Button type="button" variant="ghost" size="icon-sm" :disabled="saving || index === draft.items.length - 1" aria-label="Material nach unten verschieben" @click="moveMaterial(index, 1)"><ChevronDown class="size-4" /></Button>
              <Button type="button" variant="ghost" size="icon-sm" :disabled="saving" aria-label="Material aus Gruppe entfernen" @click="removeMaterial(index)"><Trash2 class="size-4" /></Button>
            </div>
          </div>
          <p class="text-xs text-muted-foreground">{{ draft.items.length }} von maximal 250 unterschiedlichen Materialien. Es werden keine Bestände verändert oder reserviert.</p>
        </div>
      </div>
    </AppModal>
    <ConfirmDialog v-model:open="deleteOpen" title="Materialgruppe archivieren" :description="`Die Gruppe „${deleteTarget?.name ?? ''}“ wird archiviert. Alle Materialdatensätze und Bestände bleiben erhalten.`" confirm-label="Archivieren" @confirm="confirmArchive" />
  </PageHeader>
</template>
