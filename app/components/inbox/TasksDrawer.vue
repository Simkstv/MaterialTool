<script setup lang="ts">
import { watch } from 'vue'
import InboxDrawer from '@/components/inbox/InboxDrawer.vue'
import MaterialIssueList from '@/components/inbox/MaterialIssueList.vue'
import TaskList from '@/components/inbox/TaskList.vue'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useActionTasks } from '@/composables/useActionTasks'
import { useTaskViews } from '@/composables/useTaskViews'

const open = defineModel<boolean>('open', { required: true })

const { refresh } = useActionTasks()
const { view, views } = useTaskViews()

watch(open, (isOpen) => {
  if (isOpen) void refresh()
})
</script>

<template>
  <Tabs v-model="view" class="contents">
    <InboxDrawer
      v-model:open="open"
      title="Aufgaben"
      description="Aufgaben aus deinen Aktionen."
    >
      <template #toolbar>
        <TabsList variant="nav" aria-label="Aufgaben filtern">
          <TabsTrigger v-for="option in views" :key="option.value" :value="option.value" variant="nav">
            {{ option.label }}
          </TabsTrigger>
        </TabsList>
      </template>

      <TabsContent v-for="option in views" :key="option.value" :value="option.value">
        <MaterialIssueList v-if="option.value === 'material'" variant="desktop" @navigate="open = false" />
        <TaskList v-else :scope="option.value" variant="desktop" @navigate="open = false" />
      </TabsContent>
    </InboxDrawer>
  </Tabs>
</template>
