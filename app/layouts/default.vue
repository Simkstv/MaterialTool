<script setup lang="ts">
import AppSidebar from '@/components/layout/AppSidebar.vue'
import AppHeader from '@/components/layout/AppHeader.vue'

import {
  SidebarInset,
  SidebarProvider,
} from '@/components/ui/sidebar'
</script>

<template>
  <SidebarProvider>
    <AppSidebar />

    <SidebarInset class="min-w-0">
      <AppHeader />

      <div class="flex min-w-0 flex-1 flex-col gap-6 p-6">
        <slot />
        <!-- ! Platz für den Inhalt -->
      </div>
    </SidebarInset>
  </SidebarProvider>
</template>