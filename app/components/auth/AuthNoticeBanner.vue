<script setup lang="ts">
import { Megaphone } from '@lucide/vue'
import { Alert, AlertDescription } from '@/components/ui/alert'

// Öffentlicher Hinweis aus der Tool-Verwaltung. Gehört als erstes Element in
// eine Card mit overflow-hidden und schließt oben bündig mit ihr ab.
defineProps<{
  notice?: string
}>()
</script>

<template>
  <Alert v-if="notice" variant="banner" role="status" class="-mt-6">
    <Megaphone aria-hidden="true" />
    <AlertDescription class="min-w-0 wrap-anywhere">{{ notice }}</AlertDescription>
  </Alert>
</template>
