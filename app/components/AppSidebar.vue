
<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import { SidebarTrigger } from '@/components/ui/sidebar'

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'

interface BreadcrumbEntry {
  label: string
  to?: string
}

interface HeaderConfig {
  back?: {
    label: string
    to: string
  }
  breadcrumbs?: BreadcrumbEntry[]
}

const route = useRoute()

const header = computed(() => {
  return (route.meta.header as HeaderConfig | undefined) ?? {}
})

const breadcrumbs = computed(() => {
  return header.value.breadcrumbs ?? []
})
</script>

<template>
  <header
    class="flex min-h-14 w-full shrink-0 items-center
           gap-6 border-b border-border bg-background
           px-4 py-2"
  >

    <!-- Sidebar Trigger -->
    <SidebarTrigger
      class="size-9 shrink-0 rounded-lg border
             border-border bg-background shadow-xs"
    />

    <!-- Back Navigation -->
    <NuxtLink
      v-if="header.back"
      :to="header.back.to"
      class="flex shrink-0 items-center gap-2
             text-sm font-medium text-foreground
             transition-colors hover:text-muted-foreground"
    >
      <ArrowLeft class="size-4" />

      <span>
        {{ header.back.label }}
      </span>
    </NuxtLink>

    <!-- Breadcrumb Navigation -->
    <Breadcrumb v-if="breadcrumbs.length" class="min-w-0">
      <BreadcrumbList>

        <template
          v-for="(item, index) in breadcrumbs"
          :key="index"
        >
          <BreadcrumbItem>

            <BreadcrumbPage
              v-if="index === breadcrumbs.length - 1"
            >
              {{ item.label }}
            </BreadcrumbPage>

            <BreadcrumbLink
              v-else-if="item.to"
              as-child
            >
              <NuxtLink :to="item.to">
                {{ item.label }}
              </NuxtLink>
            </BreadcrumbLink>

            <span v-else>
              {{ item.label }}
            </span>

          </BreadcrumbItem>

          <BreadcrumbSeparator
            v-if="index < breadcrumbs.length - 1"
          />

        </template>

      </BreadcrumbList>
    </Breadcrumb>

  </header>
</template>
