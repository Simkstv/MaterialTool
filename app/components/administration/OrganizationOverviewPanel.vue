<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import OrganizationDetailsForm from '@/components/administration/OrganizationDetailsForm.vue'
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
      <OrganizationDetailsForm
        :key="activeOrganization.id" scope="organization" :editable="canAccessRoute('/admin/OrganizationDetails')"
        :organization="{ ...activeOrganization, description: activeOrganization.description || null, logoKey: activeOrganization.logoKey ?? null }"
      />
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
