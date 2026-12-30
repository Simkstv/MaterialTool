<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import {
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Mail,
  MoreVertical,
  Package,
  Plus,
  RotateCcw,
  SendHorizontal,
  X,
} from '@lucide/vue'
import MobileBackHeader from '@/components/common/MobileBackHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  buildMaterialListExportFilename,
  formatMaterialListAsCsv,
  formatMaterialListAsText,
  formatMaterialQuantity,
  MATERIAL_PLANNER_GROUP_META,
  parseQuickMaterialItem,
  type MaterialPlannerGroupKey,
  type PacklistRowItem,
} from '@/lib/actionMaterialList'
import { cn } from '@/lib/utils'

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  title: string
  dateRange?: string
  ownItems: PacklistRowItem[]
  plannerGroups: Array<{ key: MaterialPlannerGroupKey; items: PacklistRowItem[] }>
  checkedKeys: string[]
}>(), {
  dateRange: '',
})

const emit = defineEmits<{
  toggleItem: [key: string, checked: boolean]
  resetChecked: []
  addQuickItem: [payload: { name: string; quantity: number }]
}>()

const checkedExpanded = ref(true)
const groupExpanded = reactive<Record<MaterialPlannerGroupKey, boolean>>({
  Programm: true,
  Essen: true,
  Neutral: true,
})

const isQuickAddOpen = ref(false)
const quickItemText = ref('')
const quickFormRef = ref<HTMLElement | null>(null)
const quickInputRef = ref<{ $el?: HTMLInputElement } | null>(null)
const listScrollRef = ref<HTMLElement | null>(null)
const keyboardInset = ref(0)
let blurCloseTimer: ReturnType<typeof setTimeout> | null = null

// 320ms visual feedback pause before moving a checked item to "Eingepackt"
const pendingCheckKeys = ref<string[]>([])
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()

const checkedSet = computed(() => new Set(props.checkedKeys))
const pendingCheckSet = computed(() => new Set(pendingCheckKeys.value))

function isVisuallyChecked(key: string): boolean {
  return checkedSet.value.has(key) || pendingCheckSet.value.has(key)
}

function handleToggle(key: string, nextVal?: boolean) {
  const isStored = checkedSet.value.has(key)
  const isPending = pendingCheckSet.value.has(key)

  if (isPending && (nextVal === false || nextVal === undefined)) {
    const timer = pendingTimers.get(key)
    if (timer) clearTimeout(timer)
    pendingTimers.delete(key)
    pendingCheckKeys.value = pendingCheckKeys.value.filter(k => k !== key)
    return
  }

  if (isStored) {
    if (nextVal === true) return
    emit('toggleItem', key, false)
    return
  }

  if (nextVal === false || isPending) return
  pendingCheckKeys.value = [...pendingCheckKeys.value, key]
  const timer = setTimeout(() => {
    pendingTimers.delete(key)
    pendingCheckKeys.value = pendingCheckKeys.value.filter(k => k !== key)
    emit('toggleItem', key, true)
  }, 320)
  pendingTimers.set(key, timer)
}

const allItems = computed<PacklistRowItem[]>(() => [
  ...props.ownItems,
  ...props.plannerGroups.flatMap(g => g.items),
])

const totalCount = computed(() => allItems.value.length)

const checkedCount = computed(() =>
  allItems.value.reduce((sum, item) => sum + (checkedSet.value.has(item.key) ? 1 : 0), 0),
)

const progressPercent = computed(() => {
  if (totalCount.value === 0) return 0
  return Math.round((checkedCount.value / totalCount.value) * 100)
})

const isComplete = computed(() => totalCount.value > 0 && checkedCount.value === totalCount.value)

const openOwnItems = computed(() =>
  props.ownItems.filter(item => !checkedSet.value.has(item.key)),
)

const openPlannerGroups = computed(() =>
  props.plannerGroups
    .map(group => ({
      key: group.key,
      meta: MATERIAL_PLANNER_GROUP_META[group.key],
      items: group.items.filter(item => !checkedSet.value.has(item.key)),
    }))
    .filter(group => group.items.length > 0),
)

const checkedItems = computed(() =>
  allItems.value.filter(item => checkedSet.value.has(item.key)),
)

const exportOwnItems = computed(() => (openOwnItems.value.length > 0 || openPlannerGroups.value.length > 0 ? openOwnItems.value : props.ownItems))
const exportPlannerGroups = computed(() => {
  if (openOwnItems.value.length > 0 || openPlannerGroups.value.length > 0) {
    return openPlannerGroups.value.map(g => ({ label: g.meta.label, items: g.items }))
  }
  return props.plannerGroups.map(g => ({ label: MATERIAL_PLANNER_GROUP_META[g.key].label, items: g.items }))
})

