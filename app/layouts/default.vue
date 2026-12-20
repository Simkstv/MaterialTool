<script setup lang="ts">
import AppSidebar from '@/components/layout/AppSidebar.vue'
import AppHeader from '@/components/layout/AppHeader.vue'

import {
  SidebarInset,
  SidebarProvider,
} from '@/components/ui/sidebar'
</script>

<template>
  <SidebarProvider class="h-svh overflow-hidden">
    <AppSidebar />

    <SidebarInset class="min-h-0 min-w-0 overflow-hidden">
      <AppHeader class="md:hidden" />

      <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <slot />
        <!-- ! Platz für den Inhalt -->
      </div>
    </SidebarInset>
  </SidebarProvider>
</template>