
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Component, HTMLAttributes } from 'vue'
import { ChevronLeft, Trash2 } from '@lucide/vue'
import { cn } from '@/lib/utils'

import { Badge } from '@/components/ui/badge'
import MobileBackHeader from '@/components/common/MobileBackHeader.vue'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'

interface PageTab {
  label: string
  value: string
  icon?: Component
  badge?: string | number
  disabled?: boolean
  removable?: boolean
}

const props = withDefaults(defineProps<{
  title: string
  meta?: string
  tabs?: PageTab[]
  /** `manual`, wenn ein Tabwechsel abgelehnt werden kann: Fokus allein wechselt dann nicht. */
  tabActivation?: 'automatic' | 'manual'
  showBorder?: boolean
  showTabNav?: boolean
  stickyTabNav?: boolean
  hideTabActionsOnMobile?: boolean
  showBack?: boolean
  backLabel?: string
  parentLabel?: string
  parentTo?: string
  titleTransitionName?: string
  /** `tonal` = Mobile-Kopf nach Figma (MobileAppBar RootAdd): 22-px-Titel, 16-px-Rand, keine Trennlinie. */
  mobileVariant?: 'default' | 'tonal'
  /** `start` = Titel mobil direkt neben dem Zurück-Pfeil */
  mobileTitleAlign?: 'center' | 'start'
  class?: HTMLAttributes['class']
}>(), {
  meta: undefined,
  tabs: () => [],
  tabActivation: 'automatic',
  showBorder: true,
  showTabNav: true,
  stickyTabNav: false,
  hideTabActionsOnMobile: false,
  showBack: false,
  backLabel: 'Zurück',
  parentLabel: undefined,
  parentTo: undefined,
  titleTransitionName: undefined,
  mobileVariant: 'default',
  mobileTitleAlign: 'center',
})

const emit = defineEmits<{
  'sticky-change': [visible: boolean]
  back: [event: MouseEvent]
  'remove-tab': [value: string]
}>()

const mobileActionsResetClass = 'max-md:[&_[data-variant=outline]]:border-transparent max-md:[&_[data-variant=outline]]:bg-transparent max-md:[&_[data-variant=outline]]:shadow-none max-md:[&_[data-variant=outline]]:hover:bg-accent max-md:[&_[data-variant=outline]]:hover:text-accent-foreground max-md:[&_[data-variant=outline]]:active:bg-foreground/10 max-md:[&_[data-variant=outline]]:active:text-accent-foreground max-md:dark:[&_[data-variant=outline]]:border-transparent max-md:dark:[&_[data-variant=outline]]:bg-transparent max-md:dark:[&_[data-variant=outline]]:hover:bg-accent/50 max-md:dark:[&_[data-variant=outline]]:active:bg-foreground/15'

const activeTab = defineModel<string>()
const slots = useSlots()

const hasTabNavRow = computed(() =>
  props.showTabNav && (props.tabs.length > 0 || Boolean(slots['tab-actions'])),
)

const selectedTab = computed({
  get: () => activeTab.value ?? props.tabs[0]?.value ?? '',
  set: (value: string) => {
    activeTab.value = value
  },
})

const titleRowRef = ref<HTMLElement | null>(null)
const tabHeaderRef = ref<HTMLElement | null>(null)
const tabScrollRef = ref<HTMLElement | null>(null)
const isStickyVisible = ref(false)
const stickyOffsetPx = ref(49)
const tabHeaderHeightPx = ref(44)
/** Oberkante für Inhalte, die unter Titel und (falls sticky) Tab-Nav stehen bleiben */
const contentOffsetPx = computed(() =>
  stickyOffsetPx.value + (props.stickyTabNav ? tabHeaderHeightPx.value : 0),
)
/** Auf Seiten mit fixem Mobile-Layout scrollt der Inhalt selbst, sonst der Container des Layouts */
const route = useRoute()
const fillsFixedLayout = computed(() => props.stickyTabNav && Boolean(route.meta.fixedMobileLayout))
const canScrollTabsLeft = ref(false)
const canScrollTabsRight = ref(false)
let scrollContainer: HTMLElement | null = null
let tabResizeObserver: ResizeObserver | null = null
let titleResizeObserver: ResizeObserver | null = null

