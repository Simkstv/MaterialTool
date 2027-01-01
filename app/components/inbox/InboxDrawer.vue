<script setup lang="ts">
import { ArrowRightToLine } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'

const props = defineProps<{
  title: string
  /** Nur für Screenreader */
  description: string
}>()

const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="right"
      :show-close-button="false"
      class="gap-0 overflow-hidden p-0 md:max-w-[520px]"
    >
      <header class="flex shrink-0 flex-col gap-3 border-b border-border px-6 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5 md:pt-3.5">
        <div class="flex items-center justify-between gap-2">
          <SheetTitle class="truncate text-lg font-semibold leading-7 text-foreground">
            {{ props.title }}
          </SheetTitle>
          <SheetDescription class="sr-only">
            {{ props.description }}
          </SheetDescription>
          <div class="flex shrink-0 items-center gap-3">
            <slot name="actions" />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              :aria-label="`${props.title} schließen`"
              @click="open = false"
            >
              <ArrowRightToLine class="size-4" />
            </Button>
          </div>
        </div>
        <slot name="toolbar" />
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-6 scrollbar-subtle">
        <slot />
      </div>
    </SheetContent>
  </Sheet>
</template>
