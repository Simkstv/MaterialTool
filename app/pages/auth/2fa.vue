<script setup lang="ts">
import AuthShell from '@/components/auth/AuthShell.vue'
import faForm from '@/components/auth/2faForm.vue'

definePageMeta({
  layout: 'auth',
})
</script>

<template>
  <AuthShell>
    <faForm />
  </AuthShell>
</template>