<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useWindowSize } from '@vueuse/core'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
import { createRecipeFromModalData, type RecipeModalSavePayload } from '@/composables/useRecipes'
import {
  Check,
  CornerDownLeft,
  Flag,
  Plus,
  Rocket,
  Trash2,
  Utensils,
  UtensilsCrossed,
  X,
} from '@lucide/vue'

import PersonTag from '@/components/common/PersonTag.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import { type PlanerBlockType } from './PlanerBlock.vue'
import PlanerAttachments, { type PlanerAttachment } from './PlanerAttachments.vue'
import PlanerDateTimeRange from './PlanerDateTimeRange.vue'
import PlanerPeopleList from './PlanerPeopleList.vue'
import PlanerRecipePicker from './PlanerRecipePicker.vue'
import { usePendingPlanerAttachments } from '@/composables/usePendingPlanerAttachments'
import { usePlanerPeoplePicker } from '@/composables/usePlanerPeoplePicker'
import {
  resolvePersonFromOptions,
  usePlanerRecipes,
  type PersonOption,
  type PlanerDayOption,
  type RecipeOption,
} from './planerConfig'

export type { PlanerDayOption }

export interface PlanerModalBlock {
  id?: string
  dayId: string
  title: string
  startMinutes: number
  endMinutes: number
  type: PlanerBlockType
  people: string[]
  peopleUserIds?: string[]
  recipeId?: string
  recipeName?: string
  recipeIds?: string[]
  noRecipe?: boolean
  /** Nur beim Anlegen: noch nicht hochgeladene Anhänge. */
  attachments?: PlanerAttachment[]
}

export interface PlanerAnchorRect {
  left: number
  top: number
  width: number
  height: number
}

const props = withDefaults(defineProps<{
  block: PlanerModalBlock | null
  anchorRect: PlanerAnchorRect | null
  days: PlanerDayOption[]
  people?: PersonOption[]
  currentUserName?: string
}>(), {
  people: () => [],
  currentUserName: '',
})

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  save: [payload: PlanerModalBlock]
  delete: [id: string]
  moreOptions: [payload: PlanerModalBlock]
}>()

const { recipes: availableRecipes, recipesBusy, addRecipe, findRecipe } = usePlanerRecipes()
const { width: viewportWidth, height: viewportHeight } = useWindowSize()

const MODAL_WIDTH = 480
const MODAL_SIDE_OFFSET = 10
const MODAL_COLLISION_PADDING = 16

const popoverPlacement = computed<{
  side: 'right' | 'left' | 'bottom' | 'top'
  align: 'start' | 'center'
}>(() => {
  const rect = props.anchorRect
  if (!rect) {
    return { side: 'right', align: 'start' }
  }

  const requiredHorizontal = MODAL_WIDTH + MODAL_SIDE_OFFSET + MODAL_COLLISION_PADDING
  const spaceRight = viewportWidth.value - (rect.left + rect.width)
  if (spaceRight >= requiredHorizontal) {
    return { side: 'right', align: 'start' }
  }

  const spaceLeft = rect.left
  if (spaceLeft >= requiredHorizontal) {
    return { side: 'left', align: 'start' }
  }

  const spaceBottom = viewportHeight.value - (rect.top + rect.height)
  const spaceTop = rect.top
  return {
    side: spaceBottom >= spaceTop ? 'bottom' : 'top',
    align: 'center',
  }
})

const form = reactive({
  id: '' as string | undefined,
  title: '',
  type: 'Programm' as PlanerBlockType,
  dayId: '',
  startMinutes: 10 * 60,
  endMinutes: 11 * 60 + 30,
  people: [] as string[],
  peopleUserIds: [] as string[],
  recipeIds: [] as string[],
  noRecipe: false,
  attachments: [] as PlanerAttachment[],
})

/** Offener Anlege-Entwurf: Wird er verworfen, werden seine Objekt-URLs freigegeben. */
let hasUnsavedCreateDraft = false
const {
  isPreparing: isPreparingAttachments,
  startSession: startAttachmentSession,
  addFiles,
  addLink,
  remove: removeAttachment,
  rejectFiles,
  release: releaseAttachments,
} = usePendingPlanerAttachments({
  read: () => form.attachments,
  write: (attachments) => { form.attachments = attachments },
  uploadedBy: () => props.currentUserName,
})

