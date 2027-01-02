<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check } from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import ActionTaskList from '@/components/aktionen/ActionTaskList.vue'
import ActionTaskSuccessCard from '@/components/aktionen/ActionTaskSuccessCard.vue'
import InboxDrawer from '@/components/inbox/InboxDrawer.vue'
import ProgressRing from '@/components/inbox/ProgressRing.vue'
import TaskCount from '@/components/inbox/TaskCount.vue'
import { Button } from '@/components/ui/button'
import { useActionReading } from '@/composables/useActionReading'
import { useActionTaskList } from '@/composables/useActionTaskList'

/** Stand der Aufgaben als Button im Kopf der Aktion; öffnet die ganze Liste. */
const { counts, success, dismissSuccess } = useActionTaskList()
const { isReadOnly } = useActionReading()
const isMobile = useMediaQuery('(max-width: 767px)')
const open = ref(false)
const isDone = computed(() => counts.value.done === counts.value.total)
const label = computed(() => `Aufgaben, ${counts.value.done} von ${counts.value.total} erledigt`)
</script>

<template>
  <template v-if="counts.total > 0">
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      data-task-count
      class="md:hidden"
      aria-haspopup="dialog"
      :aria-label="label"
      @click="open = true"
    >
      <span v-if="isDone" class="flex size-7 items-center justify-center rounded-full bg-brand-mint-solid text-background" aria-hidden="true">
        <Check class="size-4" />
      </span>
      <ProgressRing v-else size="compact" :current="counts.done" :total="counts.total">
        <Check class="size-3.5 text-muted-foreground" />
      </ProgressRing>
    </Button>
    <Button
      v-if="!isReadOnly"
      type="button"
      variant="outline"
      size="sm"
      data-task-count
      class="hidden md:inline-flex"
      aria-haspopup="dialog"
      :aria-label="label"
      @click="open = true"
    >
      <ProgressRing size="xs" :current="counts.done" :total="counts.total" />
      Aufgaben
      <span class="tabular-nums text-muted-foreground">{{ counts.done }}/{{ counts.total }}</span>
    </Button>

    <InboxDrawer
      v-model:open="open"
      title="Aufgaben"
      description="Aufgaben dieser Aktion."
      mobile-title-align="start"
    >
      <template #actions>
        <TaskCount :done="counts.done" :total="counts.total" />
      </template>
      <div class="flex flex-col gap-4">
        <ActionTaskSuccessCard v-if="success" :key="success.key" :title="success.title" @dismiss="dismissSuccess(success.key)" />
        <ActionTaskList :variant="isMobile ? 'mobile' : 'desktop'" @navigate="open = false" />
      </div>
    </InboxDrawer>
  </template>
</template>
