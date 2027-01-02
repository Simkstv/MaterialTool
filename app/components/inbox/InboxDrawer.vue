<script setup lang="ts">
import { ArrowRightToLine } from '@lucide/vue'
import MobileBackHeader from '@/components/common/MobileBackHeader.vue'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  title: string
  /** Nur für Screenreader */
  description: string
  /** `start` = Titel mobil direkt neben dem Zurück-Pfeil */
  mobileTitleAlign?: 'center' | 'start'
}>(), {
  mobileTitleAlign: 'center',
})

const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="right"
      :show-close-button="false"
      class="gap-0 overflow-hidden p-0 md:max-w-[520px]"
    >
      <header class="flex shrink-0 flex-col gap-3 border-b border-border px-5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 md:px-6 md:py-3.5">
        <MobileBackHeader :back-label="`${props.title} schließen`" class="min-h-12 md:min-h-0" :back-button-class="props.mobileTitleAlign === 'start' ? '-ml-4' : undefined" :content-class="cn('flex min-w-0 items-center gap-2', props.mobileTitleAlign === 'center' && 'justify-center md:justify-start')" @back="open = false">
          <slot name="title-leading" />
          <SheetTitle class="truncate text-base font-semibold leading-6 text-foreground md:text-lg md:leading-7">
            {{ props.title }}
          </SheetTitle>
          <SheetDescription class="sr-only">
            {{ props.description }}
          </SheetDescription>
          <template #actions>
            <slot name="actions" />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="hidden md:inline-flex"
              :aria-label="`${props.title} schließen`"
              @click="open = false"
            >
              <ArrowRightToLine class="size-4" />
            </Button>
          </template>
        </MobileBackHeader>
        <slot name="toolbar" />
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:px-6 scrollbar-subtle">
        <slot />
      </div>

      <footer
        v-if="$slots.footer"
        class="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-muted/50 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6"
      >
        <slot name="footer" />
      </footer>
    </SheetContent>
  </Sheet>
</template>
