
<script setup lang="ts">
import { computed } from 'vue'

import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'

import {
  organizationModules,
} from '@/lib/organizationModules'

const {
  modules,
  activeModuleCount,
  totalModuleCount,
  setModuleEnabled,
} = useOrganizationModules()

const { hasPermission } = usePermissions()

const canEdit = computed(() =>
  hasPermission('Organization.edit', 'platform'),
)

const groups = computed(() => {
  return [...new Set(
    organizationModules.map(module => module.group),
  )].map(group => ({
    title: group,
    items: organizationModules.filter(
      module => module.group === group,
    ),
  }))
})
</script>

<template>
  <PageHeader
    title="Organisationsadministration"
    meta="Verwalte Organisationen und deren verfügbare Module."
  >
    <!-- Modulverwaltung -->
    <Card class="shadow-none">
      <CardHeader>
        <div class="flex items-start justify-between gap-4">

          <div class="flex flex-col gap-1">
            <CardTitle>
              Modulverwaltung
            </CardTitle>

            <CardDescription>
              Lege fest, welche Module für diese
              Organisation aktiviert sind.
            </CardDescription>
          </div>

          <Badge
            variant="secondary"
            class="shrink-0"
          >
            {{ activeModuleCount }} /
            {{ totalModuleCount }} aktiv
          </Badge>

        </div>
      </CardHeader>

      <CardContent class="flex flex-col gap-6">

        <!-- Modulgruppen -->
        <section
          v-for="group in groups"
          :key="group.title"
          class="flex flex-col gap-2"
        >
          <h3 class="text-sm font-medium leading-5 text-muted-foreground">
            {{ group.title }}
          </h3>

          <div class="rounded-lg border">

            <template
              v-for="(module, index) in group.items"
              :key="module.key"
            >
              <Separator v-if="index > 0" />

              <div class="flex items-center gap-3 p-4">

                <!-- Icon -->
                <div
                  class="flex size-10 shrink-0
                         items-center justify-center
                         rounded-lg bg-muted"
                >
                  <component
                    :is="module.icon"
                    class="size-5"
                  />
                </div>

                <!-- Modulbeschreibung -->
                <div class="flex min-w-0 flex-1 flex-col gap-1">
                  <span class="text-sm font-medium">
                    {{ module.title }}
                  </span>

                  <span class="text-xs text-muted-foreground">
                    {{ module.description }}
                  </span>
                </div>

                <!-- On / Off Switch -->
                <Switch
                  :model-value="modules[module.key]"
                  :disabled="!canEdit"
                  :aria-label="`${module.title} aktivieren`"
                  class="data-[state=checked]:bg-brand-mint-solid"
                  @update:model-value="
                    setModuleEnabled(module.key, $event)
                  "
                />

              </div>
            </template>

          </div>
        </section>

      </CardContent>
    </Card>
  </PageHeader>
</template>
