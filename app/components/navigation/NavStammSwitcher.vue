<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, PanelLeftClose, PanelLeftOpen } from '@lucide/vue'

import { defaultOrganizations } from '@/lib/commonVariables'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'

const { isMobile, open } = useSidebar()

// TODO(backend): Aktiven Stamm und Liste der verfügbaren Stämme aus der API beziehen
const organizations = defaultOrganizations
const activeOrganizationId = ref<string>(organizations[0].id)

const activeOrganization = computed(() =>
  organizations.find(org => org.id === activeOrganizationId.value) ?? organizations[0],
)

function selectOrganization(id: string) {
  activeOrganizationId.value = id
}
</script>

<template>
  <SidebarMenu>
    <SidebarMenuItem>
      <div
        class="flex items-center gap-1.5 rounded-xl border border-sidebar-border/80 bg-background p-1.5 shadow-xs group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:shadow-none"
      >
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <SidebarMenuButton
              size="lg"
              :tooltip="activeOrganization.name"
              class="h-10 min-w-0 flex-1 gap-2.5 rounded-lg px-1.5 hover:bg-muted/70 data-[state=open]:bg-muted/70 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0!"
              aria-label="Stamm wechseln"
            >
              <div
                class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/40 bg-background"
              >
                <img
                  :src="activeOrganization.logo"
                  :alt="activeOrganization.name"
                  class="size-full object-cover"
                />
              </div>

              <div
                class="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden"
              >
                <span class="truncate text-sm font-semibold text-foreground">
                  {{ activeOrganization.name }}
                </span>
                <span class="truncate text-xs text-muted-foreground">
                  {{ activeOrganization.subtitle }}
                </span>
              </div>
            </SidebarMenuButton>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            class="min-w-56 rounded-lg"
            align="start"
            :side="isMobile ? 'bottom' : 'right'"
            :side-offset="8"
          >
            <DropdownMenuLabel class="text-xs font-medium text-muted-foreground">
              Stamm
            </DropdownMenuLabel>

            <DropdownMenuItem
              v-for="org in organizations"
              :key="org.id"
              class="gap-2.5 p-2"
              @select="selectOrganization(org.id)"
            >
              <div
                class="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/40 bg-background"
              >
                <img
                  :src="org.logo"
                  :alt="org.name"
                  class="size-full object-cover"
                />
              </div>

              <div class="grid min-w-0 flex-1 leading-tight">
                <span class="truncate text-sm font-medium text-foreground">
                  {{ org.name }}
                </span>
                <span class="truncate text-xs text-muted-foreground">
                  {{ org.subtitle }}
                </span>
              </div>

              <Check
                v-if="org.id === activeOrganization.id"
                class="size-4 shrink-0 text-foreground"
              />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <SidebarTrigger
          class="size-7 shrink-0 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground group-data-[collapsible=icon]:hidden"
          :aria-label="isMobile || open ? 'Sidebar einklappen' : 'Sidebar ausklappen'"
        >
          <PanelLeftClose v-if="isMobile || open" class="size-4" />
          <PanelLeftOpen v-else class="size-4" />
        </SidebarTrigger>
      </div>

      <div class="mt-2 hidden justify-center group-data-[collapsible=icon]:flex">
        <SidebarTrigger
          class="size-8 rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          aria-label="Sidebar ausklappen"
        >
          <PanelLeftOpen class="size-4" />
        </SidebarTrigger>
      </div>
    </SidebarMenuItem>
  </SidebarMenu>
</template>
