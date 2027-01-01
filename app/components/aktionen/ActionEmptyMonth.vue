<script setup lang="ts">
import { computed } from 'vue'
import { Plus } from '@lucide/vue'
import SeasonTrees from '@/components/aktionen/SeasonTrees.vue'
import { getMonthSeason } from '@/lib/actionsData'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  monthIndex: number
  /** z. B. „Februar 2027“ */
  label: string
  /** Mobil: niedrige Fläche, wenn die ganze Reihe leer ist */
  flat?: boolean
  /** Mobil: angetippt, zeigt „Planen“ */
  selected?: boolean
}>(), {
  flat: false,
  selected: false,
})

const emit = defineEmits<{
  select: []
  plan: []
}>()

const season = computed(() => getMonthSeason(props.monthIndex))
</script>

<template>
  <div
    :class="cn(
      'relative overflow-hidden rounded-md bg-sidebar md:aspect-[1.68/1] md:rounded-xl',
      props.flat ? 'h-10 md:h-auto' : 'aspect-[1.68/1]',
    )"
  >
    <SeasonTrees
      :season="season"
      :class="cn('absolute right-0 bottom-0 w-[73.6px] md:w-[102.4px]', props.selected && 'max-md:hidden')"
    />

    <!-- Mobil: erstes Tippen zeigt „Planen“, das zweite öffnet das Anlegen -->
    <button
      type="button"
      data-empty-month
      :class="cn(
        'absolute inset-0 flex items-center gap-1.5 rounded-md px-3 text-[13px] font-medium leading-[18px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:hidden',
        props.selected && 'border-[1.5px] border-foreground',
      )"
      :aria-label="props.selected ? `Aktion im ${props.label} planen` : `${props.label}, keine Aktionen`"
      @click="props.selected ? emit('plan') : emit('select')"
    >
      <template v-if="props.selected">
        <Plus
          class="size-4 shrink-0"
          aria-hidden="true"
        />
        Planen
      </template>
    </button>

    <button
      type="button"
      class="absolute bottom-3.5 left-3.5 hidden items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/month:opacity-100 md:inline-flex"
      :aria-label="`Termin in ${props.label} vormerken`"
      @click="emit('plan')"
    >
      <Plus class="size-3" />
      Termin vormerken
    </button>
  </div>
</template>
