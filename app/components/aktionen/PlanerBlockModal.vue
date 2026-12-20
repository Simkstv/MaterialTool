<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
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

import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import PersonTag from '@/components/common/PersonTag.vue'
import SearchInput from '@/components/common/SearchInput.vue'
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
import PlanerDateTimeRange from './PlanerDateTimeRange.vue'
import PlanerPeopleList from './PlanerPeopleList.vue'
import {
  PLANER_PEOPLE,
  resolvePlanerPerson,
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
  recipeId?: string
  recipeName?: string
}

export interface PlanerAnchorRect {
  left: number
  top: number
  width: number
  height: number
}

const props = defineProps<{
  block: PlanerModalBlock | null
  anchorRect: PlanerAnchorRect | null
  days: PlanerDayOption[]
}>()

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  save: [payload: PlanerModalBlock]
  delete: [id: string]
  moreOptions: [payload: PlanerModalBlock]
}>()

const { recipes: availableRecipes, addRecipe, findRecipe } = usePlanerRecipes()

const form = reactive({
  id: '' as string | undefined,
  title: '',
  type: 'Programm' as PlanerBlockType,
  dayId: 'fri',
  startMinutes: 10 * 60,
  endMinutes: 11 * 60 + 30,
  people: [] as string[],
  recipeId: undefined as string | undefined,
})

const dayPickerOpen = ref(false)
const peopleOpen = ref(false)
const peopleAnchorRef = ref<HTMLElement | null>(null)
const peopleInputRef = ref<HTMLInputElement | null>(null)
const peopleItemRefs = ref<HTMLElement[]>([])
const highlightedPersonIndex = ref(-1)
const personQuery = ref('')
const recipeOpen = ref(false)
const recipeAnchorRef = ref<HTMLElement | null>(null)
const recipeQuery = ref('')
const recipeModalOpen = ref(false)

watch(
  () => [open.value, props.block] as const,
  ([isOpen, block]) => {
    if (!isOpen || !block) return
    form.id = block.id
    form.title = block.title
    form.type = block.type
    form.dayId = block.dayId
    form.startMinutes = block.startMinutes
    form.endMinutes = block.endMinutes
    form.people = [...block.people]
    form.recipeId = block.recipeId
    personQuery.value = ''
    highlightedPersonIndex.value = -1
    recipeQuery.value = ''
    dayPickerOpen.value = false
    peopleOpen.value = false
    recipeOpen.value = false
  },
  { immediate: true },
)

const filteredPeople = computed(() => {
  const q = personQuery.value.trim().toLowerCase()
  if (!q) return PLANER_PEOPLE
  return PLANER_PEOPLE.filter(p =>
    p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q),
  )
})

function isPersonSelected(person: PersonOption): boolean {
  return form.people.includes(person.shortName) || form.people.includes(person.name)
}

function togglePerson(person: PersonOption) {
  if (isPersonSelected(person)) {
    form.people = form.people.filter(
      entry => entry !== person.shortName && entry !== person.name,
    )
  }
  else {
    form.people = [...form.people, person.shortName]
  }
}

function removePerson(label: string) {
  form.people = form.people.filter(entry => entry !== label)
}

function addPersonFromInput() {
  const firstMatch = filteredPeople.value[0]
  if (firstMatch && !isPersonSelected(firstMatch)) {
    togglePerson(firstMatch)
    personQuery.value = ''
  }
}

function focusPeopleInput() {
  peopleOpen.value = true
  nextTick(() => {
    peopleInputRef.value?.focus()
  })
}

watch(personQuery, () => {
  highlightedPersonIndex.value = -1
})

watch(peopleOpen, (isOpen) => {
  if (!isOpen) {
    highlightedPersonIndex.value = -1
  }
})

