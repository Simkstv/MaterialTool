<script setup lang="ts">
import { ref, watch } from 'vue'
import InboxDrawer from '@/components/inbox/InboxDrawer.vue'
import TaskList from '@/components/inbox/TaskList.vue'
import TaskProgress from '@/components/inbox/TaskProgress.vue'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useActionTasks } from '@/composables/useActionTasks'
import { ACTION_TASK_SCOPES, type ActionTaskScope } from '@/lib/actionTasks'

const open = defineModel<boolean>('open', { required: true })

const { refresh } = useActionTasks()
const scope = ref<ActionTaskScope>('mine')

watch(open, (isOpen) => {
  if (isOpen) void refresh()
})
</script>

<template>
  <Tabs v-model="scope" class="contents">
    <InboxDrawer
      v-model:open="open"
      title="Aufgaben"
      description="Aufgaben aus deinen Aktionen."
    >
      <template #actions>
        <TaskProgress :scope="scope" />
      </template>
      <template #toolbar>
        <TabsList variant="nav" aria-label="Aufgaben filtern">
          <TabsTrigger v-for="option in ACTION_TASK_SCOPES" :key="option.value" :value="option.value" variant="nav">
            {{ option.label }}
          </TabsTrigger>
        </TabsList>
      </template>

      <TabsContent v-for="option in ACTION_TASK_SCOPES" :key="option.value" :value="option.value">
        <TaskList :scope="option.value" variant="desktop" @navigate="open = false" />
      </TabsContent>
    </InboxDrawer>
  </Tabs>
</template>
