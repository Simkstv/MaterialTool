<script setup lang="ts">
import { computed, type Component } from 'vue'
import { ArrowRight } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/components/ui/card'

const props = defineProps<{
  sections: readonly {
    title: string
    description: string
    path: string
    icon: Component
  }[]
}>()

const { canAccessRoute } = usePermissions()
const visibleSections = computed(() => props.sections.filter(section => canAccessRoute(section.path)))
</script>

<template>
  <div class="flex flex-col gap-4 py-4">
    <h2 class="text-sm font-medium text-muted-foreground">
      Verwaltungsbereiche
    </h2>
    <div v-if="visibleSections.length" class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Card v-for="section in visibleSections" :key="section.path" variant="tonal">
        <CardHeader>
          <div class="mb-2 flex size-10 items-center justify-center rounded-lg bg-background">
            <component :is="section.icon" class="size-5" aria-hidden="true" />
          </div>
          <CardTitle>{{ section.title }}</CardTitle>
          <CardDescription>{{ section.description }}</CardDescription>
        </CardHeader>
        <CardContent class="mt-auto">
          <Button as-child variant="outline">
            <NuxtLink :to="section.path">
              Bereich öffnen <ArrowRight class="size-4" aria-hidden="true" />
            </NuxtLink>
          </Button>
        </CardContent>
      </Card>
    </div>
    <p v-else class="text-sm text-muted-foreground" role="status">
      Für dein Konto sind keine Verwaltungsbereiche freigegeben.
    </p>
  </div>
</template>