async function handleCopyAsText() {
  const text = formatMaterialListAsText(props.title, exportOwnItems.value, exportPlannerGroups.value)
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Packliste in Zwischenablage kopiert')
  }
  catch {
    toast.error('Kopieren nicht möglich')
  }
}

function handleSendByEmail() {
  const text = formatMaterialListAsText(props.title, exportOwnItems.value, exportPlannerGroups.value)
  const subject = encodeURIComponent(`Packliste ${props.title}`)
  const body = encodeURIComponent(text)
  const mailtoUrl = `mailto:?subject=${subject}&body=${body}`
  if (mailtoUrl.length > 1800 && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {})
    toast.info('Mail geöffnet – vollständige Liste liegt auch in der Zwischenablage')
  }
  window.location.href = mailtoUrl
}

function handleDownloadCsv() {
  const csv = formatMaterialListAsCsv(exportOwnItems.value, exportPlannerGroups.value)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = buildMaterialListExportFilename(props.title, 'csv')
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  toast.success('CSV-Datei heruntergeladen')
}

function clearBlurCloseTimer() {
  if (blurCloseTimer) {
    clearTimeout(blurCloseTimer)
    blurCloseTimer = null
  }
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
  keyboardInset.value = rawInset > 100 ? rawInset : 0
}

function handleDocumentPointerDown(event: PointerEvent) {
  if (!isQuickAddOpen.value) return
  const target = event.target as Node | null
  if (!target) return
  if (quickFormRef.value?.contains(target)) return
  if (target instanceof Element && target.closest('[data-sonner-toaster]')) return
  closeQuickAdd()
}

function handleQuickInputBlur() {
  if (!isQuickAddOpen.value) return
  clearBlurCloseTimer()
  blurCloseTimer = setTimeout(() => {
    blurCloseTimer = null
    if (!isQuickAddOpen.value) return
    if (document.activeElement && quickFormRef.value?.contains(document.activeElement)) return
    closeQuickAdd()
  }, 150)
}

async function openQuickAdd() {
  clearBlurCloseTimer()
  isQuickAddOpen.value = true
  if (typeof window !== 'undefined') {
    updateKeyboardInset()
    window.visualViewport?.addEventListener('resize', updateKeyboardInset)
    window.visualViewport?.addEventListener('scroll', updateKeyboardInset)
    window.addEventListener('resize', updateKeyboardInset)
  }
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  await nextTick()
  const el = quickInputRef.value?.$el
  if (el && typeof el.focus === 'function') {
    el.focus({ preventScroll: true })
  }
}

function closeQuickAdd() {
  clearBlurCloseTimer()
  if (typeof window !== 'undefined') {
    window.visualViewport?.removeEventListener('resize', updateKeyboardInset)
    window.visualViewport?.removeEventListener('scroll', updateKeyboardInset)
    window.removeEventListener('resize', updateKeyboardInset)
  }
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  }
  keyboardInset.value = 0
  isQuickAddOpen.value = false
  quickItemText.value = ''
}

function submitQuickItem() {
  clearBlurCloseTimer()
  const parsed = parseQuickMaterialItem(quickItemText.value)
  if (!parsed) return
  emit('addQuickItem', parsed)
  quickItemText.value = ''
  nextTick(() => {
    const el = quickInputRef.value?.$el
    if (el && typeof el.focus === 'function') {
      el.focus({ preventScroll: true })
    }
  })
}

watch(open, (isOpen) => {
  if (!isOpen) closeQuickAdd()
})

