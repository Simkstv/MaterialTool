<script setup lang="ts">
import { Building2, Users } from '@lucide/vue'
import AdministrationSections from '@/components/common/AdministrationSections.vue'
import PageHeader from '@/components/common/PageHeader.vue'

const { activeOrganization } = useCurrentUser()

const sections = [
  {
    title: 'Organisationsübersicht',
    description: 'Stammdaten und freigeschaltete Module deiner aktiven Organisation ansehen.',
    path: '/admin/OrganisationsManagement',
    icon: Building2,
  },
  {
    title: 'Benutzerverwaltung',
    description: 'Mitglieder verwalten und Organisationsadministratorrechte zuweisen.',
    path: '/admin/UserManagement',
    icon: Users,
  },
] as const
</script>

<template>
  <PageHeader title="Stammesverwaltung" :meta="activeOrganization?.name ?? 'Keine Organisation ausgewählt'">
    <AdministrationSections :sections="sections" />
  </PageHeader>
</template>
