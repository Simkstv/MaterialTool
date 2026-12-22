<script setup lang="ts">
import { ChevronLeft, PanelLeftClose, PanelLeftOpen } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'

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

const props = withDefaults(
  defineProps<{
    showBack?: boolean
    backLabel?: string
    backTo?: string
  }>(),
  {
    showBack: false,
    backLabel: 'Zurück',
    backTo: undefined,
  },
)

const route = useRoute()
const router = useRouter()
const { open } = useSidebar()

const header = computed<HeaderConfig>(() => {
  return (route.meta.header as HeaderConfig | undefined) ?? {}
})

const breadcrumbs = computed(() => {
  return header.value.breadcrumbs ?? []
})

const backTarget = computed(() => header.value.back?.to ?? props.backTo)
const backText = computed(() => header.value.back?.label ?? props.backLabel)
</script>

<template>
  <header
    class="flex min-h-11 w-full shrink-0 items-center gap-1.5 border-b border-border bg-background px-4 py-1 md:h-[42px] md:min-h-0 md:py-1.5"
  >
    <!-- Sidebar Trigger -->
    <SidebarTrigger>
      <PanelLeftClose v-if="open" />
      <PanelLeftOpen v-else />
    </SidebarTrigger>

    <Separator
      v-if="props.showBack || breadcrumbs.length"
      orientation="vertical"
    />

    <!-- Back Navigation -->
    <template v-if="props.showBack">
      <Button
        v-if="backTarget"
        as-child
        variant="ghost"
        size="xs"
      >
        <NuxtLink :to="backTarget">
          <ChevronLeft />
          {{ backText }}
        </NuxtLink>
      </Button>

      <Button
        v-else
        type="button"
        variant="ghost"
        size="xs"
        @click="router.back()"
      >
        <ChevronLeft />
        {{ backText }}
      </Button>
    </template>

    <!-- Breadcrumbs -->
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
