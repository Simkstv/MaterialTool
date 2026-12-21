<script setup lang="ts">
import { X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'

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
  loading: false,
  disabled: false,
  preventClose: false,
  confirmClose: false,
  size: 'md',
  contentClass: '',
  dialogClass: '',
})

const sizeClasses = {
  sm: 'max-w-[400px] sm:max-w-[400px]',
  md: 'max-w-[544px] sm:max-w-[544px]',
  lg: 'max-w-[720px] sm:max-w-[720px]',
  xl: 'max-w-[957px] sm:max-w-[957px]',
  '2xl': 'max-w-[1200px] sm:max-w-[1200px]',
}

const emit = defineEmits<{
  save: []
  cancel: []
  closeAttempt: []
}>()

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

function save() {
  if (props.disabled || props.loading) return

  emit('save')
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      :show-close-button="false"
      :show-overlay="showOverlay"
      :class="cn(
        'flex w-[calc(100%_-_2rem)] flex-col gap-0',
        'overflow-hidden rounded-xl',
        'border bg-background p-0 shadow-lg',
        'max-h-[90dvh]',
        sizeClasses[size],
        dialogClass
      )"
      @escape-key-down="handleDismiss"
      @interact-outside="handleDismiss"
    >

      <!-- Modal Header -->
      <template v-if="showHeader">
        <div
          class="flex shrink-0 items-start
                 justify-between gap-2 p-4"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-2">
            <DialogTitle
              class="text-base leading-6 font-medium
                     text-popover-foreground"
            >
              {{ title }}
            </DialogTitle>

            <DialogDescription
              :class="description
                ? 'text-sm leading-5 text-muted-foreground'
                : 'sr-only'"
            >
              {{ description || title }}
            </DialogDescription>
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
        <DialogTitle class="sr-only">
          {{ title }}
        </DialogTitle>

        <DialogDescription class="sr-only">
          {{ description || title }}
        </DialogDescription>
      </template>

      <!-- Modal Content -->
      <div
        :class="cn(
          'min-h-0 min-w-0 flex-1 overflow-y-auto',
          'px-4 py-5',
          contentClass
        )"
      >
        <slot />
      </div>

      <!-- Modal Footer -->
      <div
        v-if="showFooter"
        class="flex shrink-0 items-center justify-end
               gap-2 border-t border-border bg-muted/50 p-4"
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

    </DialogContent>
  </Dialog>
</template>