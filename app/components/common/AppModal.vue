<script setup lang="ts">
import type { DrawerOpenChangeDetails } from 'reka-ui'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { X } from '@lucide/vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import MobileBackButton from '@/components/common/MobileBackButton.vue'

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerDescription,
} from '@/components/ui/drawer'
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'

const open = defineModel<boolean>('open', {
  required: true,
})

const props = withDefaults(defineProps<{
  title: string
  description?: string
  saveLabel?: string
  cancelLabel?: string
  showHeader?: boolean
  showHeaderSeparator?: boolean
  showFooter?: boolean
  showCloseButton?: boolean
  showOverlay?: boolean
  showHandle?: boolean
  mobileFullscreen?: boolean
  loading?: boolean
  disabled?: boolean
  preventClose?: boolean
  confirmClose?: boolean
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'
  contentClass?: string
  dialogClass?: string
}>(), {
  description: '',
  saveLabel: 'Speichern',
  cancelLabel: 'Abbrechen',
  showHeader: true,
  showHeaderSeparator: true,
  showFooter: true,
  showCloseButton: true,
  showOverlay: true,
  showHandle: true,
  mobileFullscreen: false,
  loading: false,
  disabled: false,
  preventClose: false,
  confirmClose: false,
  size: 'md',
  contentClass: '',
  dialogClass: '',
})

const sizeClasses = {
  sm: 'md:max-w-[400px]',
  md: 'md:max-w-[544px]',
  lg: 'md:max-w-[720px]',
  xl: 'md:max-w-[957px]',
  '2xl': 'md:max-w-[1200px]',
}

const emit = defineEmits<{
  save: []
  cancel: []
  closeAttempt: []
}>()

const isMobile = useMediaQuery('(max-width: 767px)')
const useSheetOnMobile = computed(() => isMobile.value && props.mobileFullscreen)
const useDrawerOnMobile = computed(() => isMobile.value && !props.mobileFullscreen)
const titleComponent = computed(() => {
  if (!isMobile.value) return DialogTitle
  return props.mobileFullscreen ? SheetTitle : DrawerTitle
})
const descriptionComponent = computed(() => {
  if (!isMobile.value) return DialogDescription
  return props.mobileFullscreen ? SheetDescription : DrawerDescription
})
const keyboardInset = ref(0)
const maxSheetHeight = ref<number | null>(null)
let isClosing = false

const [DefineModalBody, ReuseModalBody] = createReusableTemplate()

function updateViewport() {
  if (isClosing || typeof window === 'undefined' || !window.visualViewport) return
  const vv = window.visualViewport
  const inset = Math.max(0, Math.round(document.documentElement.clientHeight - vv.height - vv.offsetTop))
  keyboardInset.value = inset > 60 ? inset : 0
  maxSheetHeight.value = Math.round(vv.height * 0.92)
}

function attachViewportListeners() {
  if (typeof window === 'undefined' || !window.visualViewport) return
  isClosing = false
  updateViewport()
  window.visualViewport.addEventListener('resize', updateViewport)
  window.visualViewport.addEventListener('scroll', updateViewport)
}

function detachViewportListeners() {
  if (typeof window === 'undefined' || !window.visualViewport) return
  window.visualViewport.removeEventListener('resize', updateViewport)
  window.visualViewport.removeEventListener('scroll', updateViewport)
}

