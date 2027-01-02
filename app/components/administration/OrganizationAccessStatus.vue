<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { Button } from '@/components/ui/button'
import { formatRemainingTime } from '@/lib/organizationAccess'
import { cn } from '@/lib/utils'

/** Restzeit einer laufenden Freigabe. Ohne Freigabe, also auch für Mitglieder, bleibt die Anzeige leer. */
const props = defineProps<{ organizationId: string; ending: boolean; class?: HTMLAttributes['class'] }>()
const emit = defineEmits<{ end: [] }>()
const { remainingSeconds } = useOrganizationAccess()
const seconds = computed(() => remainingSeconds(props.organizationId))
</script>

<template>
  <div v-if="seconds > 0" :class="cn('flex items-center gap-3', props.class)">
    <span class="text-sm text-muted-foreground">{{ formatRemainingTime(seconds) }}</span>
    <slot />
    <Button size="sm" variant="outline" :disabled="ending" @click="emit('end')">
      {{ ending ? 'Wird beendet ...' : 'Zugriff beenden' }}
    </Button>
  </div>
</template>
