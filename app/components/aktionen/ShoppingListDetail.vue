<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { toast } from 'vue-sonner'
import {
  ArrowRightToLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
  SendHorizontal,
  ShoppingBasket,
} from '@lucide/vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DoneCheck from '@/components/common/DoneCheck.vue'
import MobileBackHeader from '@/components/common/MobileBackHeader.vue'
import MobileFab from '@/components/common/MobileFab.vue'
import MobileMenu from '@/components/common/MobileMenu.vue'
import MobileMenuItem from '@/components/common/MobileMenuItem.vue'
import RecipeThumbnail from '@/components/cookbook/RecipeThumbnail.vue'
import TaskCount from '@/components/inbox/TaskCount.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import type {
  PlannedRecipeEntry,
  ShoppingListRecord,
} from '@/composables/useShoppingLists'
import { resolveIngredientCategoryIcon } from '@/lib/ingredientCategories'
import {
  aggregateShoppingList,
  buildShoppingListExportFilename,
  formatShoppingListAsCsv,
  formatShoppingListAsText,
  parseQuickShoppingItem,
  resolveRecipePortions,
  type AggregatedIngredient,
} from '@/lib/shoppingList'
import { cn } from '@/lib/utils'
import ShoppingListIngredientRow from './ShoppingListIngredientRow.vue'

export interface ResolvedEntryWithDay extends PlannedRecipeEntry {
  dayLabel: string
}

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  list: ShoppingListRecord | null
  title: string
  /** Titel beim Kopieren, Versenden und Herunterladen */
  exportTitle: string
  entries: ResolvedEntryWithDay[]
  defaultPortions: number
  /** Nur ansehen und ausgeben */
  readonly?: boolean
}>()

const emit = defineEmits<{
  edit: []
  delete: []
  toggleIngredient: [key: string, checked?: boolean]
  resetChecked: []
  addCustomItem: [payload: { name: string; amount: string; category: string }]
  removeItem: [item: AggregatedIngredient]
}>()

const isMobile = useMediaQuery('(max-width: 767px)')
const confirmDeleteOpen = ref(false)
/** Ohne eigene Wahl klappt „Erledigt“ zu, sobald alles eingekauft ist */
const checkedExpandedChoice = ref<boolean | null>(null)
const listScrollRef = ref<HTMLElement | null>(null)
const isQuickAddOpen = ref(false)
const quickItemText = ref('')
const quickFormRef = ref<HTMLElement | null>(null)
const quickInputRef = ref<{ $el?: HTMLInputElement } | null>(null)
const highlightedKey = ref<string | null>(null)
const keyboardInset = ref(0)
const toastLiftPx = ref(0)
let highlightTimer: ReturnType<typeof setTimeout> | null = null
let blurCloseTimer: ReturnType<typeof setTimeout> | null = null
let toastObserver: MutationObserver | null = null
let awaitingCustomScroll = false
let ignoreScrollCloseUntil = 0
let lastQuickScrollTop = 0
let previousCustomIds = new Set<string>()

function updateToastLift() {
  if (typeof window === 'undefined' || window.innerWidth >= 768) {
    toastLiftPx.value = 0
    return
  }
  const activeToast = document.querySelector('[data-sonner-toast][data-removed="false"]') as HTMLElement | null
  if (!activeToast) {
    toastLiftPx.value = 0
    return
  }
  const rect = activeToast.getBoundingClientRect()
  toastLiftPx.value = rect.height > 0 ? Math.ceil(rect.height + 16) : 72
}

function attachToastObserver() {
  if (typeof window === 'undefined' || toastObserver) return
  updateToastLift()
  const target = document.querySelector('[data-sonner-toaster]') ?? document.body
  toastObserver = new MutationObserver(() => {
    requestAnimationFrame(updateToastLift)
  })
  toastObserver.observe(target, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-removed', 'data-visible', 'data-mounted'],
  })
  window.addEventListener('resize', updateToastLift)
}

function detachToastObserver() {
  toastObserver?.disconnect()
  toastObserver = null
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', updateToastLift)
  }
  toastLiftPx.value = 0
}

