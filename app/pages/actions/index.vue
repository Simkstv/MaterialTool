<script setup lang="ts">
import {
  LayoutGrid,
  CalendarDays,
  CalendarRange,
  Package,
  UsersRound,
} from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import ActionPlaner from '@/components/aktionen/ActionPlaner.vue'

import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'

const activeTab = ref('overview')

const tabs = [
  {
    label: 'Übersicht',
    value: 'overview',
    icon: LayoutGrid,
  },
  {
    label: 'Planer',
    value: 'calendar',
    icon: CalendarDays,
  },
  {
    label: 'Materialliste',
    value: 'materiallist',
    icon: Package,
    // badge: 2,
  },
  {
    label: 'Helfende',
    value: 'helfende',
    icon: UsersRound,
  },
    {
    label: 'Teilnehmende',
    value: 'teilnehmer',
    icon: UsersRound,
  },
]
</script>

<template>
  <!-- TODO(backend): Platzhalter-Aktionsname und -Datum durch echte Aktionsdaten ersetzen -->
  <PageHeader
    v-model="activeTab"
    title="Sommerlager"
    :tabs="tabs"
  >

    <template #actions>
      <span class="flex items-center gap-1.5 text-sm text-muted-foreground">
        <CalendarRange class="size-4 shrink-0" />
        14.–27. Mai 2027
      </span>
      <Button
        variant="outline"
        size="sm"
      >
        Einstellungen
      </Button>
    </template>

    <!-- TODO(backend): Platzhalter-Inhalt für Übersicht durch echte Aktionsdaten ersetzen -->
    <!-- Übersicht -->
    <TabsContent value="overview" class="m-0 pt-4">
      <div>
        Aktionsübersicht
      </div>
    </TabsContent>

    <!-- Planer -->
    <TabsContent value="calendar" class="m-0 flex min-h-0 flex-1 flex-col pt-4">
      <ActionPlaner />
    </TabsContent>

    <!-- TODO(backend): Platzhalter-Inhalte für Materialliste, Helfende & Teilnehmende umsetzen -->
    <!-- Materialliste -->
    <TabsContent value="materiallist" class="m-0 pt-4">
      <div>
        Materialliste
      </div>
    </TabsContent>

    <!-- Helfende -->
    <TabsContent value="helfende" class="m-0 pt-4">
      <div>
        Helfende
      </div>
    </TabsContent>

    <!-- Teilnehmer -->
    <TabsContent value="teilnehmer" class="m-0 pt-4">
      <div>
        Teilnehmer
      </div>
    </TabsContent>

  </PageHeader>
</template>