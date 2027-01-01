<script setup lang="ts">
import { ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import ActionTaskList from '@/components/aktionen/ActionTaskList.vue'
import InboxDrawer from '@/components/inbox/InboxDrawer.vue'
import TaskCount from '@/components/inbox/TaskCount.vue'
import { Button } from '@/components/ui/button'
import { useActionTaskList } from '@/composables/useActionTaskList'

/** Stand der Aufgaben als Button; öffnet die Liste neben dem aktuellen Tab. */
const { counts } = useActionTaskList()
const isMobile = useMediaQuery('(max-width: 767px)')
const open = ref(false)
</script>

<template>
  <template v-if="counts.total > 0">
    <Button
      type="button"
      variant="outline"
      size="sm"
      class="max-md:-mr-2 max-md:-ml-1 max-md:px-1"
      aria-haspopup="dialog"
      @click="open = true"
    >
      <TaskCount :done="counts.done" :total="counts.total" />
    </Button>

    <InboxDrawer
      v-model:open="open"
      title="Aufgaben"
      description="Aufgaben dieser Aktion."
    >
      <template #actions>
        <TaskCount :done="counts.done" :total="counts.total" />
      </template>
      <ActionTaskList :variant="isMobile ? 'mobile' : 'desktop'" @navigate="open = false" />
    </InboxDrawer>
  </template>
</template>
