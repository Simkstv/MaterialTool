<script setup lang="ts">
definePageMeta({
  layout: 'auth',
})

await navigateTo('/auth/login', {
  replace: true,
})
</script>

<template>
  <div />
</template>