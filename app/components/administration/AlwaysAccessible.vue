<script setup lang="ts">
/** Inhalt, der auch ohne Zugriff auf die Organisation sichtbar bleibt, zum Beispiel der Sicherheitshinweis. */
provideAlwaysAccessible()
</script>

<template>
  <slot />
</template>