const dayPickerOpen = ref(false)
const peopleOpen = ref(false)
const peopleAnchorRef = ref<HTMLElement | null>(null)
const peopleInputRef = ref<HTMLInputElement | null>(null)
const recipeOpen = ref(false)
const recipeQuery = ref('')
const recipeModalOpen = ref(false)
const { canCreateRecipes } = useRecipePermissions()

function isPersonSelected(person: PersonOption): boolean {
  return form.peopleUserIds.includes(person.id)
    || form.people.includes(person.shortName)
    || form.people.includes(person.name)
}

function togglePerson(person: PersonOption) {
  if (isPersonSelected(person)) {
    form.people = form.people.filter(
      entry => entry !== person.shortName && entry !== person.name && entry !== person.id,
    )
    form.peopleUserIds = form.peopleUserIds.filter(id => id !== person.id)
  }
  else {
    form.people = [...form.people, person.name]
    form.peopleUserIds = form.peopleUserIds.includes(person.id)
      ? form.peopleUserIds
      : [...form.peopleUserIds, person.id]
  }
}

function removePerson(label: string) {
  const match = resolvePersonFromOptions(label, props.people)
  form.people = form.people.filter(entry => entry !== label)
  if (match) {
    form.peopleUserIds = form.peopleUserIds.filter(id => id !== match.id)
  }
}

const {
  query: personQuery,
  highlightedIndex: highlightedPersonIndex,
  filteredPeople,
  completionSuffix: personCompletionSuffix,
  handleKeydown: handlePeopleKeydown,
  reset: resetPeoplePicker,
} = usePlanerPeoplePicker({
  open: peopleOpen,
  people: computed(() => props.people),
  isSelected: isPersonSelected,
  onToggle: togglePerson,
  onBackspaceEmpty: () => {
    if (form.people.length > 0) {
      const removed = form.people[form.people.length - 1]
      form.people = form.people.slice(0, -1)
      if (removed) {
        const match = resolvePersonFromOptions(removed, props.people)
        if (match) {
          form.peopleUserIds = form.peopleUserIds.filter(id => id !== match.id)
        }
      }
    }
  },
})

watch(
  () => [open.value, props.block] as const,
  ([isOpen, block]) => {
    startAttachmentSession()
    if (hasUnsavedCreateDraft) releaseAttachments(form.attachments)
    hasUnsavedCreateDraft = false
    if (!isOpen || !block) return
    hasUnsavedCreateDraft = !block.id
    form.attachments = [...(block.attachments ?? [])]
    form.id = block.id
    form.title = block.title
    form.type = block.type
    form.dayId = block.dayId
    form.startMinutes = block.startMinutes
    form.endMinutes = block.endMinutes
    form.people = [...block.people]
    form.peopleUserIds = block.peopleUserIds ? [...block.peopleUserIds] : []
    form.recipeIds = block.recipeIds?.length
      ? Array.from(new Set(block.recipeIds.filter(Boolean)))
      : (block.recipeId ? [block.recipeId] : [])
    form.noRecipe = block.noRecipe === true
    resetPeoplePicker()
    recipeQuery.value = ''
    dayPickerOpen.value = false
    peopleOpen.value = false
    recipeOpen.value = false
  },
  { immediate: true },
)

function focusPeopleInput() {
  peopleOpen.value = true
  nextTick(() => {
    peopleInputRef.value?.focus()
  })
}

const selectedRecipes = computed<RecipeOption[]>(() =>
  form.recipeIds
    .map(id => findRecipe(id))
    .filter((r): r is RecipeOption => Boolean(r)),
)

function toggleRecipe(recipe: RecipeOption) {
  if (form.recipeIds.includes(recipe.id)) {
    form.recipeIds = form.recipeIds.filter(id => id !== recipe.id)
  }
  else {
    form.recipeIds = [...form.recipeIds, recipe.id]
  }
}

function removeRecipe(recipeId: string) {
  form.recipeIds = form.recipeIds.filter(id => id !== recipeId)
}

async function handleRecipeCreated(data: RecipeModalSavePayload) {
  // Erst speichern: Die endgültige Rezept-ID vergibt das Backend.
  const result = await addRecipe(createRecipeFromModalData(data))
  if (!result.ok || !result.recipe) return
  form.recipeIds = [...form.recipeIds, result.recipe.id]
  recipeModalOpen.value = false
}

