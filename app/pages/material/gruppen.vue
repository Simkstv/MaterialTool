<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import LiveMaterialGroupsView from '@/components/material/LiveMaterialGroupsView.vue'
import { useCurrentUser } from '@/composables/useCurrentUser'

const { frontendOnly } = useCurrentUser()
const DemoMaterialGroupsView = import.meta.dev && frontendOnly
  ? defineAsyncComponent(() => import('@/components/material/MaterialGroupsView.vue'))
  : null
</script>

<template>
  <component
    :is="DemoMaterialGroupsView"
    v-if="DemoMaterialGroupsView"
  />
  <LiveMaterialGroupsView v-else />
</template>