function handlePeopleKeydown(event: KeyboardEvent) {
  const list = filteredPeople.value

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!peopleOpen.value) {
      peopleOpen.value = true
    }
    if (list.length === 0) return
    const nextIdx = highlightedPersonIndex.value < list.length - 1
      ? highlightedPersonIndex.value + 1
      : 0
    highlightedPersonIndex.value = nextIdx
    nextTick(() => {
      peopleItemRefs.value[nextIdx]?.scrollIntoView({ block: 'nearest' })
    })
    return
  }

  if (event.key === 'ArrowUp') {
    if (!peopleOpen.value || list.length === 0) return
    event.preventDefault()
    const nextIdx = highlightedPersonIndex.value > 0
      ? highlightedPersonIndex.value - 1
      : -1
    highlightedPersonIndex.value = nextIdx
    if (nextIdx >= 0) {
      nextTick(() => {
        peopleItemRefs.value[nextIdx]?.scrollIntoView({ block: 'nearest' })
      })
    }
    return
  }

  if (event.key === 'Escape' && peopleOpen.value) {
    event.preventDefault()
    event.stopPropagation()
    peopleOpen.value = false
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    if (peopleOpen.value && highlightedPersonIndex.value >= 0 && list[highlightedPersonIndex.value]) {
      togglePerson(list[highlightedPersonIndex.value]!)
      return
    }
    addPersonFromInput()
  }
}

function handlePersonBackspace() {
  if (personQuery.value === '' && form.people.length > 0) {
    form.people = form.people.slice(0, -1)
  }
}

const filteredRecipes = computed(() => {
  const q = recipeQuery.value.trim().toLowerCase()
  if (!q) return availableRecipes.value
  return availableRecipes.value.filter(r =>
    r.name.toLowerCase().includes(q) || r.diet.toLowerCase().includes(q),
  )
})

const selectedRecipe = computed(() => findRecipe(form.recipeId))

function selectRecipe(recipe: RecipeOption) {
  form.recipeId = recipe.id
  recipeOpen.value = false
  recipeQuery.value = ''
}

function handleRecipeCreated(data: { name: string; tags: string[]; image?: File | null }) {
  const newRecipe: RecipeOption = {
    id: `recipe-${Date.now()}`,
    name: data.name.trim(),
    diet: data.tags.length ? data.tags.join(' · ') : 'Rezept',
    imageUrl: data.image ? URL.createObjectURL(data.image) : undefined,
    portions: 42,
    ingredients: [],
    steps: [],
  }
  addRecipe(newRecipe)
  form.recipeId = newRecipe.id
  recipeModalOpen.value = false
}

function buildPayload(): PlanerModalBlock {
  return {
    id: form.id,
    dayId: form.dayId,
    title: form.title.trim() || 'Neuer Block',
    startMinutes: form.startMinutes,
    endMinutes: form.endMinutes,
    type: form.type,
    people: [...form.people],
    recipeId: form.type === 'Essen' ? form.recipeId : undefined,
    recipeName: form.type === 'Essen' ? selectedRecipe.value?.name : undefined,
  }
}

function save() {
  emit('save', buildPayload())
  open.value = false
}

