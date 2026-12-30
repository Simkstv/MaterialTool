<script setup lang="ts">
import { Lock } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import {
  organizationModules, type OrganizationModuleKey, type OrganizationModuleSettings,
} from '@/lib/organizationModules'

// Gemeinsame Modulliste für Tool-Verwaltung und Stammesverwaltung.
const props = withDefaults(defineProps<{
  settings: OrganizationModuleSettings
  /** true = gesperrt. Gesperrte Module werden als aus angezeigt. */
  locked?: OrganizationModuleSettings
  disabled?: boolean
}>(), { locked: undefined, disabled: false })
const emit = defineEmits<{ change: [key: OrganizationModuleKey, enabled: boolean] }>()

const groups = [...new Set(organizationModules.map(module => module.group))]
  .map(group => ({ title: group, items: organizationModules.filter(module => module.group === group) }))
</script>

<template>
  <div class="flex flex-col gap-4">
    <section v-for="group in groups" :key="group.title" class="flex flex-col gap-2">
      <h3 class="text-sm font-medium text-muted-foreground">{{ group.title }}</h3>
      <div class="rounded-lg border bg-background">
        <template v-for="(module, index) in group.items" :key="module.key">
          <Separator v-if="index > 0" />
          <div class="flex items-center gap-3 p-4">
            <div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
              <component :is="module.icon" class="size-5" aria-hidden="true" />
            </div>
            <div class="flex min-w-0 flex-1 flex-col gap-1">
              <span class="text-sm font-medium">{{ module.title }}</span>
              <span :id="`module-${module.key}-hint`" class="text-xs text-muted-foreground">
                {{ props.locked?.[module.key] ? 'Von der Tool-Verwaltung gesperrt' : module.description }}
              </span>
            </div>
            <Badge v-if="props.locked?.[module.key]" variant="secondary" size="sm">
              <Lock aria-hidden="true" /> Gesperrt
            </Badge>
            <Switch
              :model-value="props.settings[module.key] && !props.locked?.[module.key]"
              :disabled="props.disabled || props.locked?.[module.key]"
              :aria-label="`${module.title} aktivieren`"
              :aria-describedby="`module-${module.key}-hint`"
              @update:model-value="emit('change', module.key, $event)"
            />
          </div>
        </template>
      </div>
    </section>
  </div>
</template>
