<script setup lang="ts">
import type { Component, HTMLAttributes } from 'vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, RotateCcw } from '@lucide/vue'
import FilterMenuButton from '@/components/common/FilterMenuButton.vue'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export interface FilterMenuOption {
  value: string
  label: string
  dotClass?: string
  /** Treffer dieser Option, wird im mobilen Filter-Sheet angezeigt */
  count?: number
  children?: FilterMenuOption[]
}

export interface FilterMenuGroup {
  key: string
  label: string
  icon?: Component
  options: FilterMenuOption[]
  selection?: 'single' | 'multi'
  values: string[]
  /** Blendet die Gruppenüberschrift im mobilen Filter-Sheet aus */
  hideLabelOnMobile?: boolean
}

const props = withDefaults(defineProps<{
  groups: FilterMenuGroup[]
  label?: string
  variant?: 'default' | 'icon'
  outlined?: boolean
  dashed?: boolean
  align?: 'start' | 'center' | 'end'
  contentClass?: HTMLAttributes['class']
  /** Keyboard shortcut (e.g. 'f') to open the filter menu when not typing in an input */
  shortcut?: string
  /** Show inline flat list instead of drilldown submenus when there are multiple groups */
  flat?: boolean
}>(), {
  label: 'Filter',
  variant: 'default',
  outlined: false,
  dashed: true,
  align: 'end',
  contentClass: undefined,
  shortcut: undefined,
  flat: false,
})

const emit = defineEmits<{
  toggle: [payload: { groupKey: string, value: string }]
  reset: []
}>()

const open = ref(false)

const totalActiveCount = computed(() =>
  props.groups.reduce((sum, group) => sum + group.values.length, 0),
)

const useDrilldown = computed(() => !props.flat && props.groups.length > 1)

function countActiveInOption(group: FilterMenuGroup, option: FilterMenuOption): number {
  if (!option.children?.length) {
    return group.values.includes(option.value) ? 1 : 0
  }
  return option.children.reduce((sum, child) => sum + countActiveInOption(group, child), 0)
}

function handleKeydown(event: KeyboardEvent) {
  if (!props.shortcut) return
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const target = event.target as HTMLElement | null
  if (
    target
    && (target.tagName === 'INPUT'
      || target.tagName === 'TEXTAREA'
      || target.tagName === 'SELECT'
      || target.isContentEditable)
  ) {
    return
  }
  if (event.key.toLowerCase() === props.shortcut.toLowerCase()) {
    event.preventDefault()
    open.value = !open.value
  }
}

onMounted(() => {
  if (props.shortcut) {
    window.addEventListener('keydown', handleKeydown)
  }
})

onBeforeUnmount(() => {
  if (props.shortcut) {
    window.removeEventListener('keydown', handleKeydown)
  }
})
</script>

