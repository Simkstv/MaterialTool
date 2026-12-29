<script setup lang="ts">
import { computed } from 'vue'
import { ArrowRight, Building2, Settings, Users } from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import { Button } from '@/components/ui/button'
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/components/ui/card'

const { canAccessRoute } = usePermissions()

const sections = [
  {
    title: 'Benutzerverwaltung',
    description: 'Benutzerkonten anlegen, Plattformadministratoren verwalten und Konten sperren oder löschen.',
    path: '/toolverwaltung/UserAdministration',
    icon: Users,
  },
  {
    title: 'Organisationsverwaltung',
    description: 'Verfügbare Stämme ansehen und ihre Mitglieder sowie Organisationsadministratoren verwalten.',
    path: '/toolverwaltung/StammAdministration',
    icon: Building2,
  },
  {
    title: 'Tool-Verwaltung',
    description: 'Systeminformationen und die Erreichbarkeit der Backend-API überprüfen.',
    path: '/toolverwaltung/ToolAdministration',
    icon: Settings,
  },
] as const

const visibleSections = computed(() =>
  sections.filter(section => canAccessRoute(section.path)),
)
</script>

<template>
  <PageHeader
    title="Administration"
    meta="Verwalte VatiPlani, Organisationen und Benutzerkonten."
  >
    <div class="flex flex-col gap-4 py-4">
      <h2 class="text-sm font-medium text-muted-foreground">
        Verwaltungsbereiche
      </h2>
      <div v-if="visibleSections.length" class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card v-for="section in visibleSections" :key="section.path" variant="tonal">
          <CardHeader>
            <div class="mb-2 flex size-10 items-center justify-center rounded-lg bg-background">
              <component :is="section.icon" class="size-5" aria-hidden="true" />
            </div>
            <CardTitle>{{ section.title }}</CardTitle>
            <CardDescription>{{ section.description }}</CardDescription>
          </CardHeader>
          <CardContent class="mt-auto">
            <Button as-child variant="outline">
              <NuxtLink :to="section.path">
                Bereich öffnen <ArrowRight class="size-4" aria-hidden="true" />
              </NuxtLink>
            </Button>
          </CardContent>
        </Card>
      </div>
      <p v-else class="text-sm text-muted-foreground" role="status">
        Für dein Konto sind keine Verwaltungsbereiche freigegeben.
      </p>
    </div>
  </PageHeader>
</template>
