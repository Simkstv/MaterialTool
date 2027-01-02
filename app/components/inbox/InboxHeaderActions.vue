<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ListTodo } from '@lucide/vue'
import { NuxtLink } from '#components'
import InboxDrawer from '@/components/inbox/InboxDrawer.vue'
import NewsBellIcon from '@/components/inbox/NewsBellIcon.vue'
import NewsList from '@/components/inbox/NewsList.vue'
import TasksDrawer from '@/components/inbox/TasksDrawer.vue'
import { Button } from '@/components/ui/button'
import { useActionTasks } from '@/composables/useActionTasks'
import { useNews } from '@/composables/useNews'

const { state: news, reload, open: openNews, close: closeNews, dismiss } = useNews()

const isNewsOpen = ref(false)
watch(isNewsOpen, isOpen => isOpen ? openNews() : closeNews())

const bellLabel = computed(() => news.value.hasUnseen ? 'Neuigkeiten, es gibt Neues' : 'Neuigkeiten')

const { dueNowCount } = useActionTasks()
const isTasksOpen = ref(false)
</script>

<template>
  <div class="flex items-center gap-2">
    <!-- Aufgaben: mobil in der unteren Navigation -->
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      class="relative hidden md:inline-flex"
      :aria-label="dueNowCount ? `Aufgaben, ${dueNowCount} offen` : 'Aufgaben'"
      @click="isTasksOpen = true"
    >
      <ListTodo class="size-[18px]" />
      <span
        v-if="dueNowCount"
        class="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-semibold leading-none tabular-nums text-background"
        aria-hidden="true"
      >
        {{ dueNowCount > 99 ? '99+' : dueNowCount }}
      </span>
    </Button>
    <TasksDrawer v-model:open="isTasksOpen" />

    <!-- Neuigkeiten: mobil eine eigene Seite, auf dem Desktop ein Drawer -->
    <Button as-child variant="ghost" size="icon" class="size-11 rounded-xl md:hidden">
      <NuxtLink to="/news" :aria-label="bellLabel">
        <NewsBellIcon :has-unseen="news.hasUnseen" />
      </NuxtLink>
    </Button>
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      class="hidden md:inline-flex"
      :aria-label="bellLabel"
      @click="isNewsOpen = true"
    >
      <NewsBellIcon :has-unseen="news.hasUnseen" />
    </Button>

    <InboxDrawer
      v-model:open="isNewsOpen"
      title="Neuigkeiten"
      description="Was dich betrifft und was in deinen Aktionen und im Stamm passiert ist."
    >
      <NewsList
        :state="news"
        variant="desktop"
        @retry="reload"
        @dismiss="dismiss"
        @navigate="isNewsOpen = false"
      />
    </InboxDrawer>
  </div>
</template>
