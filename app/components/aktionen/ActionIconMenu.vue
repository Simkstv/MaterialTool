<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown } from '@lucide/vue'

import IconGridPicker from '@/components/common/IconGridPicker.vue'
import MobileMenu from '@/components/common/MobileMenu.vue'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import {
  ACTION_ICON_OPTIONS,
  getActionColorConfig,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'

const icon = defineModel<ActionIconKey>({ required: true })

const props = withDefaults(defineProps<{
  /** Aktionsfarbe, in der das gewählte Icon markiert wird */
  color: ActionColorKey
  disabled?: boolean
}>(), {
  disabled: false,
})

const open = ref(false)
const activeOption = computed(() => ACTION_ICON_OPTIONS.find(option => option.key === icon.value))
</script>

<template>
  <DropdownMenu v-model:open="open">
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        :disabled="props.disabled"
        :aria-label="`Icon ändern (${activeOption?.label ?? 'Icon'})`"
        class="flex h-10 shrink-0 items-center gap-1 rounded-lg bg-secondary px-2.5 text-secondary-foreground transition-colors active:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <component
          :is="activeOption?.icon"
          class="size-[18px] shrink-0"
          aria-hidden="true"
        />
        <ChevronDown class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>

    <MobileMenu>
      <IconGridPicker
        v-model="icon"
        :options="ACTION_ICON_OPTIONS"
        :active-class="getActionColorConfig(props.color).badgeClass"
        label=""
        size="touch"
        aria-label="Aktions-Icon wählen"
        @update:model-value="open = false"
      />
    </MobileMenu>
  </DropdownMenu>
</template>
