<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { PopoverAnchorProps } from 'reka-ui'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'

const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  title: string
  description?: string
  align?: 'start' | 'center' | 'end'
  side?: 'top' | 'right' | 'bottom' | 'left'
  sideOffset?: number
  anchor?: PopoverAnchorProps['reference']
  contentClass?: string
  drawerContentClass?: string
}>(), {
  description: '',
  align: 'center',
  side: 'bottom',
  sideOffset: 4,
  contentClass: '',
  drawerContentClass: '',
})

const isMobile = useMediaQuery('(max-width: 767px)')
const keyboardInset = ref(0)
const maxSheetHeight = ref<number | null>(null)
let isClosing = false

function updateViewport() {
  if (isClosing || typeof window === 'undefined' || !window.visualViewport) return
  const vv = window.visualViewport
  // On browsers supporting interactive-widget=resizes-content, layout viewport
  // shrinks with the keyboard so this stays ~0. On iOS Safari, this tracks the keyboard.
  const inset = Math.max(0, Math.round(document.documentElement.clientHeight - vv.height - vv.offsetTop))
  keyboardInset.value = inset > 60 ? inset : 0
  maxSheetHeight.value = Math.round(vv.height * 0.9)
}

function attachListeners() {
  if (typeof window === 'undefined' || !window.visualViewport) return
  isClosing = false
  updateViewport()
  window.visualViewport.addEventListener('resize', updateViewport)
  window.visualViewport.addEventListener('scroll', updateViewport)
}

function detachListeners() {
  if (typeof window === 'undefined' || !window.visualViewport) return
  window.visualViewport.removeEventListener('resize', updateViewport)
  window.visualViewport.removeEventListener('scroll', updateViewport)
}

watch(
  [open, isMobile],
  ([isOpen, mobile]) => {
    if (isOpen && mobile) {
      attachListeners()
    }
    else if (!isOpen) {
      // Freeze inset during close animation to prevent jumping/flicker while keyboard blurs
      isClosing = true
      detachListeners()
      if (typeof document !== 'undefined') {
        const active = document.activeElement
        if (active instanceof HTMLElement && active.closest('[data-slot="drawer-content"]')) {
          active.blur()
        }
      }
      setTimeout(() => {
        if (!open.value) {
          keyboardInset.value = 0
          maxSheetHeight.value = null
        }
      }, 240)
    }
    else {
      detachListeners()
      keyboardInset.value = 0
      maxSheetHeight.value = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(detachListeners)

const drawerStyle = computed(() => {
  if (keyboardInset.value <= 0) return undefined
  return {
    bottom: `${keyboardInset.value}px`,
    maxHeight: maxSheetHeight.value ? `${maxSheetHeight.value}px` : undefined,
    paddingBottom: '0.75rem',
  }
})
</script>

<template>
  <Drawer
    v-if="isMobile"
    v-model:open="open"
    swipe-direction="down"
  >
    <DrawerTrigger as-child>
      <slot name="trigger" />
    </DrawerTrigger>

    <DrawerContent
      :style="drawerStyle"
      :class="cn(
        'max-h-[85dvh] pb-[max(1rem,env(safe-area-inset-bottom))]',
        props.drawerContentClass,
      )"
      @open-auto-focus="(e) => { if ($slots['drawer-subheader']) e.preventDefault() }"
    >
      <DrawerHeader class="relative z-10 shrink-0 px-5 pt-3 pb-2 text-center">
        <DrawerTitle class="text-base font-semibold leading-6 text-foreground">
          {{ props.title }}
        </DrawerTitle>
        <DrawerDescription class="sr-only">
          {{ props.description || props.title }}
        </DrawerDescription>
        <div
          v-if="!$slots['drawer-subheader']"
          class="pointer-events-none absolute inset-x-0 top-full h-4 bg-linear-to-b from-popover to-transparent"
          aria-hidden="true"
        />
      </DrawerHeader>

      <div
        v-if="$slots['drawer-subheader']"
        class="relative z-10 shrink-0 px-5 pt-1 pb-3"
      >
        <slot name="drawer-subheader" />
        <div
          class="pointer-events-none absolute inset-x-0 top-full h-4 bg-linear-to-b from-popover to-transparent"
          aria-hidden="true"
        />
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-2 pb-4">
        <slot :is-mobile="true" />
      </div>
    </DrawerContent>
  </Drawer>

  <Popover
    v-else
    v-model:open="open"
  >
    <PopoverAnchor
      v-if="props.anchor"
      :reference="props.anchor"
    />

    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>

    <PopoverContent
      :align="props.align"
      :side="props.side"
      :side-offset="props.sideOffset"
      :class="props.contentClass"
    >
      <slot :is-mobile="false" />
    </PopoverContent>
  </Popover>
</template>
