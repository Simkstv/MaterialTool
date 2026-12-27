<script setup lang="ts">
import type { TabsListProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"
import { TabsList } from "reka-ui"
import { nextTick, onBeforeUnmount, onMounted, provide, ref } from "vue"
import { TABS_INDICATOR_READY_KEY } from "./context"

type TabTone = "default" | "indigo" | "mint" | "amber"

const props = withDefaults(
  defineProps<TabsListProps & {
    class?: HTMLAttributes["class"]
    variant?: "default" | "nav"
  }>(),
  {
    variant: "default",
  },
)

const delegatedProps = reactiveOmit(props, "class", "variant")

const listRef = ref<InstanceType<typeof TabsList> | null>(null)
const isIndicatorReady = ref(false)
const isTransitionEnabled = ref(false)
const indicatorTone = ref<TabTone>("default")
const indicatorStyle = ref<Record<string, string>>({
  width: "0px",
  height: "0px",
  transform: "translate3d(0px, 0px, 0px)",
  opacity: "0",
})

provide(TABS_INDICATOR_READY_KEY, isIndicatorReady)

const navToneIndicatorClasses: Record<TabTone, string> = {
  default: "bg-secondary",
  indigo: "bg-brand-indigo",
  mint: "bg-brand-mint",
  amber: "bg-brand-amber",
}

let mutationObserver: MutationObserver | null = null
let resizeObserver: ResizeObserver | null = null
let observedActiveTrigger: HTMLElement | null = null
let rafId: number | null = null

function getListElement(): HTMLElement | null {
  const instance = listRef.value
  if (!instance)
    return null
  return (instance.$el as HTMLElement | undefined) ?? null
}

function measureIndicator() {
  const listEl = getListElement()
  if (!listEl)
    return

  const activeTrigger = listEl.querySelector<HTMLElement>("[data-slot=\"tabs-trigger\"][data-state=\"active\"]")
  if (!activeTrigger) {
    indicatorStyle.value = {
      ...indicatorStyle.value,
      opacity: "0",
    }
    return
  }

  // Keep ResizeObserver synced to the active trigger (e.g. when a badge appears inside it)
  if (resizeObserver && observedActiveTrigger !== activeTrigger) {
    if (observedActiveTrigger)
      resizeObserver.unobserve(observedActiveTrigger)
    resizeObserver.observe(activeTrigger)
    observedActiveTrigger = activeTrigger
  }

  const width = activeTrigger.offsetWidth
  const height = activeTrigger.offsetHeight
  if (width === 0 || height === 0) {
    return
  }

  const toneAttr = activeTrigger.dataset.tone as TabTone | undefined
  if (toneAttr && toneAttr in navToneIndicatorClasses) {
    indicatorTone.value = toneAttr
  }
  else {
    indicatorTone.value = "default"
  }

  indicatorStyle.value = {
    width: `${width}px`,
    height: `${height}px`,
    transform: `translate3d(${activeTrigger.offsetLeft}px, ${activeTrigger.offsetTop}px, 0px)`,
    opacity: "1",
  }

  if (!isIndicatorReady.value) {
    isIndicatorReady.value = true
    if (rafId !== null)
      cancelAnimationFrame(rafId)
    rafId = requestAnimationFrame(() => {
      rafId = requestAnimationFrame(() => {
        isTransitionEnabled.value = true
        rafId = null
      })
    })
  }
}

onMounted(() => {
  const listEl = getListElement()
  if (!listEl)
    return

  nextTick(measureIndicator)

  mutationObserver = new MutationObserver(() => {
    measureIndicator()
  })
  mutationObserver.observe(listEl, {
    attributes: true,
    attributeFilter: ["data-state", "data-tone"],
    childList: true,
    subtree: true,
  })

  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      measureIndicator()
    })
    resizeObserver.observe(listEl)
  }

  if (typeof document !== "undefined" && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      measureIndicator()
    })
  }
})

onBeforeUnmount(() => {
  mutationObserver?.disconnect()
  mutationObserver = null
  resizeObserver?.disconnect()
  resizeObserver = null
  observedActiveTrigger = null
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
})
</script>

<template>
  <TabsList
    ref="listRef"
    data-slot="tabs-list"
    v-bind="delegatedProps"
    :class="cn(
      props.variant === 'nav'
        ? 'relative inline-flex h-auto w-max items-center justify-start gap-0 rounded-none bg-transparent p-0'
        : 'bg-muted text-muted-foreground relative inline-flex h-12 w-fit items-center justify-center rounded-xl p-0.75 md:h-9 md:rounded-lg',
      props.class,
    )"
  >
    <span
      v-if="isIndicatorReady"
      data-slot="tabs-indicator"
      aria-hidden="true"
      :class="cn(
        'pointer-events-none absolute top-0 left-0 z-0',
        props.variant === 'nav'
          ? cn('rounded-lg md:rounded-md', navToneIndicatorClasses[indicatorTone])
          : 'rounded-md border border-transparent bg-background shadow-sm dark:border-input dark:bg-input/30',
        isTransitionEnabled
          ? 'transition-[transform,width,height,background-color,border-color,box-shadow,opacity] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]'
          : 'transition-none',
      )"
      :style="indicatorStyle"
    />
    <slot />
  </TabsList>
</template>
