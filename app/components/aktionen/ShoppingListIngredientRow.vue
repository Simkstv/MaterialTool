<script setup lang="ts">
import { Checkbox } from '@/components/ui/checkbox'
import type { AggregatedIngredient } from '@/lib/shoppingList'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  item: AggregatedIngredient
  checked: boolean
  showRecipeCount?: boolean
}>(), {
  showRecipeCount: false,
})

const emit = defineEmits<{
  toggle: [checked?: boolean]
}>()

function handleCheckboxUpdate(value: boolean | 'indeterminate') {
  emit('toggle', typeof value === 'boolean' ? value : undefined)
}
</script>

<template>
  <li
    role="checkbox"
    :aria-checked="props.checked"
    tabindex="0"
    class="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors select-none active:bg-accent/60 hover:bg-muted/35 md:min-h-[48px] md:px-5"
    @click="emit('toggle')"
    @keydown.enter.prevent="emit('toggle')"
    @keydown.space.prevent="emit('toggle')"
  >
    <div class="flex min-w-0 items-center gap-3.5">
      <Checkbox
        :model-value="props.checked"
        :aria-label="props.checked ? `${props.item.name} wieder öffnen` : `${props.item.name} abhaken`"
        class="size-5 rounded-md md:size-4 md:rounded-[4px]"
        @click.stop
        @update:model-value="handleCheckboxUpdate"
      />
      <div class="flex min-w-0 flex-col">
        <span
          :class="cn(
            'text-[15px] leading-snug font-medium transition-colors md:text-sm',
            props.checked ? 'text-muted-foreground line-through' : 'text-foreground',
          )"
        >
          {{ props.item.name }}
        </span>
        <span
          v-if="props.showRecipeCount && props.item.recipeCount > 1"
          class="text-xs text-muted-foreground tabular-nums"
        >
          Für {{ props.item.recipeCount }} Rezepte
        </span>
      </div>
    </div>

    <span
      :class="cn(
        'shrink-0 rounded-md px-2 py-1 text-right text-sm font-semibold tabular-nums transition-colors md:bg-transparent md:px-0 md:py-0',
        props.checked
          ? 'bg-secondary/60 text-muted-foreground line-through'
          : 'bg-secondary text-foreground',
      )"
    >
      {{ props.item.amountLabel }}
    </span>
  </li>
</template>