<template>
  <DropdownMenu v-model:open="open">
    <DropdownMenuTrigger as-child>
      <FilterMenuButton
        :label="props.label"
        :variant="props.variant"
        :outlined="props.outlined"
        :dashed="props.dashed"
        :count="totalActiveCount"
      />
    </DropdownMenuTrigger>

    <DropdownMenuContent
      :align="props.align"
      :class="cn('w-52', props.contentClass)"
    >
      <!-- Linear-style drilldown mode when multiple filter groups exist -->
      <template v-if="useDrilldown">
        <DropdownMenuLabel>{{ props.label }}</DropdownMenuLabel>

        <DropdownMenuSub
          v-for="group in props.groups"
          :key="group.key"
        >
          <DropdownMenuSubTrigger>
            <component
              :is="group.icon"
              v-if="group.icon"
              class="size-4 text-muted-foreground"
            />
            <span class="truncate">{{ group.label }}</span>
            <Badge
              v-if="group.values.length > 0"
              variant="secondary"
              size="sm"
              class="ml-auto mr-1 tabular-nums"
            >
              {{ group.values.length }}
            </Badge>
          </DropdownMenuSubTrigger>

          <DropdownMenuPortal>
            <DropdownMenuSubContent class="w-48">
              <template
                v-for="option in group.options"
                :key="option.value"
              >
                <DropdownMenuSub v-if="option.children?.length">
                  <DropdownMenuSubTrigger>
                    <span class="truncate">{{ option.label }}</span>
                    <Badge
                      v-if="countActiveInOption(group, option) > 0"
                      variant="secondary"
                      size="sm"
                      class="ml-auto mr-1 tabular-nums"
                    >
                      {{ countActiveInOption(group, option) }}
                    </Badge>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuPortal>
                    <DropdownMenuSubContent class="w-44">
                      <DropdownMenuItem
                        v-for="child in option.children"
                        :key="child.value"
                        @select.prevent="emit('toggle', { groupKey: group.key, value: child.value })"
                      >
                        <span
                          v-if="child.dotClass"
                          class="size-2 shrink-0 rounded-full"
                          :class="child.dotClass"
                        />
                        <span class="truncate">{{ child.label }}</span>
                        <Check
                          v-if="group.values.includes(child.value)"
                          class="ml-auto size-4 text-foreground"
                        />
                      </DropdownMenuItem>
                    </DropdownMenuSubContent>
                  </DropdownMenuPortal>
                </DropdownMenuSub>

                <DropdownMenuItem
                  v-else
                  @select.prevent="emit('toggle', { groupKey: group.key, value: option.value })"
                >
                  <span
                    v-if="option.dotClass"
                    class="size-2 shrink-0 rounded-full"
                    :class="option.dotClass"
                  />
                  <span class="truncate">{{ option.label }}</span>
                  <Check
                    v-if="group.values.includes(option.value)"
                    class="ml-auto size-4 text-foreground"
                  />
                </DropdownMenuItem>
              </template>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
      </template>

      <!-- Flat mode (single group or explicitly flat) -->
      <template v-else>
        <template
          v-for="(group, groupIndex) in props.groups"
          :key="group.key"
        >
          <DropdownMenuSeparator v-if="groupIndex > 0" />
          <DropdownMenuLabel>{{ group.label }}</DropdownMenuLabel>

          <template
            v-for="option in group.options"
            :key="option.value"
          >
            <DropdownMenuSub v-if="option.children?.length">
              <DropdownMenuSubTrigger>
                <span class="truncate">{{ option.label }}</span>
                <Badge
                  v-if="countActiveInOption(group, option) > 0"
                  variant="secondary"
                  size="sm"
                  class="ml-auto mr-1 tabular-nums"
                >
                  {{ countActiveInOption(group, option) }}
                </Badge>
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent class="w-44">
                  <DropdownMenuItem
                    v-for="child in option.children"
                    :key="child.value"
                    @select.prevent="emit('toggle', { groupKey: group.key, value: child.value })"
                  >
                    <span
                      v-if="child.dotClass"
                      class="size-2 shrink-0 rounded-full"
                      :class="child.dotClass"
                    />
                    <span class="truncate">{{ child.label }}</span>
                    <Check
                      v-if="group.values.includes(child.value)"
                      class="ml-auto size-4 text-foreground"
                    />
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>

            <DropdownMenuItem
              v-else
              @select.prevent="emit('toggle', { groupKey: group.key, value: option.value })"
            >
              <span
                v-if="option.dotClass"
                class="size-2 shrink-0 rounded-full"
                :class="option.dotClass"
              />
              <span class="truncate">{{ option.label }}</span>
              <Check
                v-if="group.values.includes(option.value)"
                class="ml-auto size-4 text-foreground"
              />
            </DropdownMenuItem>
          </template>
        </template>
      </template>

      <template v-if="totalActiveCount > 0">
        <DropdownMenuSeparator />
        <DropdownMenuItem
          class="text-muted-foreground"
          @select="emit('reset')"
        >
          <RotateCcw />
          Filter zurücksetzen
        </DropdownMenuItem>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