onBeforeUnmount(() => {
  closeQuickAdd()
  for (const timer of pendingTimers.values()) {
    clearTimeout(timer)
  }
  pendingTimers.clear()
})
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="right"
      :show-close-button="false"
      :back-gesture-close="false"
      class="flex h-dvh w-screen flex-col gap-0 overflow-hidden p-0 md:h-[calc(100dvh-1.5rem)] md:max-w-[520px]"
    >
      <!-- Neutraler Header (bg-background + border-b) -->
      <header class="flex shrink-0 flex-col gap-3 border-b border-border bg-background px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 md:px-5 md:pt-4">
        <MobileBackHeader
          back-label="Zurück zur Materialliste"
          actions-class="gap-1"
          @back="open = false"
        >
          <div class="min-w-0">
            <SheetTitle class="truncate text-base font-semibold leading-6 tracking-tight text-foreground md:text-lg">
              Packliste · {{ props.title || 'Aktion' }}
            </SheetTitle>
            <p
              v-if="props.dateRange"
              class="truncate text-xs text-muted-foreground"
            >
              {{ props.dateRange }}
            </p>
          </div>
          <SheetDescription class="sr-only">
            Packliste mit {{ totalCount }} Einträgen, davon {{ checkedCount }} eingepackt.
          </SheetDescription>

          <template #actions>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Weitere Aktionen"
                >
                  <MoreVertical class="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  v-if="checkedCount > 0"
                  @select="emit('resetChecked')"
                >
                  <RotateCcw class="size-4" />
                  <span>Häkchen zurücksetzen</span>
                </DropdownMenuItem>
                <template v-if="totalCount > 0">
                  <DropdownMenuSeparator v-if="checkedCount > 0" />
                  <DropdownMenuItem @select="handleCopyAsText">
                    <Copy class="size-4" />
                    <span>Als Text kopieren</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem @select="handleSendByEmail">
                    <Mail class="size-4" />
                    <span>Per E-Mail senden</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem @select="handleDownloadCsv">
                    <Download class="size-4" />
                    <span>Als CSV herunterladen</span>
                  </DropdownMenuItem>
                </template>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="hidden md:inline-flex"
              aria-label="Packliste schließen"
              @click="open = false"
            >
              <X class="size-4" />
            </Button>
          </template>
        </MobileBackHeader>

        <!-- Fortschrittsbalken + Zähler -->
        <div class="flex items-center gap-3">
          <Progress
            :model-value="progressPercent"
            class="flex-1"
          />
          <Badge
            :variant="isComplete ? 'success' : 'secondary'"
            class="shrink-0 tabular-nums"
          >
            {{ checkedCount }} / {{ totalCount }}
          </Badge>
        </div>
      </header>

      <!-- Durchgängige Listen-Ansicht mit Separatoren -->
      <div
        ref="listScrollRef"
        class="min-h-0 flex-1 overflow-y-auto pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+5rem))]"
        :style="keyboardInset > 0 ? { paddingBottom: `${keyboardInset + 88}px` } : undefined"
      >
        <!-- Leerzustand -->
        <div
          v-if="totalCount === 0"
          class="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center"
        >
          <Package class="size-7 text-muted-foreground/60" />
          <p class="text-sm font-medium text-foreground">
            Noch kein Material auf der Liste
          </p>
          <p class="max-w-xs text-xs text-muted-foreground">
            Füge über das Plus-Symbol unten rechts eigenes Material hinzu oder ergänze Material in der Materialliste.
          </p>
        </div>

        <div
          v-else
          class="flex flex-col"
        >
          <!-- Alles eingepackt Banner -->
          <div
            v-if="isComplete"
            class="flex flex-col items-center justify-center gap-2 border-b border-border px-6 py-10 text-center"
          >
            <div class="flex size-11 items-center justify-center rounded-full bg-brand-mint text-brand-mint-foreground">
              <CheckCircle2 class="size-6" />
            </div>
            <p class="text-base font-semibold text-foreground">
              Alles eingepackt!
            </p>
            <p class="max-w-xs text-xs text-muted-foreground">
              Alle {{ totalCount }} Einträge sind bereit.
            </p>
          </div>

          <!-- Eigene Materialliste oben (Prio 1) -->
          <ul
            v-if="openOwnItems.length > 0"
            class="divide-y divide-border/70 border-b border-border/70"
          >
            <li
              v-for="item in openOwnItems"
              :key="item.key"
            >
              <button
                type="button"
                class="flex min-h-[56px] w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 md:px-5"
                @click="handleToggle(item.key)"
              >
                <Checkbox
                  :model-value="isVisuallyChecked(item.key)"
                  class="pointer-events-none shrink-0"
                  aria-hidden="true"
                />
                <div class="min-w-0 flex-1">
                  <p
                    :class="cn(
                      'truncate text-sm font-medium',
                      isVisuallyChecked(item.key) ? 'text-muted-foreground line-through' : 'text-foreground',
                    )"
                  >
                    {{ item.name }}
                  </p>
                  <p
                    v-if="item.subtitle"
                    class="truncate text-xs text-muted-foreground"
                  >
                    {{ item.subtitle }}
                  </p>
                </div>
                <span class="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                  {{ formatMaterialQuantity(item.quantity) }}
                </span>
              </button>
            </li>
          </ul>

          <!-- Durchgängige, einklappbare Leisten für Programm, Essen, Sonstiges -->
          <section
            v-for="group in openPlannerGroups"
            :key="group.key"
            class="flex flex-col"
          >
            <button
              type="button"
              :aria-expanded="groupExpanded[group.key]"
              :class="cn(
                'sticky top-0 z-10 flex w-full cursor-pointer items-center justify-between gap-2 border-b px-4 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:px-5',
                group.meta.stripBgClass,
                group.meta.stripTextClass,
                group.meta.stripBorderClass,
              )"
              @click="groupExpanded[group.key] = !groupExpanded[group.key]"
            >
              <span class="flex min-w-0 items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                <ChevronDown
                  :class="cn(
                    'size-3.5 shrink-0 transition-transform duration-150',
                    !groupExpanded[group.key] && '-rotate-90',
                  )"
                />
                {{ group.meta.label }}
              </span>
              <span class="shrink-0 text-xs font-medium tabular-nums">
                {{ group.items.length }}
              </span>
            </button>

            <ul
              v-if="groupExpanded[group.key]"
              class="divide-y divide-border/70 border-b border-border/70"
            >
              <li
                v-for="item in group.items"
                :key="item.key"
              >
                <button
                  type="button"
                  class="flex min-h-[56px] w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 md:px-5"
                  @click="handleToggle(item.key)"
                >
                  <Checkbox
                    :model-value="isVisuallyChecked(item.key)"
                    class="pointer-events-none shrink-0"
                    aria-hidden="true"
                  />
                  <div class="min-w-0 flex-1">
                    <p
                      :class="cn(
                        'truncate text-sm font-medium',
                        isVisuallyChecked(item.key) ? 'text-muted-foreground line-through' : 'text-foreground',
                      )"
                    >
                      {{ item.name }}
                    </p>
                    <p
                      v-if="item.subtitle"
                      class="truncate text-xs text-muted-foreground"
                    >
                      {{ item.subtitle }}
                    </p>
                  </div>
                  <span class="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                    {{ formatMaterialQuantity(item.quantity) }}
                  </span>
                </button>
              </li>
            </ul>
          </section>

          <!-- Abgehakte Einträge (Google-Keep-Stil ganz unten) -->
          <section
            v-if="checkedItems.length > 0"
            class="flex flex-col"
          >
            <button
              type="button"
              class="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-border bg-muted/55 px-4 py-2.5 text-left text-muted-foreground transition-colors hover:bg-muted outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:px-5"
              :aria-expanded="checkedExpanded"
              @click="checkedExpanded = !checkedExpanded"
            >
              <span class="flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase tabular-nums">
                <ChevronDown
                  :class="cn(
                    'size-3.5 shrink-0 transition-transform duration-150',
                    !checkedExpanded && '-rotate-90',
                  )"
                />
                Eingepackt
              </span>
              <span class="text-xs font-medium tabular-nums">
                {{ checkedItems.length }}
              </span>
            </button>

            <ul
              v-if="checkedExpanded"
              class="divide-y divide-border/70 border-b border-border/70"
            >
              <li
                v-for="item in checkedItems"
                :key="item.key"
              >
                <button
                  type="button"
                  class="flex min-h-[52px] w-full cursor-pointer items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-muted/30 md:px-5"
                  @click="handleToggle(item.key)"
                >
                  <Checkbox
                    :model-value="true"
                    class="pointer-events-none shrink-0"
                    aria-hidden="true"
                  />
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium text-muted-foreground line-through">
                      {{ item.name }}
                    </p>
                    <p
                      v-if="item.subtitle"
                      class="truncate text-xs text-muted-foreground/80"
                    >
                      {{ item.subtitle }}
                    </p>
                  </div>
                  <span class="shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">
                    {{ formatMaterialQuantity(item.quantity) }}
                  </span>
                </button>
              </li>
            </ul>
          </section>
        </div>
      </div>

      <!-- Floating Action Button unten rechts (exakt wie ShoppingListDetail.vue) -->
      <Button
        v-if="!isQuickAddOpen"
        type="button"
        size="icon-lg"
        class="absolute right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 size-14 shadow-lg md:right-5 md:bottom-5"
        aria-label="Material hinzufügen"
        @click="openQuickAdd"
      >
        <Plus class="size-6" />
      </Button>

      <!-- Floating Quick-Add-Eingabeleiste ohne Balken-Hintergrund -->
      <form
        v-else
        ref="quickFormRef"
        class="absolute inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex items-center gap-2 md:inset-x-5 md:bottom-5"
        :style="keyboardInset > 0 ? { bottom: `${keyboardInset + 12}px` } : undefined"
        @submit.prevent="submitQuickItem"
      >
        <Input
          ref="quickInputRef"
          v-model="quickItemText"
          name="quickMaterial"
          type="text"
          placeholder="z. B. 2× Panzertape …"
          aria-label="Material hinzufügen"
          class="h-12 flex-1 bg-background shadow-lg md:h-10"
          @blur="handleQuickInputBlur"
          @focus="clearBlurCloseTimer"
          @keydown.esc.prevent="closeQuickAdd"
        />
        <Button
          type="submit"
          :variant="quickItemText.trim() ? 'default' : 'outline'"
          size="icon-lg"
          :class="cn(
            'shrink-0 shadow-lg',
            !quickItemText.trim() && 'bg-background text-muted-foreground',
          )"
          aria-label="Material zur Liste hinzufügen"
          :aria-disabled="!quickItemText.trim()"
          @pointerdown.prevent="clearBlurCloseTimer"
        >
          <SendHorizontal class="size-5" />
        </Button>
      </form>
    </SheetContent>
  </Sheet>
</template>
