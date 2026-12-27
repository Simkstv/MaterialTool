<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check } from '@lucide/vue'
import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import { Separator } from '@/components/ui/separator'
import {
  ACTION_COLOR_OPTIONS,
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
}>(), {
  triggerTransitionName: undefined,
  align: 'start',
  sideOffset: 6,
})

const open = ref(false)

const activeColorConfig = computed(() => getActionColorConfig(color.value))
const activeIconComponent = computed(() => getActionIconComponent(icon.value))
const activeIconLabel = computed(
  () => ACTION_ICON_OPTIONS.find(option => option.key === icon.value)?.label ?? 'Icon',
)

function selectColor(nextColor: ActionColorKey) {
  color.value = nextColor
}

function selectIcon(nextIcon: ActionIconKey) {
  icon.value = nextIcon
}
</script>

<template>
  <ResponsivePopover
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
            'flex size-6 shrink-0 items-center justify-center rounded-md transition-[color,background-color,box-shadow,transform] duration-150 ease-out hover:ring-2 hover:ring-ring/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95 md:size-8 md:rounded-lg',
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
        <div
          role="radiogroup"
          aria-label="Aktionsfarbe wählen"
          class="flex items-center gap-1.5"
        >
          <button
            v-for="option in ACTION_COLOR_OPTIONS"
            :key="option.key"
            type="button"
            role="radio"
            :aria-checked="color === option.key"
            :aria-label="option.label"
            :title="option.label"
            :class="cn(
              'flex size-9 items-center justify-center rounded-lg transition-[transform,box-shadow,opacity] duration-150 ease-out hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-popover active:scale-95',
              option.badgeClass,
              color === option.key
                ? 'ring-2 ring-inset ring-current/45'
                : 'ring-1 ring-inset ring-current/10 hover:ring-current/25',
            )"
            @click="selectColor(option.key)"
          >
            <Check
              v-if="color === option.key"
              class="size-4 shrink-0"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <Separator />

      <!-- Icon-Auswahl -->
      <div class="flex flex-col gap-2">
        <span class="text-xs font-medium leading-4 text-muted-foreground">
          Icon
        </span>
        <div
          role="radiogroup"
          aria-label="Aktions-Icon wählen"
          class="grid grid-cols-6 gap-1.5"
        >
          <button
            v-for="option in ACTION_ICON_OPTIONS"
            :key="option.key"
            type="button"
            role="radio"
            :aria-checked="icon === option.key"
            :aria-label="option.label"
            :title="option.label"
            :class="cn(
              'flex size-9 items-center justify-center rounded-lg transition-[color,background-color,box-shadow,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
              icon === option.key
                ? cn(activeColorConfig.badgeClass, 'ring-1 ring-inset ring-current/20')
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )"
            @click="selectIcon(option.key)"
          >
            <component
              :is="option.icon"
              class="size-4 shrink-0"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </div>
  </ResponsivePopover>
</template>
