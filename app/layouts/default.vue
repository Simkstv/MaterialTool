<script setup lang="ts">
import AppSidebar from '@/components/layout/AppSidebar.vue'
import MobileBottomNav from '@/components/navigation/MobileBottomNav.vue'

import {
  SidebarInset,
  SidebarProvider,
} from '@/components/ui/sidebar'
</script>

<template>
  <SidebarProvider class="h-svh overflow-hidden">
    <AppSidebar />

    <SidebarInset class="min-h-0 min-w-0 overflow-hidden">
      <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto px-5 pt-5 pb-28 md:gap-4 md:p-4">
        <slot />
        <!-- ! Platz für den Inhalt -->
      </div>
    </SidebarInset>

    <MobileBottomNav class="md:hidden" />
  </SidebarProvider>
</template>