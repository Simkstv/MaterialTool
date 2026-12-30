<script setup lang="ts">
import type { LegalInline } from '@/lib/legalMarkup'

const props = defineProps<{ content: LegalInline[] }>()
const linkClass = 'font-medium underline underline-offset-4'
</script>

<template>
  <template v-for="(part, index) in props.content" :key="index">
    <br v-if="part.type === 'break'">
    <strong v-else-if="part.type === 'bold'">{{ part.text }}</strong>
    <template v-else-if="part.type === 'link'">
      <a v-if="part.external" :href="part.href" target="_blank" rel="noopener noreferrer" :class="linkClass">{{ part.text }}</a>
      <NuxtLink v-else :to="part.href" :class="linkClass">{{ part.text }}</NuxtLink>
    </template>
    <template v-else>{{ part.text }}</template>
  </template>
</template>
