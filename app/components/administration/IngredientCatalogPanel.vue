<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription,
  AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog'
import { ingredientCategories } from '@/lib/ingredientCategories'
import { cookbookErrorMessage, validateCustomIngredientPayload,
  type ApiCustomIngredientDto, type CustomIngredientWritePayload } from '@/lib/cookbookApiModel'
import { cookbookApi } from '@/services/cookbookApi'

const { user, activeOrganization, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()
const canView = computed(() => !frontendOnly && hasPermission('MasterData.view')
  && hasPermission('Cookbook.view') && isModuleEnabled('cookbook'))
const canCreate = computed(() => canView.value && hasPermission('Cookbook.create'))
const canEdit = computed(() => canView.value && hasPermission('Cookbook.edit'))
const canDelete = computed(() => canView.value && hasPermission('Cookbook.delete'))
const context = computed(() => canView.value && activeOrganization.value
  ? JSON.stringify([user.value.id, activeOrganization.value.id, canCreate.value, canEdit.value, canDelete.value]) : null)
const rows = ref<ApiCustomIngredientDto[]>([])
const search = ref('')
const filtered = computed(() => rows.value.filter(row => row.name.toLocaleLowerCase('de').includes(search.value.trim().toLocaleLowerCase('de'))))
const loading = ref(false)
const loaded = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const editOpen = ref(false)
const editError = ref('')
const original = ref<ApiCustomIngredientDto | null>(null)
const deleteOpen = ref(false)
const deleteTarget = ref<ApiCustomIngredientDto | null>(null)
const blank = (): CustomIngredientWritePayload => ({ name: '', defaultUnit: 'Stk.', category: '', defaultType: '' })
const draft = ref<CustomIngredientWritePayload>(blank())
const valid = computed(() => (original.value ? canEdit.value : canCreate.value) && validateCustomIngredientPayload(draft.value))
let generation = 0
let controller: AbortController | undefined
function reset() {
  generation++
  controller?.abort()
  rows.value = []
  search.value = ''
  loading.value = false
  loaded.value = false
  saving.value = false
  error.value = ''
  notice.value = ''
  editOpen.value = false
  editError.value = ''
  original.value = null
  draft.value = blank()
  deleteOpen.value = false
  deleteTarget.value = null
}
async function load() {
  const org = activeOrganization.value?.id
  const key = context.value
  if (!org || !key) return
  const ticket = generation
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  loaded.value = false
  error.value = ''
  try {
    const data = await cookbookApi.getCustomIngredients(org, request.signal)
    if (ticket === generation && key === context.value && !request.signal.aborted) {
      rows.value = data.ingredients
      loaded.value = true
    }
  }
  catch (e) {
    if (ticket === generation && !request.signal.aborted) {
      rows.value = []
      error.value = cookbookErrorMessage(e)
    }
  }
  finally { if (ticket === generation && !request.signal.aborted) loading.value = false }
}
function edit(row: ApiCustomIngredientDto | null) {
  if ((row ? !canEdit.value : !canCreate.value) || !loaded.value || loading.value || saving.value) return
  original.value = row
  draft.value = row ? { name: row.name, defaultUnit: row.defaultUnit, category: row.category, defaultType: row.defaultType } : blank()
  editError.value = ''
  notice.value = ''
  editOpen.value = true
}
async function save() {
  const org = activeOrganization.value?.id
  const key = context.value
  const ticket = generation
  if (!org || !key || !editOpen.value || !valid.value || !loaded.value || saving.value || loading.value) return
  saving.value = true
  editError.value = ''
  try {
    const row = original.value
    await cookbookApi.upsertCustomIngredient(org, {
      ...draft.value,
      ...(row ? { mode: 'edit' as const, expectedId: row.id, expectedUpdatedAt: row.updatedAt } : { mode: 'create' as const }),
    })
    if (ticket !== generation || key !== context.value) return
    editOpen.value = false
    notice.value = 'Die Zutat wurde gespeichert.'
    await load()
  }
  catch (e) {
    if (ticket === generation && key === context.value) editError.value = cookbookErrorMessage(e)
  }
  finally { if (ticket === generation && key === context.value) saving.value = false }
}
function requestDelete(row: ApiCustomIngredientDto) {
  if (!canDelete.value || saving.value || loading.value || !loaded.value) return
  deleteTarget.value = row
  deleteOpen.value = true
}
async function remove() {
  const org = activeOrganization.value?.id
  const key = context.value
  const row = deleteTarget.value
  const ticket = generation
  if (!org || !key || !row || !canDelete.value || !loaded.value || saving.value || loading.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await cookbookApi.deleteCustomIngredient(org, row.id, row.updatedAt)
    if (ticket !== generation || key !== context.value) return
    notice.value = 'Die benutzerdefinierte Zutat wurde entfernt.'
    await load()
  }
  catch (e) { if (ticket === generation && key === context.value) error.value = cookbookErrorMessage(e) }
  finally { if (ticket === generation && key === context.value) saving.value = false }
}
onMounted(load)
watch(context, () => { reset(); void load() }, { flush: 'sync' })
onBeforeUnmount(reset)
</script>

<template>
  <Card v-if="canView" variant="tonal">
    <CardHeader>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Benutzerdefinierte Zutaten</CardTitle>
        <div class="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" :disabled="saving || loading" @click="load">Aktualisieren</Button>
          <Button v-if="canCreate" size="sm" :disabled="saving || loading || !loaded" @click="edit(null)">Zutat anlegen</Button>
        </div>
      </div>
    </CardHeader>
    <CardContent class="flex flex-col gap-3">
      <p class="text-sm text-muted-foreground">Vorschlagskatalog des Kochbuchs (bis zu 200 zuletzt gespeicherte Zutaten). Namen müssen eindeutig sein. Das Kochbuch kann beim Lernen aus Rezepten neue Vorschläge hinzufügen, überschreibt jedoch keine vorhandenen Werte. Bestehende Rezepte und der feste Basiskatalog bleiben unverändert.</p>
      <Input v-model="search" aria-label="Zutaten suchen" placeholder="Zutaten suchen …" class="max-w-xs" />
      <p v-if="loading" role="status" class="text-sm text-muted-foreground">Zutaten werden geladen …</p>
      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <p v-if="notice" role="status" class="text-sm text-muted-foreground">{{ notice }}</p>
      <p v-if="loaded && !filtered.length" class="text-sm text-muted-foreground">Keine passenden Zutaten vorhanden.</p>
      <ul class="flex flex-col gap-3">
        <li v-for="row in filtered" :key="row.id" class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="break-words text-sm font-medium">{{ row.name }}</p>
            <p class="break-words text-xs text-muted-foreground">{{ [row.defaultUnit, row.category, row.defaultType].filter(Boolean).join(' · ') || 'Keine Vorgaben' }}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button v-if="canEdit" size="sm" variant="outline" :disabled="saving || loading || !loaded" @click="edit(row)">Bearbeiten</Button>
            <Button v-if="canDelete" size="sm" variant="destructive" :disabled="saving || loading || !loaded" @click="requestDelete(row)">Entfernen</Button>
          </div>
        </li>
      </ul>
    </CardContent>
    <AppModal v-model:open="editOpen" :title="original ? 'Zutat bearbeiten' : 'Zutat anlegen'"
      :loading="saving" :prevent-close="saving" :disabled="!valid || !loaded" @save="save">
      <div class="flex flex-col gap-3">
        <Label for="master-ingredient-name">Name</Label>
        <Input id="master-ingredient-name" v-model="draft.name" maxlength="150" :disabled="saving || !!original" />
        <p v-if="!original" class="text-xs text-muted-foreground">Ist der Name bereits vorhanden, bearbeite den bestehenden Eintrag.</p>
        <Label for="master-ingredient-unit">Standardeinheit</Label>
        <Input id="master-ingredient-unit" v-model="draft.defaultUnit" maxlength="30" :disabled="saving" />
        <Label for="master-ingredient-category">Kategorie</Label>
        <Input id="master-ingredient-category" v-model="draft.category" maxlength="80" list="master-ingredient-categories" :disabled="saving" />
        <datalist id="master-ingredient-categories"><option v-for="entry in ingredientCategories" :key="entry.label" :value="entry.label" /></datalist>
        <Label for="master-ingredient-type">Typ</Label>
        <Input id="master-ingredient-type" v-model="draft.defaultType" maxlength="40" list="master-ingredient-types" :disabled="saving" />
        <datalist id="master-ingredient-types"><option v-for="type in ['Normal', 'Vegan', 'Vegetarisch']" :key="type" :value="type" /></datalist>
        <p v-if="editError" role="alert" class="text-sm text-destructive">{{ editError }}</p>
      </div>
    </AppModal>
    <AlertDialog v-model:open="deleteOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Zutat entfernen?</AlertDialogTitle>
          <AlertDialogDescription>Die benutzerdefinierten Vorgaben für „{{ deleteTarget?.name }}“ werden gelöscht. Bestehende Rezepte bleiben erhalten; ein Eintrag aus dem Basiskatalog kann weiterhin als Vorschlag erscheinen.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction as-child><Button variant="destructive" @click="remove">Entfernen</Button></AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Card>
</template>