function updateStickyOffset() {
  if (!titleRowRef.value) return
  const titleMarginTop = Math.abs(Math.min(0, Number.parseFloat(getComputedStyle(titleRowRef.value).marginTop) || 0))
  const containerPaddingTop = scrollContainer
    ? Number.parseFloat(getComputedStyle(scrollContainer).paddingTop) || 0
    : titleMarginTop
  stickyOffsetPx.value = Math.max(0, Math.round(titleRowRef.value.offsetHeight - containerPaddingTop))
  tabHeaderHeightPx.value = tabHeaderRef.value?.offsetHeight ?? 0
}

function updateScrollState() {
  if (!scrollContainer) return
  isStickyVisible.value = scrollContainer.scrollTop > 4
}

function updateTabScrollFades() {
  const el = tabScrollRef.value
  if (!el) {
    canScrollTabsLeft.value = false
    canScrollTabsRight.value = false
    return
  }
  canScrollTabsLeft.value = el.scrollLeft > 2
  canScrollTabsRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
}

watch(isStickyVisible, (visible) => {
  emit('sticky-change', visible)
})

watch(() => props.tabs, () => {
  nextTick(updateTabScrollFades)
}, { deep: true })

onMounted(() => {
  let el: HTMLElement | null = titleRowRef.value?.parentElement ?? null
  while (el) {
    const overflowY = getComputedStyle(el).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll') {
      scrollContainer = el
      break
    }
    el = el.parentElement
  }
  if (scrollContainer) {
    updateScrollState()
    scrollContainer.addEventListener('scroll', updateScrollState, { passive: true })
  }

  updateStickyOffset()
  if (titleRowRef.value && typeof ResizeObserver !== 'undefined') {
    titleResizeObserver = new ResizeObserver(() => {
      updateStickyOffset()
    })
    titleResizeObserver.observe(titleRowRef.value)
    if (tabHeaderRef.value) titleResizeObserver.observe(tabHeaderRef.value)
  }

  updateTabScrollFades()
  if (tabScrollRef.value && typeof ResizeObserver !== 'undefined') {
    tabResizeObserver = new ResizeObserver(() => {
      updateTabScrollFades()
    })
    tabResizeObserver.observe(tabScrollRef.value)
  }
})

onBeforeUnmount(() => {
  scrollContainer?.removeEventListener('scroll', updateScrollState)
  scrollContainer = null
  tabResizeObserver?.disconnect()
  tabResizeObserver = null
  titleResizeObserver?.disconnect()
  titleResizeObserver = null
})
</script>

