<script setup lang="ts">
import {
  LayoutGrid,
  CalendarDays,
  CalendarRange,
  Package,
  Settings,
  ShoppingCart,
  UsersRound,
} from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import ActionPlaner from '@/components/aktionen/ActionPlaner.vue'
import ActionShoppingList from '@/components/aktionen/ActionShoppingList.vue'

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
    label: 'Einkaufsliste',
    value: 'shoppinglist',
    icon: ShoppingCart,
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
    <template #meta>
      <CalendarRange class="size-3.5 shrink-0" />
      <span>14.–27. Mai 2027</span>
    </template>

    <template #actions>
      <Button
        variant="outline"
        size="icon-sm"
        class="md:hidden"
        aria-label="Einstellungen"
      >
        <Settings class="size-4" />
      </Button>

      <Button
        variant="outline"
        size="sm"
        class="hidden md:inline-flex"
      >
        <Settings class="size-4" />
        Einstellungen
      </Button>
    </template>

    <!-- TODO(backend): Platzhalter-Inhalt für Übersicht durch echte Aktionsdaten ersetzen -->
    <!-- Übersicht -->
    <TabsContent value="overview" class="m-0 pt-5 md:pt-4">
      <div>
        Aktionsübersicht
      </div>
    </TabsContent>

    <!-- Planer -->
    <TabsContent value="calendar" class="m-0 flex min-h-0 flex-1 flex-col pt-0 md:pt-4">
      <ActionPlaner />
    </TabsContent>

    <!-- Einkaufsliste -->
    <TabsContent value="shoppinglist" class="m-0 flex min-h-0 flex-1 flex-col pt-5 md:pt-4">
      <ActionShoppingList @open-planer="activeTab = 'calendar'" />
    </TabsContent>

    <!-- TODO(backend): Platzhalter-Inhalte für Materialliste, Helfende & Teilnehmende umsetzen -->
    <!-- Materialliste -->
    <TabsContent value="materiallist" class="m-0 pt-5 md:pt-4">
      <div>
        Materialliste
      </div>
    </TabsContent>

    <!-- Helfende -->
    <TabsContent value="helfende" class="m-0 pt-5 md:pt-4">
      <div>
        Helfende
      </div>
    </TabsContent>

    <!-- Teilnehmer -->
    <TabsContent value="teilnehmer" class="m-0 pt-5 md:pt-4">
      <div>
        Teilnehmer
      </div>
    </TabsContent>

  </PageHeader>
</template>