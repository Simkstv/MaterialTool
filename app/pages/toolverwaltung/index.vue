<script setup lang="ts">
import { Building2, FileText, HousePlus, Settings, Shield, UserPlus, Users } from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import AdministrationSections from '@/components/common/AdministrationSections.vue'

const sections = [
  {
    title: 'Benutzerverwaltung',
    description: 'Benutzerkonten anlegen, Plattformadministratoren verwalten und Konten sperren oder löschen.',
    path: '/toolverwaltung/UserAdministration',
    icon: Users,
  },
  {
    title: 'Account-Anfragen',
    description: 'Anfragen für einen Account in einer bestehenden Organisation genehmigen oder ablehnen.',
    path: '/toolverwaltung/AccountRequests',
    icon: UserPlus,
  },
  {
    title: 'Organisationsanfragen',
    description: 'Angefragte neue Organisationen genehmigen, ablehnen oder die Anfrage löschen.',
    path: '/toolverwaltung/OrganizationRequests',
    icon: HousePlus,
  },
  {
    title: 'Organisationsverwaltung',
    description: 'Verfügbare Stämme ansehen und ihre Mitglieder sowie Organisationsadministratoren verwalten.',
    path: '/toolverwaltung/StammAdministration',
    icon: Building2,
  },
  {
    title: 'Tool-Verwaltung',
    description: 'Globale Registrierungseinstellungen speichern und die Erreichbarkeit der Backend-API überprüfen.',
    path: '/toolverwaltung/ToolAdministration',
    icon: Settings,
  },
  {
    title: 'Inhalte und Rechtstexte',
    description: 'Programmdaten, Datenschutzerklärung, Nutzungsbedingungen und Impressum bearbeiten.',
    path: '/toolverwaltung/ContentAdministration',
    icon: FileText,
  },
  {
    title: 'Änderungsprotokoll',
    description: 'Globale und organisationsbezogene Protokolleinträge einsehen und filtern.',
    path: '/toolverwaltung/AuditLog',
    icon: Shield,
  },
] as const

</script>

<template>
  <PageHeader
    title="Administration"
    meta="Verwalte VatiPlani, Organisationen und Benutzerkonten."
  >
    <AdministrationSections :sections="sections" />
  </PageHeader>
</template>
