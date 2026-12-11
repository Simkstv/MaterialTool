
<script setup lang="ts">
import { X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'

const open = defineModel<boolean>('open', {
  required: true,
})

withDefaults(defineProps<{
  title: string
  description?: string
  saveLabel?: string
  cancelLabel?: string
  showFooter?: boolean
  showCloseButton?: boolean
  loading?: boolean
  disabled?: boolean
  preventClose?: boolean
}>(), {
  description: '',
  saveLabel: 'Speichern',
  cancelLabel: 'Abbrechen',
  showFooter: true,
  showCloseButton: true,
  loading: false,
  disabled: false,
})

const emit = defineEmits<{
  save: []
  cancel: []
}>()

function cancel() {
  open.value = false
  emit('cancel')
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      @escape-key-down="preventClose && $event.preventDefault()"
      @interact-outside="preventClose && $event.preventDefault()"
      :show-close-button="false"
      class="flex w-[calc(100%_-_2rem)] max-w-[544px]
             flex-col gap-0 overflow-hidden rounded-[14px]
             border bg-background p-0 shadow-lg
             sm:max-w-[544px] max-h-[90dvh]"
    >
      <!-- Modal Header -->
      <div class="flex shrink-0 items-start justify-between gap-2 p-4">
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

        <DialogClose
          v-if="showCloseButton"
          as-child
        >
          <Button
            variant="ghost"
            size="icon"
            class="size-9 shrink-0 rounded-[10px]"
            aria-label="Schließen"
          >
            <X class="size-4" />
          </Button>
        </DialogClose>
      </div>

      <Separator />

      <!-- Modal Content -->
      <div class="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5">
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
            class="h-9 rounded-[10px] px-2.5"
            @click="cancel"
          >
            {{ cancelLabel }}
          </Button>

          <Button
            type="button"
            class="h-9 rounded-[10px] px-2.5"
            :disabled="disabled || loading"
            @click="emit('save')"
          >
            {{ loading ? 'Wird gespeichert ...' : saveLabel }}
          </Button>
        </slot>
      </div>
    </DialogContent>
  </Dialog>
</template>
