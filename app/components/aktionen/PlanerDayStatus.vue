<script setup lang="ts">
import { computed } from 'vue'
import { Check, CircleDashed } from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import MobileMenu from '@/components/common/MobileMenu.vue'
import MobileMenuItem from '@/components/common/MobileMenuItem.vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

const props = withDefaults(defineProps<{
  dayLabel: string
  done: boolean
  /** Nur den Haken zeigen, ohne Menü */
  readonly?: boolean
}>(), {
  readonly: false,
})

const emit = defineEmits<{
  'update:done': [done: boolean]
}>()

const isMobile = useMediaQuery('(max-width: 767px)')
const menuLabel = computed(() => props.done ? 'Noch nicht fertig' : 'Tag ist fertig')
</script>

<template>
  <span
    v-if="props.readonly"
    role="img"
    aria-label="Fertig"
    class="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-mint-solid text-background"
  >
    <Check class="size-3" />
  </span>

  <DropdownMenu v-else>
    <DropdownMenuTrigger as-child>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        roundness="rounded"
        :aria-label="`${props.dayLabel}: ${props.done ? 'fertig' : 'noch nicht fertig'}`"
      >
        <span
          v-if="props.done"
          class="flex size-4 items-center justify-center rounded-full bg-brand-mint-solid text-background"
        >
          <Check class="size-3" />
        </span>
        <CircleDashed v-else class="size-4 text-muted-foreground" />
      </Button>
    </DropdownMenuTrigger>
    <MobileMenu v-if="isMobile" align="start">
      <MobileMenuItem @select="emit('update:done', !props.done)">
        {{ menuLabel }}
      </MobileMenuItem>
    </MobileMenu>
    <DropdownMenuContent v-else align="start" class="w-44">
      <DropdownMenuItem @select="emit('update:done', !props.done)">
        {{ menuLabel }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
