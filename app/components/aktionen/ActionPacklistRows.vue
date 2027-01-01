<script setup lang="ts">
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import { Checkbox } from '@/components/ui/checkbox'
import { formatMaterialQuantity, type PacklistRowItem } from '@/lib/actionMaterialList'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  items: PacklistRowItem[]
  isChecked: (key: string) => boolean
  /** Liste der bereits eingepackten Einträge: am Desktop niedriger und gedämpft */
  packed?: boolean
}>(), {
  packed: false,
})

const emit = defineEmits<{
  toggle: [key: string]
}>()
</script>

<template>
  <MobileListWrapper class="mx-4 my-3 md:hidden">
    <MobileListItem
      v-for="item in props.items"
      :key="item.key"
      type="checkbox"
      :label="item.name"
      :description="item.subtitle || undefined"
      :value="formatMaterialQuantity(item.quantity)"
      :selected="props.isChecked(item.key)"
      :completed="props.isChecked(item.key)"
      @click="emit('toggle', item.key)"
    />
  </MobileListWrapper>

  <ul class="hidden divide-y divide-border/70 border-b border-border/70 md:block">
    <li
      v-for="item in props.items"
      :key="item.key"
    >
      <button
        type="button"
        :class="cn(
          'flex w-full cursor-pointer items-center gap-3 px-5 text-left transition-colors',
          props.packed ? 'min-h-[52px] py-2 hover:bg-muted/30' : 'min-h-[56px] py-2.5 hover:bg-muted/40',
        )"
        @click="emit('toggle', item.key)"
      >
        <Checkbox
          :model-value="props.isChecked(item.key)"
          class="pointer-events-none shrink-0"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1">
          <p
            :class="cn(
              'truncate text-sm font-medium',
              props.isChecked(item.key) ? 'text-muted-foreground line-through' : 'text-foreground',
            )"
          >
            {{ item.name }}
          </p>
          <p
            v-if="item.subtitle"
            :class="cn('truncate text-xs', props.packed ? 'text-muted-foreground/80' : 'text-muted-foreground')"
          >
            {{ item.subtitle }}
          </p>
        </div>
        <span
          :class="cn(
            'shrink-0 text-sm font-semibold tabular-nums',
            props.packed ? 'text-muted-foreground' : 'text-foreground',
          )"
        >
          {{ formatMaterialQuantity(item.quantity) }}
        </span>
      </button>
    </li>
  </ul>
</template>
