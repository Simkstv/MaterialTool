<script setup lang="ts">
import AppSidebar from '@/components/ui/AppSidebar.vue'

import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
</script>

<template>
  <SidebarProvider>
    <AppSidebar />

    <SidebarInset>
      <header class="flex h-16 shrink-0 items-center gap-2
                     transition-[width,height] ease-linear
                     group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">

        <div class="flex items-center gap-2 px-4">
          <SidebarTrigger class="-ml-1" />
        </div>

      </header>

      <main class="flex flex-1 flex-col gap-4 p-4 pt-0">
        <slot />
      </main>

    </SidebarInset>
  </SidebarProvider>
</template>