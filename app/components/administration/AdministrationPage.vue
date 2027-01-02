<script setup lang="ts">
import { computed } from 'vue'
import AdminNoticeGate from '@/components/administration/AdminNoticeGate.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  resolveAdministrationLocation,
  visibleAdministrationTabs,
  type AdministrationArea,
} from '@/lib/administrationTabs'

/** Gemeinsamer Aufbau von Stammes- und Tool-Verwaltung: Tabs, Bereiche und Adresse. */
const props = withDefaults(defineProps<{
  title: string
  area: AdministrationArea
  /** Zähler und Hinweise je Tab (`tab`) oder Bereich (`tab.bereich`). */
  badges?: Record<string, string | number | undefined>
  showBack?: boolean
  parentLabel?: string
  parentTo?: string
}>(), {
  badges: () => ({}),
  showBack: false,
  parentLabel: undefined,
  parentTo: undefined,
})

const route = useRoute()
const router = useRouter()
const { canAccessRoute, hasAllPermissions } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()

const visibleTabs = computed(() => visibleAdministrationTabs(props.area, section =>
  canAccessRoute(section.accessPath)
  && hasAllPermissions([...section.permissions ?? []])
  && (!section.module || isModuleEnabled(section.module))))
const headerTabs = computed(() => visibleTabs.value.map(({ value, label, icon }) =>
  ({ value, label, icon, badge: props.badges[value] })))

// The URL is the single source of truth. Tabs without access are never
// rendered, even when they are requested directly through the query.
const location = computed(() => resolveAdministrationLocation(visibleTabs.value, route.query, props.area.aliases))
const activeTab = computed<string>({
  get: () => location.value?.tab.value ?? '',
  // Other query values (e.g. organizationId) belong to the previous tab only.
  set: (tab) => { if (tab !== activeTab.value) void router.replace({ query: { tab } }) },
})
const activeSection = computed<string>({
  get: () => location.value?.section.value ?? '',
  set: (bereich) => {
    if (bereich !== activeSection.value) void router.replace({ query: { tab: activeTab.value, bereich } })
  },
})
</script>

<template>
  <PageHeader
    v-model="activeTab"
    :title="title"
    :tabs="headerTabs"
    tab-activation="manual"
    :show-back="showBack"
    :parent-label="parentLabel"
    :parent-to="parentTo"
    @back="parentTo && navigateTo(parentTo)"
  >
    <template v-if="$slots.meta" #meta>
      <slot name="meta" />
    </template>
    <template v-if="$slots.actions" #actions>
      <slot name="actions" />
    </template>

    <slot name="context" />

    <Tabs v-if="location && location.tab.sections.length > 1" v-model="activeSection" activation-mode="manual" class="min-w-0 shrink-0 pt-4">
      <div class="scrollbar-hidden -mx-5 overflow-x-auto px-5 md:mx-0 md:px-0">
        <TabsList :aria-label="`Bereiche: ${location.tab.label}`">
          <TabsTrigger v-for="section in location.tab.sections" :key="section.value" :value="section.value">
            {{ section.label }}
            <Badge v-if="badges[`${location.tab.value}.${section.value}`] !== undefined" size="sm">
              {{ badges[`${location.tab.value}.${section.value}`] }}
            </Badge>
          </TabsTrigger>
        </TabsList>
      </div>
    </Tabs>

    <AdminNoticeGate v-if="location">
      <slot :tab="location.tab.value" :section="location.section.value" />
    </AdminNoticeGate>
    <p v-else class="py-4 text-sm text-muted-foreground" role="status">
      Für dein Konto sind keine Verwaltungsbereiche freigegeben.
    </p>
  </PageHeader>
</template>
