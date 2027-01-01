<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import MaterialIssueList from '@/components/inbox/MaterialIssueList.vue'
import TaskList from '@/components/inbox/TaskList.vue'
import { TabsContent } from '@/components/ui/tabs'
import { useTaskViews } from '@/composables/useTaskViews'

const { view, views } = useTaskViews()
</script>

<template>
  <PageHeader
    v-model="view"
    title="Aufgaben"
    :tabs="views"
    sticky-tab-nav
    mobile-variant="tonal"
  >
    <TabsContent
      v-for="option in views"
      :key="option.value"
      :value="option.value"
      class="m-0 -mx-1 flex-none pt-3 pb-4 md:-mr-4 md:-mb-4 md:ml-0 md:min-h-0 md:flex-1 md:overflow-y-auto md:pt-4 md:pr-4 md:scrollbar-subtle"
    >
      <MaterialIssueList v-if="option.value === 'material'" variant="mobile" />
      <TaskList v-else :scope="option.value" variant="mobile" />
    </TabsContent>
  </PageHeader>
</template>