function openMoreOptions() {
  emit('moreOptions', buildPayload())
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
      side="right"
      align="start"
      :side-offset="10"
      :collision-padding="16"
      avoid-collisions
      class="flex max-h-[calc(100dvh-2rem)] w-[480px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl bg-background p-0 shadow-lg"
      @open-auto-focus="(e) => { if (form.id) e.preventDefault() }"
      @interact-outside="(e) => { if (recipeModalOpen || dayPickerOpen) e.preventDefault() }"
    >
      <!-- Header (Title Input + Close + Blocktyp Tabs) -->
      <div class="flex shrink-0 flex-col border-b border-border">
        <div class="flex items-center justify-between gap-2 px-4 py-3">
          <Input
            v-model="form.title"
            aria-label="Blocktitel"
            placeholder="Blockname …"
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
              class="data-[state=active]:bg-brand-indigo data-[state=active]:text-brand-indigo-foreground"
            >
              <Rocket class="size-4" />
              Programm
            </TabsTrigger>
            <TabsTrigger
              value="Essen"
              variant="nav"
              class="data-[state=active]:bg-brand-mint data-[state=active]:text-brand-mint-foreground"
            >
              <Utensils class="size-4" />
              Essen
            </TabsTrigger>
            <TabsTrigger
              value="Neutral"
              variant="nav"
              class="data-[state=active]:bg-brand-amber data-[state=active]:text-brand-amber-foreground"
            >
              <Flag class="size-4" />
              Neutral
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
              class="flex min-h-10 w-full cursor-text items-center gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-sm shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50"
              @click="focusPeopleInput"
            >
              <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <PersonTag
                  v-for="person in form.people"
                  :key="person"
                  :name="person"
                  :avatar="resolvePlanerPerson(person)?.avatar"
                  :initials="resolvePlanerPerson(person)?.initials"
                  :avatar-class="resolvePlanerPerson(person)?.avatarClass"
                  variant="outline"
                  removable
                  @remove="removePerson(person)"
                />

                <input
                  ref="peopleInputRef"
                  v-model="personQuery"
                  type="text"
                  :placeholder="form.people.length ? 'Weitere …' : 'Verantwortliche hinzufügen'"
                  class="min-w-[100px] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  @focus="peopleOpen = true"
                  @keydown="handlePeopleKeydown"
                  @keydown.backspace="handlePersonBackspace"
                >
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
              <Popover v-model:open="recipeOpen">
                <PopoverAnchor as-child>
                  <div
                    ref="recipeAnchorRef"
                    class="flex-1"
                    @click="recipeOpen = true"
                  >
                    <SearchInput
                      v-model="recipeQuery"
                      placeholder="Gerichte suchen …"
                      aria-label="Gerichte suchen"
                      @focus="recipeOpen = true"
                    />
                  </div>
                </PopoverAnchor>

                <PopoverContent
                  align="start"
                  :collision-padding="16"
                  avoid-collisions
                  class="w-(--reka-popover-trigger-width) overflow-hidden p-0"
                  @open-auto-focus.prevent
                  @interact-outside="(e) => { if (recipeAnchorRef?.contains(e.target as Node)) e.preventDefault() }"
                >
                  <MenuScrollContainer
                    available-height-var="--reka-popover-content-available-height"
                    max-height="240px"
                  >
                    <button
                      v-for="recipe in filteredRecipes"
                      :key="recipe.id"
                      type="button"
                      class="flex w-full items-center gap-3 rounded-sm px-2 py-2 text-left transition-colors hover:bg-accent"
                      @click="selectRecipe(recipe)"
                    >
                      <div class="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary text-muted-foreground">
                        <img
                          v-if="recipe.imageUrl"
                          :src="recipe.imageUrl"
                          :alt="recipe.name"
                          class="size-full object-cover"
                        >
                        <UtensilsCrossed v-else class="size-4" />
                      </div>

                      <div class="flex min-w-0 flex-1 flex-col">
                        <span class="truncate text-sm font-medium leading-5 text-foreground">
                          {{ recipe.name }}
                        </span>
                        <span class="truncate text-xs leading-4 text-muted-foreground">
                          {{ recipe.diet }}
                        </span>
                      </div>

                      <span
                        class="flex size-4 shrink-0 items-center justify-center rounded-full border"
                        :class="form.recipeId === recipe.id ? 'border-primary bg-primary' : 'border-input'"
                      >
                        <span
                          v-if="form.recipeId === recipe.id"
                          class="size-1.5 rounded-full bg-primary-foreground"
                        />
                      </span>
                    </button>
                  </MenuScrollContainer>
                </PopoverContent>
              </Popover>

              <Button
                type="button"
                variant="outline"
                class="shrink-0"
                @click="recipeModalOpen = true"
              >
                <Plus class="size-4" />
                Neues Rezept
              </Button>
            </div>

            <!-- Selected recipe card -->
            <div
              v-if="selectedRecipe"
              class="flex items-center gap-3 rounded-lg border border-border bg-card p-2"
            >
              <div class="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary text-muted-foreground">
                <img
                  v-if="selectedRecipe.imageUrl"
                  :src="selectedRecipe.imageUrl"
                  :alt="selectedRecipe.name"
                  class="size-full object-cover"
                >
                <UtensilsCrossed v-else class="size-5" />
              </div>

              <div class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-sm font-medium leading-5 text-foreground">
                  {{ selectedRecipe.name }}
                </span>
                <span class="truncate text-xs leading-4 text-muted-foreground">
                  {{ selectedRecipe.diet }}
                </span>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                aria-label="Gericht entfernen"
                @click="form.recipeId = undefined"
              >
                <Trash2 class="size-4" />
              </Button>
            </div>
          </div>
        </template>
      </div>

      <!-- Footer -->
      <div class="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-muted/50 px-4 py-3">
        <div>
          <Button
            v-if="form.id"
            type="button"
            variant="ghost"
            class="text-destructive hover:bg-destructive/10 hover:text-destructive"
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
            @click="openMoreOptions"
          >
            Weitere Optionen
          </Button>
          <Button
            type="button"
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
    @save="handleRecipeCreated"
  />
</template>
