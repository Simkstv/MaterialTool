<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CopyPlus, Link2 } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import {
  suggestDuplicateGroupName,
  type MaterialGroup,
  type MaterialGroupCatalogItem,
} from './materialGroupsConfig'

export type DuplicateGroupMode = 'clone-items' | 'share-references'

export interface DuplicateGroupPayload {
  name: string
  mode: DuplicateGroupMode
  cloneItemIds: string[]
  includeNotes: boolean
}

const props = defineProps<{
  sourceGroup: MaterialGroup | null
  existingNames: string[]
  catalog: MaterialGroupCatalogItem[]
}>()

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  confirm: [payload: DuplicateGroupPayload]
}>()

const name = ref('')
const mode = ref<DuplicateGroupMode>('clone-items')
const includeNotes = ref(false)
const cloneSelection = ref<Record<string, boolean>>({})

const filledItems = computed(() =>
  (props.sourceGroup?.items ?? []).filter(item => item.name.trim().length > 0),
)

const catalogById = computed(() => {
  const map = new Map<string, MaterialGroupCatalogItem>()
  for (const item of props.catalog) {
    map.set(item.id, item)
  }
  return map
})

watch(open, (isOpen) => {
  if (!isOpen || !props.sourceGroup) return
  name.value = suggestDuplicateGroupName(props.sourceGroup.name, props.existingNames)
  mode.value = 'clone-items'
  includeNotes.value = false

  const nextSelection: Record<string, boolean> = {}
  for (const item of filledItems.value) {
    const catItem = item.catalogId ? catalogById.value.get(item.catalogId) : undefined
    // Pool-Material (z. B. Heringe, Gummihammer) bleibt standardmäßig verknüpft,
    // individuelle Teile (z. B. Kothenblatt, Kothenkreuz) erhalten standardmäßig neue IDs.
    nextSelection[item.id] = catItem ? !catItem.isPool : true
  }
  cloneSelection.value = nextSelection
}, { immediate: true })

const selectedCloneCount = computed(() =>
  filledItems.value.filter(item => Boolean(cloneSelection.value[item.id])).length,
)

const sharedCount = computed(() =>
  filledItems.value.length - selectedCloneCount.value,
)

const canSave = computed(() => name.value.trim().length > 0)

function setCloneSelected(itemId: string, checked: boolean | 'indeterminate') {
  cloneSelection.value = {
    ...cloneSelection.value,
    [itemId]: checked === true,
  }
}

function getItemMeta(itemCatalogId?: string): MaterialGroupCatalogItem | undefined {
  return itemCatalogId ? catalogById.value.get(itemCatalogId) : undefined
}

function handleConfirm() {
  if (!canSave.value || !props.sourceGroup) return
  const cloneItemIds = mode.value === 'clone-items'
    ? filledItems.value
        .filter(item => Boolean(cloneSelection.value[item.id]))
        .map(item => item.id)
    : []

  emit('confirm', {
    name: name.value.trim(),
    mode: mode.value,
    cloneItemIds,
    includeNotes: includeNotes.value,
  })
  open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    title="Materialgruppe duplizieren"
    :description="sourceGroup ? `Erstelle eine neue Gruppe basierend auf „${sourceGroup.name}“. Buchungen und Sperren werden nicht übernommen.` : ''"
    save-label="Duplizieren"
    :disabled="!canSave"
    size="md"
    @save="handleConfirm"
  >
    <form
      class="flex flex-col gap-5"
      @submit.prevent="handleConfirm"
    >
      <!-- Neuer Gruppenname -->
      <div class="flex flex-col gap-2">
        <Label for="duplicate-group-name">Name der neuen Gruppe</Label>
        <Input
          id="duplicate-group-name"
          v-model="name"
          placeholder="z. B. Kothe 2"
          autofocus
        />
      </div>

      <!-- Duplizier-Modus -->
      <div class="flex flex-col gap-2">
        <Label>Material-Zuordnung</Label>
        <RadioGroup
          v-model="mode"
          class="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          <label
            for="duplicate-mode-clone"
            :class="cn(
              'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
              mode === 'clone-items'
                ? 'border-primary bg-muted/40'
                : 'border-border hover:bg-muted/30',
            )"
          >
            <RadioGroupItem
              id="duplicate-mode-clone"
              value="clone-items"
              class="mt-0.5"
            />
            <div class="flex min-w-0 flex-col gap-1">
              <span class="flex items-center gap-1.5 text-sm font-medium leading-5 text-foreground">
                <CopyPlus class="size-3.5 shrink-0 text-muted-foreground" />
                Neue Exemplare
              </span>
              <span class="text-xs leading-4 text-muted-foreground">
                Gleiche Materialart, aber eigene neue IDs im Bestand (Status „Im Lager“).
              </span>
            </div>
          </label>

          <label
            for="duplicate-mode-share"
            :class="cn(
              'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
              mode === 'share-references'
                ? 'border-primary bg-muted/40'
                : 'border-border hover:bg-muted/30',
            )"
          >
            <RadioGroupItem
              id="duplicate-mode-share"
              value="share-references"
              class="mt-0.5"
            />
            <div class="flex min-w-0 flex-col gap-1">
              <span class="flex items-center gap-1.5 text-sm font-medium leading-5 text-foreground">
                <Link2 class="size-3.5 shrink-0 text-muted-foreground" />
                Nur verknüpfen
              </span>
              <span class="text-xs leading-4 text-muted-foreground">
                Behält die bestehenden Artikel-Referenzen bei (kein neuer Bestand).
              </span>
            </div>
          </label>
        </RadioGroup>
      </div>

      <!-- Auswahl pro Materialzeile (nur bei "Neue Exemplare") -->
      <div
        v-if="mode === 'clone-items' && filledItems.length > 0"
        class="flex flex-col gap-2"
      >
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-medium leading-5 text-muted-foreground">
            Welche Teile neu anlegen?
          </h3>
          <span class="text-xs text-muted-foreground tabular-nums">
            {{ selectedCloneCount }} neu · {{ sharedCount }} verknüpft
          </span>
        </div>

        <div class="max-h-56 overflow-y-auto rounded-lg border border-border">
          <div class="divide-y divide-border">
            <label
              v-for="item in filledItems"
              :key="item.id"
              class="flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40"
            >
              <Checkbox
                :model-value="Boolean(cloneSelection[item.id])"
                @update:model-value="(val) => setCloneSelected(item.id, val)"
              />

              <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                <div class="flex min-w-0 items-center gap-2">
                  <span class="truncate text-sm font-medium leading-5 text-foreground">
                    {{ item.name }}
                  </span>
                  <Badge
                    v-if="getItemMeta(item.catalogId)?.isPool"
                    variant="secondary"
                    class="shrink-0"
                  >
                    Pool
                  </Badge>
                </div>
                <span class="truncate text-xs leading-4 text-muted-foreground">
                  <template v-if="cloneSelection[item.id]">
                    Neues Exemplar ({{ getItemMeta(item.catalogId)?.materialType ?? item.name }})
                  </template>
                  <template v-else>
                    Bestehenden Artikel weiter nutzen
                  </template>
                </span>
              </div>

              <span class="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                {{ item.amount }}×
              </span>
            </label>
          </div>
        </div>
      </div>

      <!-- Notizen übernehmen -->
      <label class="flex cursor-pointer items-center gap-2.5">
        <Checkbox v-model="includeNotes" />
        <span class="text-sm text-foreground">
          Notizen aus „{{ sourceGroup?.name }}“ übernehmen
        </span>
      </label>
    </form>
  </AppModal>
</template>
