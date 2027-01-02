<script setup lang="ts">
import { computed } from 'vue'
import { Check, CircleDashed } from '@lucide/vue'
import { createReusableTemplate } from '@vueuse/core'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

const props = withDefaults(defineProps<{
  dayLabel: string
  done: boolean
  /** Nur den Haken zeigen, nicht bedienbar */
  readonly?: boolean
  /** Solange der Tag offen ist, „Fertig geplant“ neben dem Kreis zeigen (mobil, statt Tooltip) */
  showLabel?: boolean
}>(), {
  readonly: false,
  showLabel: false,
})

const emit = defineEmits<{
  'update:done': [done: boolean]
}>()

const [DefineStatusIcon, StatusIcon] = createReusableTemplate()

const buttonLabel = computed(() => `${props.dayLabel} fertig geplant`)

function toggle() {
  emit('update:done', !props.done)
}
</script>

<template>
  <DefineStatusIcon>
    <span
      v-if="props.done"
      class="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-mint-solid text-background"
    >
      <Check class="size-3" />
    </span>
    <CircleDashed v-else class="size-4 text-muted-foreground" />
  </DefineStatusIcon>

  <span
    v-if="props.readonly"
    role="img"
    :aria-label="props.done ? 'Fertig geplant' : 'Noch nicht fertig geplant'"
    class="flex shrink-0"
  >
    <StatusIcon />
  </span>

  <Button
    v-else-if="props.showLabel"
    type="button"
    variant="ghost"
    :aria-label="buttonLabel"
    :aria-pressed="props.done"
    @click="toggle"
  >
    <span v-if="!props.done">Fertig geplant</span>
    <StatusIcon />
  </Button>

  <TooltipProvider v-else :delay-duration="300">
    <Tooltip>
      <TooltipTrigger as-child>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          roundness="rounded"
          :aria-label="buttonLabel"
          :aria-pressed="props.done"
          @click="toggle"
        >
          <StatusIcon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {{ props.done ? 'Wieder als offen markieren' : 'Als fertig markieren' }}
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
</template>
