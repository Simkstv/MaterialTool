<script setup lang="ts">
import MaterialGroupsView from '@/components/material/MaterialGroupsView.vue'
import LiveMaterialGroupsView from '@/components/material/LiveMaterialGroupsView.vue'
import { useCurrentUser } from '@/composables/useCurrentUser'

const { frontendOnly } = useCurrentUser()
</script>

<template>
  <MaterialGroupsView v-if="frontendOnly" />
  <LiveMaterialGroupsView v-else />
</template>
