<script setup lang="ts">
import { computed, ref } from 'vue'
import ActionColorPicker from '@/components/aktionen/ActionColorPicker.vue'
import IconGridPicker from '@/components/common/IconGridPicker.vue'
import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import { Separator } from '@/components/ui/separator'
import {
  ACTION_ICON_OPTIONS,
  getActionColorConfig,
  getActionIconComponent,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import { cn } from '@/lib/utils'

const icon = defineModel<ActionIconKey>('icon', { required: true })
const color = defineModel<ActionColorKey>('color', { required: true })

const props = withDefaults(defineProps<{
  triggerTransitionName?: string
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  /** Icon und Farbe nur zeigen */
  readonly?: boolean
}>(), {
  triggerTransitionName: undefined,
  align: 'start',
  sideOffset: 6,
  readonly: false,
})

const open = ref(false)
const badgeClass = 'flex size-6 shrink-0 items-center justify-center rounded-md md:size-8 md:rounded-lg'

const activeColorConfig = computed(() => getActionColorConfig(color.value))
const activeIconComponent = computed(() => getActionIconComponent(icon.value))
const activeIconLabel = computed(
  () => ACTION_ICON_OPTIONS.find(option => option.key === icon.value)?.label ?? 'Icon',
)
</script>

<template>
  <span
    v-if="props.readonly"
    :class="cn(badgeClass, activeColorConfig.badgeClass)"
    :style="props.triggerTransitionName ? { viewTransitionName: props.triggerTransitionName } : undefined"
  >
    <component :is="activeIconComponent" class="size-3.5 shrink-0 md:size-4" aria-hidden="true" />
  </span>

  <ResponsivePopover
    v-else
    v-model:open="open"
    title="Icon & Farbe"
    description="Wähle eine Farbe und ein passendes Icon für diese Aktion."
    :align="props.align"
    :side-offset="props.sideOffset"
    content-class="w-[272px] rounded-xl p-3"
  >
    <template #trigger>
      <slot
        name="trigger"
        :open="open"
        :color-config="activeColorConfig"
        :icon-component="activeIconComponent"
      >
        <button
          type="button"
          :aria-label="`Icon und Farbe ändern (${activeIconLabel}, ${activeColorConfig.label})`"
          title="Icon und Farbe ändern"
          :class="cn(
            badgeClass,
            'transition-[color,background-color,box-shadow,transform] duration-150 ease-out hover:ring-2 hover:ring-ring/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
            activeColorConfig.badgeClass,
            open && 'ring-2 ring-ring/50',
          )"
          :style="props.triggerTransitionName ? { viewTransitionName: props.triggerTransitionName } : undefined"
        >
          <component
            :is="activeIconComponent"
            class="size-3.5 shrink-0 md:size-4"
            aria-hidden="true"
          />
        </button>
      </slot>
    </template>

    <div class="flex flex-col gap-3">
      <!-- Farbauswahl -->
      <div class="flex flex-col gap-2">
        <span class="text-xs font-medium leading-4 text-muted-foreground">
          Farbe
        </span>
        <ActionColorPicker
          v-model="color"
          layout="stacked"
        />
      </div>

      <Separator />

      <!-- Icon-Auswahl -->
      <IconGridPicker
        v-model="icon"
        :options="ACTION_ICON_OPTIONS"
        :active-class="activeColorConfig.badgeClass"
        aria-label="Aktions-Icon wählen"
      />
    </div>
  </ResponsivePopover>
</template>
