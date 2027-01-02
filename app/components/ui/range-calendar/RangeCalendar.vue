<script setup lang="ts">
import type { RangeCalendarRootEmits, RangeCalendarRootProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { reactiveOmit } from '@vueuse/core'
import {
  RangeCalendarCell,
  RangeCalendarCellTrigger,
  RangeCalendarGrid,
  RangeCalendarGridBody,
  RangeCalendarGridHead,
  RangeCalendarGridRow,
  RangeCalendarHeadCell,
  RangeCalendarHeader,
  RangeCalendarHeading,
  RangeCalendarNext,
  RangeCalendarPrev,
  RangeCalendarRoot,
  useForwardPropsEmits,
} from 'reka-ui'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<RangeCalendarRootProps & {
    class?: HTMLAttributes['class']
    /** touch: volle Breite mit großen Tippflächen */
    size?: 'default' | 'touch'
  }>(),
  {
    size: 'default',
    locale: 'de-DE',
    weekStartsOn: 1,
    fixedWeeks: true,
    weekdayFormat: 'short',
  },
)

const emits = defineEmits<RangeCalendarRootEmits>()

const delegatedProps = reactiveOmit(props, 'class', 'size')
const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <RangeCalendarRoot
    v-slot="{ grid, weekDays }"
    data-slot="range-calendar"
    :class="cn(props.size === 'default' && 'p-3', props.class)"
    v-bind="forwarded"
  >
    <RangeCalendarHeader :class="cn('relative flex w-full items-center justify-center', props.size === 'touch' ? 'h-12' : 'pt-1')">
      <RangeCalendarHeading :class="cn('font-medium text-foreground', props.size === 'touch' ? 'text-base' : 'text-sm')" />
      <RangeCalendarPrev
        aria-label="Vorheriger Monat"
        :class="cn(
          buttonVariants({ variant: props.size === 'touch' ? 'ghost' : 'outline' }),
          props.size === 'touch'
            ? 'absolute left-0 size-12 rounded-xl p-0'
            : 'absolute left-1 size-7 rounded-md bg-transparent p-0 opacity-70 hover:opacity-100 md:size-7',
        )"
      >
        <ChevronLeft class="size-4" />
      </RangeCalendarPrev>
      <RangeCalendarNext
        aria-label="Nächster Monat"
        :class="cn(
          buttonVariants({ variant: props.size === 'touch' ? 'ghost' : 'outline' }),
          props.size === 'touch'
            ? 'absolute right-0 size-12 rounded-xl p-0'
            : 'absolute right-1 size-7 rounded-md bg-transparent p-0 opacity-70 hover:opacity-100 md:size-7',
        )"
      >
        <ChevronRight class="size-4" />
      </RangeCalendarNext>
    </RangeCalendarHeader>

    <div :class="cn('flex flex-col gap-y-4 sm:flex-row sm:gap-x-4 sm:gap-y-0', props.size === 'default' && 'mt-4')">
      <RangeCalendarGrid
        v-for="month in grid"
        :key="month.value.toString()"
        class="w-full border-collapse space-x-1"
      >
        <RangeCalendarGridHead>
          <RangeCalendarGridRow class="flex">
            <RangeCalendarHeadCell
              v-for="day in weekDays"
              :key="day"
              :class="cn('rounded-md text-[0.75rem] font-normal text-muted-foreground', props.size === 'touch' ? 'flex-1' : 'w-8')"
            >
              {{ day.replace('.', '') }}
            </RangeCalendarHeadCell>
          </RangeCalendarGridRow>
        </RangeCalendarGridHead>
        <RangeCalendarGridBody class="mt-2 grid gap-y-1">
          <RangeCalendarGridRow
            v-for="(weekDates, index) in month.rows"
            :key="`weekDate-${index}`"
            class="flex w-full"
          >
            <RangeCalendarCell
              v-for="weekDate in weekDates"
              :key="weekDate.toString()"
              :date="weekDate"
              :class="cn(
                'relative p-0 text-center text-sm focus-within:relative focus-within:z-20 [&:has([data-selected])]:bg-accent [&:has([data-highlighted])]:bg-accent/70 first:[&:has([data-selected])]:rounded-l-md last:[&:has([data-selected])]:rounded-r-md [&:has([data-selected][data-selection-end])]:rounded-r-md [&:has([data-selected][data-selection-start])]:rounded-l-md [&:has([data-highlighted-start])]:rounded-l-md [&:has([data-highlighted-end])]:rounded-r-md [&:has([data-selected][data-outside-view])]:bg-accent/50',
                props.size === 'touch'
                  ? 'h-11 flex-1 [&:has([data-selected][data-selection-start])]:rounded-l-xl [&:has([data-selected][data-selection-end])]:rounded-r-xl [&:has([data-highlighted-start])]:rounded-l-xl [&:has([data-highlighted-end])]:rounded-r-xl'
                  : 'size-8',
                props.size === 'touch' && !props.modelValue?.end && '[&:has([data-selection-start])]:rounded-xl',
              )"
            >
              <RangeCalendarCellTrigger
                :day="weekDate"
                :month="month.value"
                :class="cn(
                  buttonVariants({ variant: 'ghost' }),
                  props.size === 'touch' ? 'h-11 w-full rounded-xl text-base' : 'size-8 rounded-md md:size-8',
                  'p-0 font-normal tabular-nums text-foreground data-[today]:bg-accent data-[today]:text-accent-foreground data-[selected]:opacity-100 data-[selection-start]:bg-primary data-[selection-start]:text-primary-foreground data-[selection-start]:hover:bg-primary data-[selection-start]:hover:text-primary-foreground data-[selection-start]:focus:bg-primary data-[selection-start]:focus:text-primary-foreground data-[selection-end]:bg-primary data-[selection-end]:text-primary-foreground data-[selection-end]:hover:bg-primary data-[selection-end]:hover:text-primary-foreground data-[selection-end]:focus:bg-primary data-[selection-end]:focus:text-primary-foreground data-[outside-view]:text-muted-foreground data-[outside-view]:opacity-50 data-[disabled]:text-muted-foreground data-[disabled]:opacity-50 data-[unavailable]:line-through data-[unavailable]:text-destructive-foreground',
                )"
              />
            </RangeCalendarCell>
          </RangeCalendarGridRow>
        </RangeCalendarGridBody>
      </RangeCalendarGrid>
    </div>
  </RangeCalendarRoot>
</template>
