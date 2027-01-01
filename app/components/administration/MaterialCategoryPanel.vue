<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { categories } from '@/components/material/materialConfig'
</script>

<template>
  <Card variant="tonal">
    <CardHeader><CardTitle>Materialkategorien</CardTitle></CardHeader>
    <CardContent class="flex flex-wrap gap-2">
      <Badge v-for="category in categories" :key="category.label" variant="secondary">{{ category.label }}</Badge>
      <p class="w-full text-sm text-muted-foreground">Diese Kategorien sind systemweit fest definiert und nicht veränderbar.</p>
    </CardContent>
  </Card>
</template>