watch(
  [open, isMobile, () => props.mobileFullscreen],
  ([isOpen, mobile, fullscreen]) => {
    if (isOpen && mobile && !fullscreen) {
      attachViewportListeners()
    }
    else if (!isOpen) {
      isClosing = true
      detachViewportListeners()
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
      detachViewportListeners()
      keyboardInset.value = 0
      maxSheetHeight.value = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(detachViewportListeners)

const drawerStyle = computed(() => {
  if (keyboardInset.value <= 0) return undefined
  return {
    bottom: `${keyboardInset.value}px`,
    maxHeight: maxSheetHeight.value ? `${maxSheetHeight.value}px` : undefined,
  }
})

function cancel() {
  if (props.preventClose || props.loading) return

  if (props.confirmClose) {
    emit('closeAttempt')
    return
  }

  open.value = false
  emit('cancel')
}

function handleDismiss(event: Event) {
  if (props.preventClose || props.loading) {
    event.preventDefault()
    return
  }

  if (props.confirmClose) {
    event.preventDefault()
    emit('closeAttempt')
  }
}

function handleDrawerOpenChange(value: boolean, details: DrawerOpenChangeDetails) {
  if (!value) {
    if (props.preventClose || props.loading) {
      details.cancel()
      return
    }

    if (props.confirmClose) {
      details.cancel()
      emit('closeAttempt')
      return
    }
  }

  open.value = value
}

function handleSheetOpenChange(value: boolean) {
  if (!value) {
    if (props.preventClose || props.loading) return
    if (props.confirmClose) {
      emit('closeAttempt')
      return
    }
  }

  open.value = value
}

function save() {
  if (props.disabled || props.loading) return

  emit('save')
}
</script>

<template>
  <DefineModalBody>
    <!-- Modal Header -->
    <template v-if="showHeader">
      <div
        :class="cn(
          'relative z-10 shrink-0 gap-2 md:flex md:justify-between md:p-4',
          mobileFullscreen
            ? 'grid grid-cols-[2rem_1fr_2rem] items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 md:p-4'
            : (useDrawerOnMobile
                ? 'flex flex-col items-center px-5 pt-3 pb-2'
                : 'flex flex-col md:flex-row'),
          description ? 'md:items-start' : 'items-center',
        )"
      >
        <MobileBackButton
          v-if="showCloseButton && mobileFullscreen"
          aria-label="Zurück"
          :disabled="preventClose || loading"
          @click="cancel"
        />

        <div :class="cn('flex min-w-0 flex-1 flex-col text-center md:text-left', description && !useDrawerOnMobile && 'gap-2')">
          <component
            :is="titleComponent"
            :class="cn(
              'text-base leading-6 text-popover-foreground',
              useDrawerOnMobile ? 'font-semibold text-foreground' : 'font-medium',
            )"
          >
            {{ title }}
          </component>

          <component
            :is="descriptionComponent"
            :class="description && !useDrawerOnMobile
              ? 'text-sm leading-5 text-muted-foreground'
              : 'sr-only'"
          >
            {{ description || title }}
          </component>
        </div>

        <Button
          v-if="showCloseButton && !isMobile"
          type="button"
          variant="ghost"
          size="icon"
          class="size-9 shrink-0 rounded-lg justify-self-end"
          aria-label="Schließen"
          :disabled="preventClose || loading"
          @click="cancel"
        >
          <X class="size-4" />
        </Button>
        <div
          v-if="showCloseButton && mobileFullscreen"
          aria-hidden="true"
          class="size-8 md:hidden"
        />

        <div
          v-if="useDrawerOnMobile"
          class="pointer-events-none absolute inset-x-0 top-full h-4 bg-linear-to-b from-popover to-transparent"
          aria-hidden="true"
        />
      </div>

      <Separator v-if="showHeaderSeparator && !useDrawerOnMobile" />
    </template>

    <!-- Accessible Header -->
    <template v-else>
      <component
        :is="titleComponent"
        class="sr-only"
      >
        {{ title }}
      </component>

      <component
        :is="descriptionComponent"
        class="sr-only"
      >
        {{ description || title }}
      </component>
    </template>

    <!-- Modal Content -->
    <div
      :class="cn(
        'min-h-0 min-w-0 flex-1 overflow-y-auto',
        'px-6 py-5 md:px-4',
        !showFooter && isMobile && 'pb-[max(1.25rem,env(safe-area-inset-bottom))]',
        contentClass,
      )"
    >
      <slot />
    </div>

    <!-- Modal Footer -->
    <div
      v-if="showFooter"
      class="flex shrink-0 items-center justify-end
             gap-2 border-t border-border bg-muted/50 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:p-4"
    >
      <slot name="footer">
        <Button
          type="button"
          variant="outline"
          class="rounded-lg px-2.5"
          :disabled="preventClose || loading"
          @click="cancel"
        >
          {{ cancelLabel }}
        </Button>

        <Button
          type="button"
          class="rounded-lg px-2.5"
          :disabled="disabled || loading"
          @click="save"
        >
          {{ loading
            ? 'Wird gespeichert ...'
            : saveLabel }}
        </Button>
      </slot>
    </div>
  </DefineModalBody>

  <Sheet
    v-if="useSheetOnMobile"
    :open="open"
    @update:open="handleSheetOpenChange"
  >
    <SheetContent
      side="right"
      variant="floating"
      :show-close-button="false"
      :class="cn(
        'flex flex-col gap-0 overflow-hidden p-0',
        dialogClass,
      )"
      @escape-key-down="handleDismiss"
      @interact-outside="handleDismiss"
    >
      <ReuseModalBody />
    </SheetContent>
  </Sheet>

  <Drawer
    v-else-if="isMobile"
    :open="open"
    swipe-direction="down"
    @update:open="handleDrawerOpenChange"
  >
    <DrawerContent
      :show-overlay="showOverlay"
      :show-handle="showHandle"
      :style="drawerStyle"
      :class="cn(
        'overflow-hidden p-0',
        dialogClass,
      )"
      @escape-key-down="handleDismiss"
      @interact-outside="handleDismiss"
    >
      <ReuseModalBody />
    </DrawerContent>
  </Drawer>

  <Dialog
    v-else
    v-model:open="open"
  >
    <DialogContent
      :show-close-button="false"
      :show-overlay="showOverlay"
      :class="cn(
        'fixed top-[50%] left-[50%] flex h-auto max-h-[90dvh] w-[calc(100%_-_2rem)] translate-x-[-50%] translate-y-[-50%] flex-col gap-0',
        'overflow-hidden rounded-xl border bg-background p-0 shadow-lg',
        sizeClasses[size],
        dialogClass,
      )"
      @escape-key-down="handleDismiss"
      @interact-outside="handleDismiss"
    >
      <ReuseModalBody />
    </DialogContent>
  </Dialog>
</template>