function updateKeyboardInset() {
  if (typeof window === 'undefined') {
    keyboardInset.value = 0
    return
  }
  const vv = window.visualViewport
  if (!vv) {
    keyboardInset.value = 0
    return
  }
  const containerEl = quickFormRef.value?.offsetParent ?? listScrollRef.value?.offsetParent
  const containerBottom = containerEl instanceof HTMLElement
    ? containerEl.getBoundingClientRect().bottom
    : document.documentElement.clientHeight
  const rawInset = Math.round(containerBottom - (vv.height + vv.offsetTop))
  // Nur echte Tastatur-Offsets (> 100 px) berücksichtigen, damit eine Browser-Leiste
  // unten (z. B. Android Chrome Adressleiste bei interactive-widget=resizes-content)
  // das Eingabefeld nicht zusätzlich nach oben schiebt.
  keyboardInset.value = rawInset > 100 ? rawInset : 0
}

function attachViewportListeners() {
  if (typeof window === 'undefined') return
  updateKeyboardInset()
  window.visualViewport?.addEventListener('resize', updateKeyboardInset)
  window.visualViewport?.addEventListener('scroll', updateKeyboardInset)
  window.addEventListener('resize', updateKeyboardInset)
}

function detachViewportListeners() {
  if (typeof window !== 'undefined') {
    window.visualViewport?.removeEventListener('resize', updateKeyboardInset)
    window.visualViewport?.removeEventListener('scroll', updateKeyboardInset)
    window.removeEventListener('resize', updateKeyboardInset)
  }
  keyboardInset.value = 0
}

function clearBlurCloseTimer() {
  if (blurCloseTimer) {
    clearTimeout(blurCloseTimer)
    blurCloseTimer = null
  }
}

function handleInteractOutside(event: Event) {
  const target = event.target as Element | null
  if (target?.closest('[data-sonner-toaster]')) {
    event.preventDefault()
  }
}

function handleDocumentPointerDown(event: PointerEvent) {
  if (!isQuickAddOpen.value) return
  const target = event.target as Node | null
  if (!target) return
  if (quickFormRef.value && quickFormRef.value.contains(target)) return
  if (target instanceof Element && target.closest('[data-sonner-toaster]')) return
  closeQuickAdd()
}

function handleQuickInputBlur() {
  if (!isQuickAddOpen.value) return
  clearBlurCloseTimer()
  blurCloseTimer = setTimeout(() => {
    blurCloseTimer = null
    if (!isQuickAddOpen.value) return
    const active = document.activeElement
    if (active && quickFormRef.value?.contains(active)) return
    closeQuickAdd()
  }, 150)
}

function handleListScrollForQuickAdd(event: Event) {
  const el = event.target as HTMLElement | null
  if (!el) return
  const current = el.scrollTop
  const delta = Math.abs(current - lastQuickScrollTop)
  lastQuickScrollTop = current
  if (!isQuickAddOpen.value) return
  if (Date.now() < ignoreScrollCloseUntil) return
  if (delta > 8) {
    closeQuickAdd()
  }
}

async function openQuickAdd() {
  clearBlurCloseTimer()
  isQuickAddOpen.value = true
  attachViewportListeners()
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  await nextTick()
  const el = quickInputRef.value?.$el
  if (el && typeof el.focus === 'function') {
    el.focus({ preventScroll: true })
  }
}

function closeQuickAdd() {
  clearBlurCloseTimer()
  detachViewportListeners()
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  }
  isQuickAddOpen.value = false
  quickItemText.value = ''
}

function submitQuickItem() {
  clearBlurCloseTimer()
  const parsed = parseQuickShoppingItem(quickItemText.value)
  if (!parsed) return
  previousCustomIds = new Set((props.list?.customItems ?? []).map(i => i.id))
  awaitingCustomScroll = true
  ignoreScrollCloseUntil = Date.now() + 900
  emit('addCustomItem', parsed)
  quickItemText.value = ''
  nextTick(() => {
    const el = quickInputRef.value?.$el
    if (el && typeof el.focus === 'function') {
      el.focus({ preventScroll: true })
    }
  })
}

