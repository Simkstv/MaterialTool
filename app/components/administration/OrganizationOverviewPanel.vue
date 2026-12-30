<script setup lang="ts">
import { ArrowRight } from '@lucide/vue'
import OrganizationModulesPanel from '@/components/administration/OrganizationModulesPanel.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

const { activeOrganization, user } = useCurrentUser()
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
      <OrganizationModulesPanel :key="activeOrganization.id" :organization-id="activeOrganization.id" />
    </template>
    <p v-else class="text-sm text-muted-foreground" role="status">Wähle eine Organisation aus, um ihre Angaben und Module anzusehen.</p>
    <div v-if="user.platformRoles.includes('PlatformAdmin') && canAccessRoute('/toolverwaltung/StammAdministration')">
      <Button variant="outline" as-child>
        <NuxtLink to="/toolverwaltung/StammAdministration">Organisationen bearbeiten <ArrowRight class="size-4" aria-hidden="true" /></NuxtLink>
      </Button>
    </div>
  </div>
</template>
