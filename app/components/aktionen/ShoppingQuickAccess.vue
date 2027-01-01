<script setup lang="ts">
import { computed, ref } from 'vue'
import { ShoppingCart } from '@lucide/vue'
import MobileFab from '@/components/common/MobileFab.vue'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import type { OpenShoppingGroup } from '@/lib/shoppingQuickAccess'

const props = defineProps<{
  /** Aktionen mit mindestens einer offenen Einkaufsliste */
  groups: OpenShoppingGroup[]
}>()

const pickerOpen = ref(false)

const singleList = computed(() => {
  const lists = props.groups.flatMap(group => group.lists)
  return lists.length === 1 ? lists[0] : undefined
})
</script>

<template>
  <MobileFab
    label="Einkaufen"
    size="extended"
    :to="singleList?.url"
    :aria-haspopup="singleList ? undefined : 'dialog'"
    @click="!singleList && (pickerOpen = true)"
  >
    <ShoppingCart aria-hidden="true" />
  </MobileFab>

  <MobileModal
    v-model:open="pickerOpen"
    title="Einkaufsliste wählen"
    description="Offene Einkaufslisten der laufenden Aktionen"
  >
    <div class="flex flex-col gap-5">
      <section
        v-for="group in props.groups"
        :key="group.actionId"
        :aria-label="group.title"
        class="flex flex-col gap-3"
      >
        <div
          v-if="props.groups.length > 1"
          class="flex items-baseline justify-between gap-2 text-[13px] leading-[18px] text-muted-foreground"
        >
          <h3 class="truncate font-medium">
            {{ group.title }}
          </h3>
          <span class="shrink-0 tabular-nums">{{ group.dateLabel }}</span>
        </div>
        <!-- Nicht beim Antippen schließen: das geht in der History zurück und bricht den Seitenwechsel ab -->
        <MobileListWrapper>
          <MobileListItem
            v-for="list in group.lists"
            :key="list.id"
            type="chevron"
            :label="list.label"
            :value="list.progressLabel"
            :to="list.url"
          />
        </MobileListWrapper>
      </section>
    </div>
  </MobileModal>
</template>
