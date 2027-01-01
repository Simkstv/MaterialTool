<script setup lang="ts">
import { ref } from 'vue'
import PageHeader from '@/components/common/PageHeader.vue'
import TaskList from '@/components/inbox/TaskList.vue'
import TaskProgress from '@/components/inbox/TaskProgress.vue'
import { TabsContent } from '@/components/ui/tabs'
import { ACTION_TASK_SCOPES, type ActionTaskScope } from '@/lib/actionTasks'

const scope = ref<ActionTaskScope>('mine')
</script>

<template>
  <PageHeader
    v-model="scope"
    title="Aufgaben"
    :tabs="[...ACTION_TASK_SCOPES]"
    sticky-tab-nav
    mobile-variant="tonal"
  >
    <template #actions>
      <!-- Der Kopf rückt Icon-Buttons an den Rand, die Zahl bleibt auf der Kante der Kacheln -->
      <TaskProgress :scope="scope" class="mr-1 md:mr-0" />
    </template>

    <TabsContent
      v-for="option in ACTION_TASK_SCOPES"
      :key="option.value"
      :value="option.value"
      class="m-0 -mx-1 flex-none pt-3 pb-4 md:-mr-4 md:-mb-4 md:ml-0 md:min-h-0 md:flex-1 md:overflow-y-auto md:pt-4 md:pr-4 md:scrollbar-subtle"
    >
      <TaskList :scope="option.value" variant="mobile" />
    </TabsContent>
  </PageHeader>
</template>
