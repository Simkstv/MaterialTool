<script setup lang="ts">
import type { DrawerOpenChangeDetails } from 'reka-ui'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { X } from '@lucide/vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'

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

const open = defineModel<boolean>('open', {
  required: true,
})

const props = withDefaults(defineProps<{
  title: string
  description?: string
  saveLabel?: string
  cancelLabel?: string
  showHeader?: boolean
  showFooter?: boolean
  showCloseButton?: boolean
  showOverlay?: boolean
  showHandle?: boolean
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
  showFooter: true,
  showCloseButton: true,
  showOverlay: true,
  showHandle: true,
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
  [open, isMobile],
  ([isOpen, mobile]) => {
    if (isOpen && mobile) {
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
          'flex shrink-0 justify-between gap-2 px-5 pt-3 pb-4 md:p-4',
          description ? 'items-start' : 'items-center',
        )"
      >
        <div :class="cn('flex min-w-0 flex-1 flex-col', description && 'gap-2')">
          <component
            :is="isMobile ? DrawerTitle : DialogTitle"
            class="text-base leading-6 font-medium text-popover-foreground"
          >
            {{ title }}
          </component>

          <component
            :is="isMobile ? DrawerDescription : DialogDescription"
            :class="description
              ? 'text-sm leading-5 text-muted-foreground'
              : 'sr-only'"
          >
            {{ description || title }}
          </component>
        </div>

        <Button
          v-if="showCloseButton"
          type="button"
          variant="ghost"
          size="icon"
          class="size-9 shrink-0 rounded-lg"
          aria-label="Schließen"
          :disabled="preventClose || loading"
          @click="cancel"
        >
          <X class="size-4" />
        </Button>
      </div>

      <Separator />
    </template>

    <!-- Accessible Header -->
    <template v-else>
      <component
        :is="isMobile ? DrawerTitle : DialogTitle"
        class="sr-only"
      >
        {{ title }}
      </component>

      <component
        :is="isMobile ? DrawerDescription : DialogDescription"
        class="sr-only"
      >
        {{ description || title }}
      </component>
    </template>

    <!-- Modal Content -->
    <div
      :class="cn(
        'min-h-0 min-w-0 flex-1 overflow-y-auto',
        'px-5 py-5 md:px-4',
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
             gap-2 border-t border-border bg-muted/50 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:p-4"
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

  <Drawer
    v-if="isMobile"
    :open="open"
    swipe-direction="down"
    @update:open="handleDrawerOpenChange"
  >
    <DrawerContent
      :show-overlay="showOverlay"
      :show-handle="showHandle"
      :style="drawerStyle"
      :class="cn(
        'data-[swipe-direction=down]:mt-0 data-[swipe-direction=down]:max-h-[92dvh] data-[swipe-direction=down]:rounded-t-2xl overflow-hidden border-t border-border bg-background p-0 shadow-xl',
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