<template>
  <Tabs
    :activation-mode="tabActivation"
    v-model="selectedTab"
    :class="cn(
      'flex w-full min-w-0 flex-col gap-0 md:min-h-0 md:flex-1',
      fillsFixedLayout ? 'min-h-0 flex-1' : 'min-h-full',
    )"
    :style="{
      '--page-header-sticky-offset': `${stickyOffsetPx}px`,
      '--page-header-content-offset': `${contentOffsetPx}px`,
    }"
  >

    <!-- Title and primary actions: single sticky row on mobile (zero duplicate slots, zero scroll drift) -->
    <div
      ref="titleRowRef"
      :class="cn(
        'sticky -top-5 z-30 -mx-5 -mt-5 flex shrink-0 items-center justify-between gap-3 border-b bg-background px-5 transition-[border-color] duration-150 ease-out md:static md:mx-0 md:mt-0 md:min-h-8 md:border-b-0 md:bg-transparent md:p-0 md:pb-0 dark:bg-card md:dark:bg-transparent',
        props.stickyTabNav
          ? 'min-h-[calc(env(safe-area-inset-top)+4rem)] pt-[env(safe-area-inset-top)] pb-0'
          : 'min-h-[calc(env(safe-area-inset-top)+4rem)] pt-[env(safe-area-inset-top)] pb-0',
        isStickyVisible
          ? 'border-border'
          : 'border-transparent',
        props.mobileVariant === 'tonal' && 'dark:bg-background',
        props.mobileVariant === 'tonal' && props.stickyTabNav && 'border-transparent',
      )"
    >

      <MobileBackHeader
        v-if="props.showBack"
        :back-label="props.backLabel"
        :content-class="cn('flex items-center md:flex-col md:items-start md:justify-start md:gap-1', props.mobileTitleAlign === 'center' && 'justify-center')"
        :back-button-class="props.mobileTitleAlign === 'start' ? '-ml-4' : undefined"
        :actions-class="mobileActionsResetClass"
        @back="emit('back', $event)"
      >
        <nav
          v-if="props.parentLabel"
          aria-label="Zurück zur Übersicht"
          class="hidden shrink-0 items-center md:flex"
        >
          <NuxtLink
            v-if="props.parentTo"
            :to="props.parentTo"
            class="group/back -ml-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs font-medium leading-4 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronLeft
              class="size-3.5 shrink-0 transition-transform duration-150 group-hover/back:-translate-x-0.5"
              aria-hidden="true"
            />
            <span>{{ props.parentLabel }}</span>
          </NuxtLink>
          <button
            v-else
            type="button"
            class="group/back -ml-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs font-medium leading-4 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="emit('back', $event)"
          >
            <ChevronLeft
              class="size-3.5 shrink-0 transition-transform duration-150 group-hover/back:-translate-x-0.5"
              aria-hidden="true"
            />
            <span>{{ props.parentLabel }}</span>
          </button>
        </nav>

        <div class="flex min-w-0 items-center justify-center gap-x-2 md:justify-start md:gap-x-2.5">
          <slot name="title-prefix" />
          <div class="flex min-w-0 items-center gap-x-2">
            <div class="flex min-w-0 items-baseline gap-x-2.5">
              <slot name="title">
                <h1
                  class="truncate text-base font-semibold leading-6 text-foreground md:text-2xl md:leading-8"
                  :style="props.titleTransitionName ? { viewTransitionName: props.titleTransitionName } : undefined"
                >
                  {{ title }}
                </h1>
              </slot>

              <span
                v-if="meta || $slots.meta"
                class="hidden shrink-0 items-center gap-1.5 text-sm leading-5 text-muted-foreground md:flex"
              >
                <slot name="meta">
                  {{ meta }}
                </slot>
              </span>
            </div>
            <slot name="title-suffix" />
          </div>
        </div>

        <template v-if="$slots.actions" #actions>
          <slot name="actions" />
        </template>
      </MobileBackHeader>

      <template v-else>
        <!-- Title -->
        <div class="flex min-w-0 flex-1 items-center gap-x-2 md:gap-x-2.5">
          <slot name="title-prefix" />
          <div class="flex min-w-0 flex-1 items-center gap-x-2">
            <div class="flex min-w-0 items-baseline gap-x-2.5">
              <slot name="title">
                <h1
                  :class="cn(
                    'truncate text-xl font-semibold leading-7 text-foreground md:text-2xl md:leading-8',
                    props.mobileVariant === 'tonal' && 'text-[22px]',
                  )"
                >
                  {{ title }}
                </h1>
              </slot>

              <span
                v-if="meta || $slots.meta"
                class="hidden items-center gap-1.5 text-sm leading-5 text-muted-foreground md:flex"
              >
                <slot name="meta">
                  {{ meta }}
                </slot>
              </span>
            </div>
            <slot name="title-suffix" />
          </div>
        </div>

        <!-- Primary actions -->
        <div
          v-if="$slots.actions"
          :class="cn(
            'flex shrink-0 items-center gap-2',
            props.mobileVariant === 'tonal' && '-mr-2 gap-0 md:mr-0 md:gap-2',
            mobileActionsResetClass,
          )"
        >
          <slot name="actions" />
        </div>
      </template>

    </div>

    <header
      ref="tabHeaderRef"
      :class="cn(
        'flex shrink-0 flex-col bg-background md:gap-4 md:pt-4',
        props.stickyTabNav
          ? 'sticky top-[var(--page-header-sticky-offset,4rem)] z-20 gap-0 pt-0 md:static md:top-auto'
          : 'gap-0 pt-0',
        props.showBorder
          ? cn(
              '-mx-5 w-[calc(100%+2.5rem)] border-b border-border px-5 md:mx-0 md:w-full md:px-0',
              hasTabNavRow ? 'md:pb-3' : 'md:pb-0',
              props.stickyTabNav ? 'pb-0' : 'pb-0',
            )
          : 'w-full',
        props.mobileVariant === 'tonal' && 'border-b-0 md:border-b',
        props.class
      )"
    >

      <!-- Tabs and secondary actions -->
      <div
        v-if="hasTabNavRow"
        class="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4"
      >

        <!-- Dynamic tab navigation -->
        <div
          v-if="tabs.length"
          :class="cn(
            'relative -mx-5 min-w-0 md:mx-0',
            !$slots['tab-actions'] && 'md:flex-1'
          )"
        >
          <div
            ref="tabScrollRef"
            :class="cn(
              'min-w-0 overflow-x-auto overflow-y-hidden px-5 scrollbar-hidden md:px-0 md:py-0',
              props.stickyTabNav ? 'py-2' : 'py-2',
              props.mobileVariant === 'tonal' && 'px-4 pt-0',
            )"
            @scroll="updateTabScrollFades"
          >
            <div class="relative z-10 flex w-max items-center gap-1">
              <TabsList
                variant="nav"
                :class="cn('gap-1 md:gap-0', props.mobileVariant === 'tonal' && 'gap-2')"
              >
                <template
                  v-for="tab in tabs"
                  :key="tab.value"
                >
                  <ContextMenu v-if="tab.removable">
                    <ContextMenuTrigger as-child>
                      <TabsTrigger
                        :value="tab.value"
                        :disabled="tab.disabled"
                        variant="nav"
                      >
                        <!-- Tab icon -->
                        <component
                          :is="tab.icon"
                          v-if="tab.icon"
                          class="size-4 shrink-0"
                        />

                        {{ tab.label }}

                        <!-- Optional badge -->
                        <Badge
                          v-if="tab.badge !== undefined"
                          size="sm"
                        >
                          {{ tab.badge }}
                        </Badge>
                      </TabsTrigger>
                    </ContextMenuTrigger>
                    <ContextMenuContent class="w-44">
                      <ContextMenuItem
                        variant="destructive"
                        @select="emit('remove-tab', tab.value)"
                      >
                        <Trash2 class="size-4" />
                        Tab entfernen
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>

                  <TabsTrigger
                    v-else
                    :value="tab.value"
                    :disabled="tab.disabled"
                    variant="nav"
                  >
                    <!-- Tab icon -->
                    <component
                      :is="tab.icon"
                      v-if="tab.icon"
                      class="size-4 shrink-0"
                    />

                    {{ tab.label }}

                    <!-- Optional badge -->
                    <Badge
                      v-if="tab.badge !== undefined"
                      size="sm"
                    >
                      {{ tab.badge }}
                    </Badge>
                  </TabsTrigger>
                </template>
              </TabsList>

              <slot name="tabs-append" />
            </div>
          </div>

          <!-- Edge fade masks for horizontal scroll affordance -->
          <div
            v-show="canScrollTabsLeft"
            class="pointer-events-none absolute inset-y-0 left-0 z-20 w-8 bg-gradient-to-r from-background to-transparent"
            aria-hidden="true"
          />
          <div
            v-show="canScrollTabsRight"
            class="pointer-events-none absolute inset-y-0 right-0 z-20 w-10 bg-gradient-to-l from-background to-transparent"
            aria-hidden="true"
          />
        </div>

        <!-- Secondary actions -->
        <div
          v-if="$slots['tab-actions']"
          :class="cn(
            'w-full min-w-0 items-center gap-2.5 md:gap-2',
            // Ohne Tabs gehört die ganze Zeile den Aktionen
            tabs.length > 0 && 'md:ml-auto md:w-auto md:shrink-0',
            props.hideTabActionsOnMobile ? 'hidden md:flex' : 'flex',
          )"
        >
          <slot name="tab-actions" />
        </div>

      </div>

      <!-- Weicher Übergang, wenn Inhalt unter der stehenden Tab-Nav durchscrollt -->
      <div
        v-if="props.mobileVariant === 'tonal' && props.stickyTabNav"
        :class="cn(
          'pointer-events-none absolute inset-x-0 top-full h-4 bg-gradient-to-b from-background to-transparent transition-opacity duration-150 md:hidden',
          isStickyVisible ? 'opacity-100' : 'opacity-0',
        )"
        aria-hidden="true"
      />

    </header>

    <!-- Page content -->
    <slot />

  </Tabs>
</template>
