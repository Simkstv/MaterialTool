<script setup lang="ts">
import { Building2, Database, Shield, Users } from '@lucide/vue'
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
  {
    title: 'Rollenverwaltung',
    description: 'Individuelle Rollen erstellen, bearbeiten, löschen und Mitgliedern zuweisen.',
    path: '/admin/Roles',
    icon: Shield,
  },
  {
    title: 'Stammdaten',
    description: 'Lagerorte, Materialvorlagen und benutzerdefinierte Zutaten verwalten.',
    path: '/stammdata',
    icon: Database,
  },
  {
    title: 'Änderungsprotokoll',
    description: 'Protokollierte Änderungen innerhalb deiner Organisation nachvollziehen.',
    path: '/admin/AuditLog',
    icon: Shield,
  },
] as const
</script>

<template>
  <PageHeader title="Stammesverwaltung" :meta="activeOrganization?.name ?? 'Keine Organisation ausgewählt'">
    <AdministrationSections :sections="sections" />
  </PageHeader>
</template>
