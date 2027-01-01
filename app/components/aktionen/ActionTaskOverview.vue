<script setup lang="ts">
import ActionTaskList from '@/components/aktionen/ActionTaskList.vue'
import ActionTaskSuccessCard from '@/components/aktionen/ActionTaskSuccessCard.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import TaskCount from '@/components/inbox/TaskCount.vue'
import { useActionTaskList } from '@/composables/useActionTaskList'

/** Aufgaben in der Übersicht einer Aktion, darüber die Erfolgsmeldung */
const props = defineProps<{
  variant: InboxVariant
}>()

const { counts, success, dismissSuccess } = useActionTaskList()
</script>

<template>
  <ActionTaskSuccessCard
    v-if="success"
    :key="success.key"
    :title="success.title"
    @dismiss="dismissSuccess(success.key)"
  />
  <section class="flex flex-col gap-4">
    <div class="flex min-h-8 items-center justify-between gap-2 pr-1">
      <h2 class="text-sm font-medium leading-5 text-foreground">
        Aufgaben
      </h2>
      <TaskCount v-if="counts.total > 0" :done="counts.done" :total="counts.total" />
    </div>
    <ActionTaskList :variant="props.variant" />
  </section>
</template>
