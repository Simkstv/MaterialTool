import type { InjectionKey, Ref } from 'vue'

export const TABS_INDICATOR_READY_KEY: InjectionKey<Ref<boolean>> = Symbol('tabs-indicator-ready')
