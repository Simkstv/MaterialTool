<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { platformOrganizationPath } from '@/lib/administrationTabs'
import { organizationModules } from '@/lib/organizationModules'

const { activeOrganization } = useCurrentUser()
const { canAccessRoute } = usePermissions()
</script>

<template>
  <div class="flex flex-col gap-4 py-4">
    <template v-if="activeOrganization">
      <Card variant="tonal">
        <CardHeader><CardTitle>Organisation</CardTitle></CardHeader>
        <CardContent>
          <dl class="grid gap-4 text-sm sm:grid-cols-2">
            <div><dt class="text-muted-foreground">Name</dt><dd class="break-words font-medium">{{ activeOrganization.name }}</dd></div>
            <div><dt class="text-muted-foreground">Organisationskennung</dt><dd class="break-all font-medium">{{ activeOrganization.slug }}</dd></div>
            <div class="sm:col-span-2"><dt class="text-muted-foreground">Beschreibung</dt><dd class="whitespace-pre-wrap break-words">{{ activeOrganization.description || 'Keine Beschreibung hinterlegt.' }}</dd></div>
          </dl>
        </CardContent>
      </Card>
      <Card variant="tonal">
        <CardHeader><CardTitle>Module</CardTitle></CardHeader>
        <CardContent>
          <ul class="divide-y divide-border">
            <li v-for="module in organizationModules" :key="module.key" class="flex items-center justify-between gap-3 py-3">
              <div class="flex min-w-0 items-center gap-2">
                <component :is="module.icon" class="size-4 shrink-0" aria-hidden="true" />
                <span class="text-sm">{{ module.title }}</span>
              </div>
              <Badge variant="secondary">{{ activeOrganization.modules?.[module.key] === true ? 'Aktiv' : activeOrganization.modules?.[module.key] === false ? 'Deaktiviert' : 'Unbekannt' }}</Badge>
            </li>
          </ul>
        </CardContent>
      </Card>
    </template>
    <p v-else class="text-sm text-muted-foreground" role="status">Wähle eine Organisation aus, um ihre Angaben und Module anzusehen.</p>
    <div v-if="activeOrganization && canAccessRoute(platformOrganizationPath(activeOrganization.id))">
      <Button variant="outline" as-child>
        <NuxtLink :to="platformOrganizationPath(activeOrganization.id)">In der Tool-Verwaltung bearbeiten <ArrowRight class="size-4" aria-hidden="true" /></NuxtLink>
      </Button>
    </div>
  </div>
</template>
