<script setup lang="ts">
import MobileBackButton from '@/components/common/MobileBackButton.vue'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { cn } from '@/lib/utils'

const open = defineModel<boolean>('open', { required: true })

withDefaults(defineProps<{
  title: string
  description?: string
  showOverlay?: boolean
  /** Pfeil vor dem Titel, um in einem mehrstufigen Sheet einen Schritt zurückzugehen */
  showBack?: boolean
  contentClass?: string
}>(), {
  description: undefined,
  showOverlay: true,
  showBack: false,
  contentClass: undefined,
})

const emit = defineEmits<{
  openAutoFocus: [event: Event]
  back: []
}>()
</script>

<template>
  <Drawer v-model:open="open">
    <DrawerContent
      :show-overlay="showOverlay"
      :show-handle="false"
      :class="cn('rounded-t-xl data-[swipe-direction=down]:rounded-t-xl bg-popover px-5 pt-3 outline-none pb-[max(1.75rem,env(safe-area-inset-bottom))] text-popover-foreground', contentClass)"
      @open-auto-focus="emit('openAutoFocus', $event)"
    >
      <!-- Subtle muted drag handle (matches Figma MobileModal / border token) -->
      <div
        class="mx-auto mb-4 h-1 w-9 shrink-0 rounded-full bg-border"
        aria-hidden="true"
      />

      <DrawerHeader :class="cn('p-0 pb-4 text-left', $slots['header-action'] && 'flex-row items-center justify-between gap-3')">
        <div
          v-if="showBack"
          class="-my-3 -ml-3.5 flex min-w-0 items-center"
        >
          <MobileBackButton @click="emit('back')" />
          <DrawerTitle class="truncate text-lg font-semibold leading-6 text-foreground">
            {{ title }}
          </DrawerTitle>
        </div>
        <div v-else-if="$slots['title-leading']" class="flex min-w-0 items-center gap-3">
          <slot name="title-leading" />
          <DrawerTitle class="min-w-0 text-lg font-semibold leading-6 text-foreground">
            {{ title }}
          </DrawerTitle>
        </div>
        <DrawerTitle
          v-else
          class="text-lg font-semibold leading-6 text-foreground"
        >
          {{ title }}
        </DrawerTitle>
        <DrawerDescription class="sr-only">
          {{ description || title }}
        </DrawerDescription>
        <slot name="header-action" />
      </DrawerHeader>

      <!-- Ohne Footer scrollt der Inhalt bis an die Unterkante des Sheets -->
      <div
        :class="cn(
          '-mx-5 flex min-h-0 flex-1 flex-col overflow-y-auto px-5',
          !$slots.footer && '-mb-[max(1.75rem,env(safe-area-inset-bottom))] pb-[max(1.75rem,env(safe-area-inset-bottom))]',
        )"
      >
        <slot />
      </div>

      <DrawerFooter
        v-if="$slots.footer"
        class="flex-row items-center gap-2.5 p-0 pt-4"
      >
        <slot name="footer" />
      </DrawerFooter>
    </DrawerContent>
  </Drawer>
</template>
