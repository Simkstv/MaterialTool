<script setup lang="ts">
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import { Building2, Check, PanelLeftClose, PanelLeftOpen } from '@lucide/vue'

import { getOrganizationLogo } from '@/lib/commonVariables'
import { HOME_ROUTE } from '@/lib/homePath'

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
const { user, organizations, activeOrganization, selectOrganization, fetchUser } = useCurrentUser()
const router = useRouter()
const switchingOrganization = ref(false)
const activeOrganizationLogo = computed(() => getOrganizationLogo(activeOrganization.value?.logoKey))

// The profile belongs to the account and shows no organization data. It is open
// to every account, so leaving the old organization never ends in a 403.
const NEUTRAL_PATH = '/user'

async function changeOrganization(id: string) {
  if (switchingOrganization.value || id === activeOrganization.value?.id) return
  if (!organizations.value.some(org => org.id === id)) return

  const accountId = user.value.id
  switchingOrganization.value = true
  try {
    // Leave the previous organization's page before applying its replacement.
    // The global route middleware revalidates the account on navigation.
    if (router.currentRoute.value.path !== NEUTRAL_PATH) {
      const failure = await router.replace(NEUTRAL_PATH)
      if (failure || router.currentRoute.value.path !== NEUTRAL_PATH) return
    } else if (!await fetchUser()) {
      await router.replace('/auth/login')
      return
    }

    // The membership or signed-in account may have changed during the request.
    if (user.value.id !== accountId || !selectOrganization(id)) {
      toast.error('Diese Organisation ist für dein Konto nicht mehr verfügbar.')
      return
    }
    await router.replace(HOME_ROUTE)
  } catch {
    toast.error('Die Organisation konnte nicht gewechselt werden.')
  } finally {
    switchingOrganization.value = false
  }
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
              :tooltip="activeOrganization?.name ?? 'Keine Organisation'"
              class="h-10 min-w-0 flex-1 gap-2.5 rounded-lg px-1.5 hover:bg-muted/70 data-[state=open]:bg-muted/70 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0!"
              title="Stamm wechseln"
              :disabled="switchingOrganization"
            >
              <div
                class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/40 bg-background"
              >
                <img
                  v-if="activeOrganizationLogo"
                  :src="activeOrganizationLogo"
                  alt=""
                  class="size-full object-cover"
                />
                <Building2 v-else class="size-4 text-muted-foreground" aria-hidden="true" />
              </div>

              <div
                class="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden"
              >
                <span class="truncate text-sm font-semibold text-foreground">
                  {{ activeOrganization?.name ?? 'Keine Organisation' }}
                </span>
                <span class="truncate text-xs text-muted-foreground">
                  {{ activeOrganization ? (activeOrganization.description || 'Organisation') : 'Kein Stamm zugeordnet' }}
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
            <DropdownMenuLabel v-if="!organizations.length" class="text-sm font-normal text-muted-foreground">
              Keine aktive Organisation zugeordnet.
            </DropdownMenuLabel>

            <DropdownMenuItem
              v-for="org in organizations"
              :key="org.id"
              class="gap-2.5 p-2"
              :disabled="switchingOrganization"
              @select="changeOrganization(org.id)"
            >
              <div
                class="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/40 bg-background"
              >
                <img
                  v-if="getOrganizationLogo(org.logoKey)"
                  :src="getOrganizationLogo(org.logoKey) ?? undefined"
                  alt=""
                  class="size-full object-cover"
                />
                <Building2 v-else class="size-4 text-muted-foreground" aria-hidden="true" />
              </div>

              <div class="grid min-w-0 flex-1 leading-tight">
                <span class="truncate text-sm font-medium text-foreground">
                  {{ org.name }}
                </span>
                <span class="truncate text-xs text-muted-foreground">
                  {{ org.description || 'Organisation' }}
                </span>
              </div>

              <Check
                v-if="org.id === activeOrganization?.id"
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
