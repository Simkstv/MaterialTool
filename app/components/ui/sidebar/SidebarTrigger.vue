<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { computed } from "vue"
import { PanelLeft } from "@lucide/vue"
import { cn } from "cn"
import { Button } from '@/components/ui/button'
import { useSidebar } from "./utils"

const props = defineProps<{
  class?: HTMLAttributes["class"]
}>()

const { isMobile, open, openMobile, toggleSidebar } = useSidebar()
const isExpanded = computed(() => (isMobile.value ? openMobile.value : open.value))
const label = computed(() => (isExpanded.value ? "Seitenleiste schließen" : "Seitenleiste öffnen"))
</script>

<template>
  <Button
    data-sidebar="trigger"
    data-slot="sidebar-trigger"
    variant="ghost"
    size="icon"
    :aria-expanded="isExpanded"
    :class="cn('size-11 md:h-7 md:w-7', props.class)"
    @click="toggleSidebar"
  >
    <slot>
      <PanelLeft />
    </slot>
    <span class="sr-only">{{ label }}</span>
  </Button>
</template>
