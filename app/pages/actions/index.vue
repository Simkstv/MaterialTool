<script setup lang="ts">
import {
  LayoutGrid,
  CalendarDays,
  Plus,
  Package,
  UsersRound,
} from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import ActionCalendar from '@/components/aktionen/ActionCalendar.vue'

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
  <PageHeader
    v-model="activeTab"
    title="Aktionen"
    :tabs="tabs"
  >

    <template #actions>
      <Button @click="">
        Einstellungen
      </Button>
    </template>

    <!-- Übersicht -->
    <TabsContent value="overview" class="m-0 pt-4">
      <div>
        Aktionsübersicht
      </div>
    </TabsContent>

    <!-- Kalender -->
    <TabsContent value="calendar" class="m-0 pt-4">
      <template>
        <div class="flex min-w-0 flex-col gap-6">

          <h1 class="text-2xl font-bold">
            Aktionen
          </h1>

          <ActionCalendar />

        </div>
      </template>
    </TabsContent>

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