function scrollHighlightedIntoView(key: string) {
  const scroller = listScrollRef.value
  const rowEl = document.querySelector(`[data-ingredient-key="${key}"]`) as HTMLElement | null
  if (scroller && rowEl) {
    const scrollerRect = scroller.getBoundingClientRect()
    const rowRect = rowEl.getBoundingClientRect()
    const vv = window.visualViewport
    const keyboardTop = vv ? vv.offsetTop + vv.height : window.innerHeight
    const visibleBottom = Math.min(scrollerRect.bottom, keyboardTop)
    const formRect = quickFormRef.value?.getBoundingClientRect()
    const formTop = formRect ? Math.min(formRect.top, visibleBottom - 56) : visibleBottom
    // Mindestens 80 px über der sichtbaren Unterkante (inkl. Tastatur) und 16 px über dem Inputfeld
    const targetBottom = Math.min(visibleBottom - 80, formTop - 16)
    const targetTop = Math.max(0, scroller.scrollTop + (rowRect.bottom - targetBottom))
    scroller.scrollTo({ top: targetTop, behavior: 'smooth' })
  }
  else if (rowEl && typeof rowEl.scrollIntoView === 'function') {
    rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

watch(
  () => props.list?.customItems,
  async (items) => {
    if (!awaitingCustomScroll || !items || items.length === 0) return
    const newest = [...items].reverse().find(i => !previousCustomIds.has(i.id))
    if (!newest) return
    awaitingCustomScroll = false
    const key = `custom:${newest.id}`
    highlightedKey.value = key
    if (highlightTimer) clearTimeout(highlightTimer)
    highlightTimer = setTimeout(() => {
      if (highlightedKey.value === key) highlightedKey.value = null
      highlightTimer = null
    }, 2200)
    await nextTick()
    updateKeyboardInset()
    requestAnimationFrame(() => scrollHighlightedIntoView(key))
    // Mobile-Tastatur kann visualViewport erst leicht verzögert aktualisieren
    setTimeout(() => {
      if (highlightedKey.value === key) {
        updateKeyboardInset()
        scrollHighlightedIntoView(key)
      }
    }, 220)
  },
  { deep: true },
)
const pendingCheckKeys = ref<string[]>([])
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()

const pendingCheckSet = computed(() => new Set(pendingCheckKeys.value))

function isVisuallyChecked(key: string): boolean {
  return checkedSet.value.has(key) || pendingCheckSet.value.has(key)
}

function handleToggleIngredient(key: string, explicit?: boolean) {
  const isCurrentlyStored = checkedSet.value.has(key)
  const isPending = pendingCheckSet.value.has(key)

  // If user cancels during the 320ms feedback pause
  if (isPending && (explicit === false || explicit === undefined)) {
    const timer = pendingTimers.get(key)
    if (timer) clearTimeout(timer)
    pendingTimers.delete(key)
    pendingCheckKeys.value = pendingCheckKeys.value.filter(k => k !== key)
    return
  }

  // Unchecking an already-done item happens immediately
  if (isCurrentlyStored) {
    if (explicit === true) return
    emit('toggleIngredient', key, false)
    return
  }

  // Checking an open item: show immediate primary checkbox + strikethrough,
  // then move it down to "Erledigt" after ~320ms
  if (explicit === false) return
  if (isPending) return
  pendingCheckKeys.value = [...pendingCheckKeys.value, key]
  const timer = setTimeout(() => {
    pendingTimers.delete(key)
    pendingCheckKeys.value = pendingCheckKeys.value.filter(k => k !== key)
    emit('toggleIngredient', key, true)
  }, 320)
  pendingTimers.set(key, timer)
}

const recipeScrollRef = ref<HTMLElement | null>(null)
const canScrollRecipesLeft = ref(false)
const canScrollRecipesRight = ref(false)
let recipeResizeObserver: ResizeObserver | null = null

function updateRecipeScrollState() {
  const el = recipeScrollRef.value
  if (!el) {
    canScrollRecipesLeft.value = false
    canScrollRecipesRight.value = false
    return
  }
  canScrollRecipesLeft.value = el.scrollLeft > 1
  canScrollRecipesRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

function scrollRecipes(direction: 'left' | 'right') {
  const el = recipeScrollRef.value
  if (!el) return
  el.scrollBy({
    left: direction === 'left' ? -220 : 220,
    behavior: 'smooth',
  })
}

watch(
  recipeScrollRef,
  (el) => {
    recipeResizeObserver?.disconnect()
    recipeResizeObserver = null
    if (!el || typeof ResizeObserver === 'undefined') {
      updateRecipeScrollState()
      return
    }
    updateRecipeScrollState()
    recipeResizeObserver = new ResizeObserver(updateRecipeScrollState)
    recipeResizeObserver.observe(el)
  },
)

watch(
  [open, () => props.list?.id, () => props.entries.length] as const,
  async ([isOpen, listId], [, previousListId]) => {
    closeQuickAdd()
    if (!isOpen || listId !== previousListId) checkedExpandedChoice.value = null
    if (isOpen) {
      attachToastObserver()
    }
    else {
      detachToastObserver()
    }
    await nextTick()
    updateRecipeScrollState()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  clearBlurCloseTimer()
  detachViewportListeners()
  detachToastObserver()
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  recipeResizeObserver?.disconnect()
  recipeResizeObserver = null
  if (highlightTimer) {
    clearTimeout(highlightTimer)
    highlightTimer = null
  }
  for (const timer of pendingTimers.values()) {
    clearTimeout(timer)
  }
  pendingTimers.clear()
})

function getEffectivePortions(entry: ResolvedEntryWithDay): number {
  return resolveRecipePortions(
    props.list?.recipePortionOverrides[entry.key],
    props.defaultPortions,
    entry.recipe.portions,
  )
}

function hasCustomPortions(entryKey: string): boolean {
  const override = props.list?.recipePortionOverrides[entryKey]
  return override !== undefined && override !== props.defaultPortions
}

const shoppingGroups = computed(() => {
  if (!props.list) return []
  const hiddenSet = new Set(props.list.hiddenIngredientKeys ?? [])
  return aggregateShoppingList(
    props.entries.map(e => ({
      recipe: e.recipe,
      portions: getEffectivePortions(e),
    })),
    props.list.customItems,
  )
    .map(group => ({
      ...group,
      items: group.items.filter(item => !hiddenSet.has(item.key)),
    }))
    .filter(group => group.items.length > 0)
})

const totalIngredientCount = computed(() =>
  shoppingGroups.value.reduce((sum, group) => sum + group.items.length, 0),
)

const checkedSet = computed(() => new Set(props.list?.checkedIngredientKeys ?? []))

const checkedCount = computed(() => {
  let count = 0
  for (const group of shoppingGroups.value) {
    for (const item of group.items) {
      if (checkedSet.value.has(item.key)) count += 1
    }
  }
  return count
})

const uncheckedGroups = computed(() =>
  shoppingGroups.value
    .map(group => ({
      ...group,
      items: group.items.filter(item => !checkedSet.value.has(item.key)),
    }))
    .filter(group => group.items.length > 0),
)

const checkedItems = computed(() => {
  const list = []
  for (const group of shoppingGroups.value) {
    for (const item of group.items) {
      if (checkedSet.value.has(item.key)) {
        list.push(item)
      }
    }
  }
  return list
})

const isComplete = computed(
  () => totalIngredientCount.value > 0 && checkedCount.value === totalIngredientCount.value,
)

const checkedExpanded = computed(() => checkedExpandedChoice.value ?? !isComplete.value)

const exportGroups = computed(() =>
  uncheckedGroups.value.length > 0 ? uncheckedGroups.value : shoppingGroups.value,
)

const menuItems = computed(() => [
  ...(props.readonly ? [] : [{ label: 'Bearbeiten', select: () => emit('edit') }]),
  ...(!props.readonly && checkedCount.value > 0 ? [{ label: 'Häkchen zurücksetzen', select: () => emit('resetChecked') }] : []),
  ...(exportGroups.value.length > 0
    ? [
        { label: 'Als Text kopieren', select: handleCopyAsText },
        { label: 'Per E-Mail senden', select: handleSendByEmail },
        { label: 'Als CSV herunterladen', select: handleDownloadCsv },
      ]
    : []),
  ...(props.readonly ? [] : [{ label: 'Löschen', destructive: true, select: () => { confirmDeleteOpen.value = true } }]),
])

async function handleCopyAsText() {
  const text = formatShoppingListAsText(props.exportTitle, exportGroups.value)
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Einkaufsliste in Zwischenablage kopiert')
  }
  catch {
    toast.error('Kopieren nicht möglich')
  }
}

function handleSendByEmail() {
  const text = formatShoppingListAsText(props.exportTitle, exportGroups.value)
  const subject = encodeURIComponent(`Einkaufsliste ${props.exportTitle}`)
  const body = encodeURIComponent(text)
  const mailtoUrl = `mailto:?subject=${subject}&body=${body}`

  // Manche Mail-Clients kürzen sehr lange mailto-URLs: parallel in Zwischenablage sichern
  if (mailtoUrl.length > 1800 && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {})
    toast.info('Mail geöffnet – vollständige Liste liegt auch in der Zwischenablage')
  }
  window.location.href = mailtoUrl
}

function handleDownloadCsv() {
  const csv = formatShoppingListAsCsv(exportGroups.value)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = buildShoppingListExportFilename(props.exportTitle, 'csv')
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  toast.success('CSV-Datei heruntergeladen')
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="right"
      :show-close-button="false"
      :back-gesture-close="false"
      class="flex h-dvh w-screen flex-col gap-0 overflow-hidden p-0 md:h-[calc(100dvh-1.5rem)] md:max-w-[520px]"
      @interact-outside="handleInteractOutside"
    >
      <template v-if="props.list">
        <header class="shrink-0 border-b border-border px-5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 md:px-6 md:py-3.5">
          <MobileBackHeader
            back-label="Zurück zur Übersicht"
            class="min-h-12 md:min-h-0"
            back-button-class="-ml-4"
            content-class="text-left"
            actions-class="gap-1"
            @back="open = false"
          >
            <SheetTitle class="truncate text-base font-semibold leading-6 text-foreground md:text-lg md:leading-7">
              {{ props.title }}
            </SheetTitle>
            <SheetDescription class="sr-only">
              Einkaufsliste für {{ props.title }} mit {{ totalIngredientCount }} {{ totalIngredientCount === 1 ? 'Zutat' : 'Zutaten' }}.
            </SheetDescription>

            <template #actions>
              <TaskCount
                v-if="totalIngredientCount > 0"
                :done="checkedCount"
                :total="totalIngredientCount"
                noun="Artikeln"
                class="md:mr-2"
              />
              <DropdownMenu v-if="menuItems.length > 0">
                <DropdownMenuTrigger as-child>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    class="max-md:-mr-4"
                    aria-label="Weitere Aktionen"
                  >
                    <MoreHorizontal class="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <MobileMenu v-if="isMobile">
                  <MobileMenuItem
                    v-for="item in menuItems"
                    :key="item.label"
                    :state="'destructive' in item ? 'destructive' : 'default'"
                    @select="item.select()"
                  >
                    {{ item.label }}
                  </MobileMenuItem>
                </MobileMenu>
                <DropdownMenuContent v-else align="end" class="w-56">
                  <DropdownMenuItem
                    v-for="item in menuItems"
                    :key="item.label"
                    :variant="'destructive' in item ? 'destructive' : 'default'"
                    @select="item.select()"
                  >
                    {{ item.label }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                class="hidden md:inline-flex"
                aria-label="Einkaufsliste schließen"
                @click="open = false"
              >
                <ArrowRightToLine class="size-4" />
              </Button>
            </template>
          </MobileBackHeader>
        </header>

        <!-- Eigener Scroll-Bereich für Rezepte (nicht sticky) und Zutaten (Kategorien sticky) -->
        <div
          ref="listScrollRef"
          class="min-h-0 flex-1 overflow-y-auto scroll-pt-14 scroll-pb-20 pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+5rem))]"
          :style="keyboardInset > 0 ? { paddingBottom: `${keyboardInset + 88}px` } : undefined"
          @scroll.passive="handleListScrollForQuickAdd"
        >
          <!-- Zugeordnete Rezepte, scrollen mit dem Inhalt weg -->
          <div
            v-if="entries.length > 0"
            class="relative py-3"
          >
            <div
              ref="recipeScrollRef"
              class="flex flex-nowrap items-center gap-4 overflow-x-auto px-4 scrollbar-hidden md:px-6"
              @scroll.passive="updateRecipeScrollState"
            >
              <div
                v-for="entry in entries"
                :key="entry.key"
                class="flex shrink-0 items-center gap-2"
              >
                <RecipeThumbnail
                  :src="entry.recipe.imageUrl"
                  :alt="entry.recipe.name"
                  size="md"
                />
                <div class="flex min-w-0 flex-col">
                  <span class="whitespace-nowrap text-sm font-medium leading-5 text-foreground">
                    {{ entry.recipe.name }}
                  </span>
                  <span class="whitespace-nowrap text-xs leading-4 text-muted-foreground tabular-nums">
                    {{ entry.dayLabel }} · {{ entry.mealTitle }}<template v-if="hasCustomPortions(entry.key)"> · {{ getEffectivePortions(entry) }} Port.</template>
                  </span>
                </div>
              </div>
            </div>

            <!-- Mobile: nur sanfter Gradient links -->
            <div
              v-if="canScrollRecipesLeft"
              class="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-background via-background/90 to-transparent md:hidden"
              aria-hidden="true"
            />

            <!-- Desktop: Scroll-Pfeil links -->
            <button
              v-if="canScrollRecipesLeft"
              type="button"
              class="absolute inset-y-0 left-0 hidden w-12 cursor-pointer items-center justify-start bg-gradient-to-r from-background via-background/95 to-transparent pl-2.5 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex"
              aria-label="Rezepte nach links scrollen"
              @click="scrollRecipes('left')"
            >
              <ChevronLeft class="size-4" />
            </button>

            <!-- Mobile: nur sanfter Gradient rechts -->
            <div
              v-if="canScrollRecipesRight"
              class="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background via-background/90 to-transparent md:hidden"
              aria-hidden="true"
            />

            <!-- Desktop: Scroll-Pfeil rechts -->
            <button
              v-if="canScrollRecipesRight"
              type="button"
              class="absolute inset-y-0 right-0 hidden w-12 cursor-pointer items-center justify-end bg-gradient-to-l from-background via-background/95 to-transparent pr-2.5 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex"
              aria-label="Rezepte nach rechts scrollen"
              @click="scrollRecipes('right')"
            >
              <ChevronRight class="size-4" />
            </button>
          </div>

          <!-- Leerzustand: keine Rezepte -->
          <div
            v-if="shoppingGroups.length === 0"
            class="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center"
          >
            <ShoppingBasket class="size-7 text-muted-foreground/60" />
            <p class="text-sm font-medium text-foreground">
              Keine Rezepte in dieser Liste
            </p>
            <p class="max-w-xs text-xs text-muted-foreground">
              Bearbeite die Einkaufsliste, um geplante Rezepte hinzuzufügen.
            </p>
          </div>

          <!-- Offene Kategorien + Google-Keep-Bereich "Erledigt" ganz unten -->
          <div
            v-else
            class="flex flex-col"
          >
            <!-- Alles eingekauft, steht über dem Erledigt-Bereich -->
            <div
              v-if="isComplete"
              class="flex flex-col items-center justify-center gap-4 px-6 py-8 text-center"
            >
              <DoneCheck size="lg" />
              <p class="text-base font-semibold leading-6 text-foreground">
                Alles eingekauft!
              </p>
            </div>

            <!-- Offene Zutaten nach Kategorien -->
            <div
              v-if="uncheckedGroups.length > 0"
              class="divide-y divide-border"
            >
              <section
                v-for="catGroup in uncheckedGroups"
                :key="catGroup.category"
                class="flex flex-col"
              >
                <div class="sticky top-0 z-10 bg-background">
                  <div class="flex items-center justify-between gap-2 border-b border-border bg-secondary px-4 py-2 md:px-6">
                    <div class="flex min-w-0 items-center gap-2">
                      <component
                        :is="resolveIngredientCategoryIcon(catGroup.category)"
                        class="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <h3 class="truncate text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        {{ catGroup.category }}
                      </h3>
                    </div>
                    <span class="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                      {{ catGroup.items.length }}
                    </span>
                  </div>
                </div>

                <ul class="divide-y divide-border">
                  <ShoppingListIngredientRow
                    v-for="item in catGroup.items"
                    :key="item.key"
                    :item="item"
                    :checked="isVisuallyChecked(item.key)"
                    :highlighted="highlightedKey === item.key"
                    show-recipe-count
                    :readonly="props.readonly"
                    @toggle="checked => handleToggleIngredient(item.key, checked)"
                    @remove="emit('removeItem', item)"
                  />
                </ul>
              </section>
            </div>

            <!-- Abgehakte Zutaten (wie bei Google Notizen ganz unten) -->
            <section
              v-if="checkedItems.length > 0"
              class="border-t border-border"
            >
              <button
                type="button"
                class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 bg-secondary px-4 py-2.5 text-left transition-colors hover:bg-secondary/80 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:min-h-0 md:px-6"
                :aria-expanded="checkedExpanded"
                @click="checkedExpandedChoice = !checkedExpanded"
              >
                <span class="text-xs font-semibold tracking-wide text-muted-foreground uppercase tabular-nums">
                  Erledigt ({{ checkedItems.length }})
                </span>
                <ChevronDown
                  :class="cn(
                    'size-4 text-muted-foreground transition-transform duration-200',
                    !checkedExpanded && '-rotate-90',
                  )"
                />
              </button>

              <ul
                v-if="checkedExpanded"
                class="divide-y divide-border"
              >
                <ShoppingListIngredientRow
                  v-for="item in checkedItems"
                  :key="item.key"
                  :item="item"
                  :checked="true"
                  :readonly="props.readonly"
                  :highlighted="highlightedKey === item.key"
                  @toggle="checked => handleToggleIngredient(item.key, checked)"
                  @remove="emit('removeItem', item)"
                />
              </ul>
            </section>
          </div>
        </div>

        <!-- Floating Action Button unten rechts (weicht bei aktivem Mobile-Toast sanft nach oben aus) -->
        <template v-if="!isQuickAddOpen && !props.readonly">
          <MobileFab
            label="Artikel hinzufügen"
            class="absolute right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 transition-[background-color,scale,transform] duration-250 ease-[cubic-bezier(0.2,0,0,1)] md:hidden"
            :style="toastLiftPx > 0 ? { transform: `translateY(-${toastLiftPx}px)` } : undefined"
            @click="openQuickAdd"
          >
            <Plus />
          </MobileFab>
          <Button
            type="button"
            size="icon-lg"
            class="absolute right-6 bottom-6 z-20 hidden shadow-lg transition-transform duration-250 ease-[cubic-bezier(0.2,0,0,1)] md:inline-flex"
            :style="toastLiftPx > 0 ? { transform: `translateY(-${toastLiftPx}px)` } : undefined"
            aria-label="Artikel hinzufügen"
            @click="openQuickAdd"
          >
            <Plus class="size-6" />
          </Button>
        </template>

        <!-- Eingabeleiste am unteren Rand (folgt per visualViewport über die Mobile-Tastatur) -->
        <form
          v-else-if="!props.readonly"
          ref="quickFormRef"
          class="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-border bg-background px-4 py-3 md:px-6"
          :class="keyboardInset === 0 && 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'"
          :style="keyboardInset > 0 ? { bottom: `${keyboardInset}px` } : undefined"
          @submit.prevent="submitQuickItem"
        >
          <Input
            id="shopping-quick-item"
            ref="quickInputRef"
            v-model="quickItemText"
            name="quickItem"
            type="text"
            placeholder="z. B. 2 Spüli, Klopapier …"
            aria-label="Artikel hinzufügen"
            class="h-12 flex-1 rounded-xl bg-background md:h-10 md:rounded-md"
            @blur="handleQuickInputBlur"
            @focus="clearBlurCloseTimer"
            @keydown.esc.prevent.stop="closeQuickAdd"
          />
          <Button
            type="submit"
            :variant="quickItemText.trim() ? 'default' : 'outline'"
            size="icon-lg"
            :class="cn(
              'shrink-0',
              !quickItemText.trim() && 'bg-background text-muted-foreground',
            )"
            aria-label="Artikel zur Liste hinzufügen"
            :aria-disabled="!quickItemText.trim()"
            @pointerdown.prevent="clearBlurCloseTimer"
          >
            <SendHorizontal class="size-5" />
          </Button>
        </form>
      </template>
    </SheetContent>
  </Sheet>

  <ConfirmDialog
    v-model:open="confirmDeleteOpen"
    title="Einkaufsliste löschen?"
    :description="`Möchtest du die Einkaufsliste für „${props.title}“ wirklich löschen? Die zugehörigen Rezepte im Planer bleiben erhalten.`"
    confirm-label="Löschen"
    destructive
    @confirm="emit('delete')"
  />
</template>