function buildPayload(useFallbackTitle = true): PlanerModalBlock {
  const isFood = form.type === 'Essen'
  const recipeIds = isFood ? [...form.recipeIds] : []
  const recipeNames = isFood
    ? selectedRecipes.value.map(r => r.name).filter(Boolean)
    : []
  return {
    id: form.id,
    dayId: form.dayId,
    title: form.title.trim() || (useFallbackTitle ? 'Neuer Block' : ''),
    startMinutes: form.startMinutes,
    endMinutes: form.endMinutes,
    type: form.type,
    people: [...form.people],
    peopleUserIds: [...form.peopleUserIds],
    recipeId: recipeIds[0],
    recipeName: recipeNames.length > 0 ? recipeNames.join(', ') : undefined,
    recipeIds,
    noRecipe: isFood && recipeIds.length === 0 && form.noRecipe,
    attachments: [...form.attachments],
  }
}

function save() {
  if (!open.value || isPreparingAttachments.value) return
  hasUnsavedCreateDraft = false
  emit('save', buildPayload(true))
  open.value = false
}

function openMoreOptions() {
  if (!open.value || isPreparingAttachments.value) return
  hasUnsavedCreateDraft = false
  emit('moreOptions', buildPayload(false))
  open.value = false
}

function removeBlock() {
  if (!form.id) return
  emit('delete', form.id)
  open.value = false
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverAnchor as-child>
      <div
        v-show="anchorRect"
        aria-hidden="true"
        class="pointer-events-none fixed"
        :style="anchorRect ? {
          left: `${anchorRect.left}px`,
          top: `${anchorRect.top}px`,
          width: `${anchorRect.width}px`,
          height: `${anchorRect.height}px`,
        } : { left: '0px', top: '0px', width: '0px', height: '0px' }"
      />
    </PopoverAnchor>

    <PopoverContent
      :side="popoverPlacement.side"
      :align="popoverPlacement.align"
      :side-offset="MODAL_SIDE_OFFSET"
      :collision-padding="MODAL_COLLISION_PADDING"
      avoid-collisions
      class="flex max-h-[calc(100dvh-2rem)] w-[480px] max-w-[min(calc(100vw-2rem),var(--reka-popover-content-available-width))] flex-col overflow-hidden rounded-xl bg-background p-0 shadow-lg"
      @open-auto-focus="(e) => { if (form.id) e.preventDefault() }"
      @interact-outside="(e) => { if (recipeModalOpen || dayPickerOpen) e.preventDefault() }"
    >
      <!-- Header (Title Input + Close + Blocktyp Tabs) -->
      <div class="flex shrink-0 flex-col border-b border-border">
        <div class="flex items-center justify-between gap-2 px-4 py-3">
          <Input
            v-model="form.title"
            aria-label="Blocktitel"
            placeholder="Neuer Block"
            class="h-9 max-w-[300px] text-base font-medium"
          />

          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="size-9 shrink-0 rounded-lg"
            aria-label="Schließen"
            @click="open = false"
          >
            <X class="size-4" />
          </Button>
        </div>

        <Tabs
          v-model="form.type"
          class="w-full gap-0 px-4 pb-3"
        >
          <TabsList variant="nav">
            <TabsTrigger
              value="Programm"
              variant="nav"
              tone="indigo"
            >
              <Rocket class="size-4" />
              Programm
            </TabsTrigger>
            <TabsTrigger
              value="Essen"
              variant="nav"
              tone="mint"
            >
              <Utensils class="size-4" />
              Essen
            </TabsTrigger>
            <TabsTrigger
              value="Neutral"
              variant="nav"
              tone="amber"
            >
              <Flag class="size-4" />
              Sonstiges
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <!-- Content -->
      <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5">
        <!-- Datum und Uhrzeiten -->
        <PlanerDateTimeRange
          v-model:day-id="form.dayId"
          v-model:start-minutes="form.startMinutes"
          v-model:end-minutes="form.endMinutes"
          v-model:day-picker-open="dayPickerOpen"
          :days="days"
        />

        <!-- Verantwortliche · Mehrfachauswahl -->
        <Popover v-model:open="peopleOpen">
          <PopoverAnchor as-child>
            <div
              ref="peopleAnchorRef"
              class="flex min-h-10 w-full cursor-text items-center gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-sm shadow-xs focus-within:field-focus"
              @click="focusPeopleInput"
            >
              <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <PersonTag
                  v-for="person in form.people"
                  :key="person"
                  :name="person"
                  :avatar="resolvePersonFromOptions(person, props.people)?.avatar"
                  :initials="resolvePersonFromOptions(person, props.people)?.initials"
                  :avatar-class="resolvePersonFromOptions(person, props.people)?.avatarClass"
                  variant="outline"
                  removable
                  @remove="removePerson(person)"
                />

                <div class="relative min-w-[100px] flex-1">
                  <div
                    v-if="personCompletionSuffix"
                    aria-hidden="true"
                    class="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-sm whitespace-pre"
                  >
                    <span class="invisible">{{ personQuery }}</span>
                    <span class="text-muted-foreground">{{ personCompletionSuffix }}</span>
                  </div>
                  <input
                    ref="peopleInputRef"
                    v-model="personQuery"
                    type="text"
                    :placeholder="form.people.length ? 'Weitere …' : 'Verantwortliche hinzufügen'"
                    class="relative w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                    @focus="peopleOpen = true"
                    @keydown="handlePeopleKeydown"
                  >
                </div>
              </div>

              <CornerDownLeft class="size-3.5 shrink-0 text-muted-foreground" />
            </div>
          </PopoverAnchor>

          <PopoverContent
            align="start"
            :collision-padding="16"
            avoid-collisions
            class="w-(--reka-popover-trigger-width) overflow-hidden p-0"
            @open-auto-focus.prevent
            @interact-outside="(e) => { if (peopleAnchorRef?.contains(e.target as Node)) e.preventDefault() }"
          >
            <PlanerPeopleList
              :people="filteredPeople"
              :selected="form.people"
              :highlighted-index="highlightedPersonIndex"
              max-height="216px"
              @highlight="highlightedPersonIndex = $event"
              @toggle="togglePerson"
            />
          </PopoverContent>
        </Popover>

        <!-- Essen: Gerichte suchen + Neues Rezept -->
        <template v-if="form.type === 'Essen'">
          <Separator />

          <div class="flex flex-col gap-3">
            <div class="flex items-center gap-3">
              <PlanerRecipePicker
                v-model:open="recipeOpen"
                v-model:query="recipeQuery"
                :recipes="availableRecipes"
                :selected-ids="form.recipeIds"
                multiple
                placeholder="Gerichte suchen …"
                aria-label="Gerichte suchen"
                @toggle="toggleRecipe"
              />

              <Button
                v-if="canCreateRecipes"
                type="button"
                variant="outline"
                class="shrink-0"
                @click="recipeModalOpen = true"
              >
                <Plus class="size-4" />
                Neues Rezept
              </Button>
            </div>

            <!-- Selected recipe cards -->
            <div
              v-if="selectedRecipes.length > 0"
              class="flex flex-col gap-2"
            >
              <div
                v-for="recipe in selectedRecipes"
                :key="recipe.id"
                class="flex items-center gap-3 rounded-lg border border-border bg-card p-2"
              >
                <div class="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary text-muted-foreground">
                  <img
                    v-if="recipe.imageUrl"
                    :src="recipe.imageUrl"
                    :alt="recipe.name"
                    class="size-full object-cover"
                  >
                  <UtensilsCrossed v-else class="size-5" />
                </div>

                <div class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-sm font-medium leading-5 text-foreground">
                    {{ recipe.name }}
                  </span>
                  <span class="truncate text-xs leading-4 text-muted-foreground">
                    {{ recipe.diet }}
                  </span>
                </div>

                <Button
                  type="button"
                  variant="ghost-destructive"
                  size="icon-sm"
                  :aria-label="`${recipe.name} entfernen`"
                  @click="removeRecipe(recipe.id)"
                >
                  <Trash2 class="size-4" />
                </Button>
              </div>
            </div>
          </div>
        </template>

        <template v-if="!form.id">
          <Separator />
          <PlanerAttachments
            :attachments="form.attachments"
            :uploaded-by="props.currentUserName"
            :is-uploading="isPreparingAttachments"
            @add-files="addFiles"
            @files-rejected="rejectFiles"
            @add-link="addLink"
            @remove="removeAttachment"
          />
        </template>
      </div>

      <!-- Footer -->
      <div class="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/50 px-4 py-3">
        <div>
          <Button
            v-if="form.id"
            type="button"
            variant="ghost-destructive"
            @click="removeBlock"
          >
            <Trash2 class="size-4" />
            Löschen
          </Button>
        </div>

        <div class="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            :disabled="isPreparingAttachments"
            @click="openMoreOptions"
          >
            Weitere Optionen
          </Button>
          <Button
            type="button"
            :disabled="isPreparingAttachments"
            @click="save"
          >
            Speichern
          </Button>
        </div>
      </div>
    </PopoverContent>
  </Popover>

  <RecipeModal
    v-model:open="recipeModalOpen"
    :loading="recipesBusy"
    @save="handleRecipeCreated"
  />
</template>
