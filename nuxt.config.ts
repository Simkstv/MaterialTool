import process from 'node:process'
import tailwindcss from '@tailwindcss/vite'

const frontendOnly =
  process.env.NODE_ENV === 'development' &&
  process.env.NUXT_PUBLIC_FRONTEND_ONLY === 'true'

export default defineNuxtConfig({
  css: ['@fontsource-variable/inter', '~/assets/css/tailwind.css'],

  app: {
    head: {
      htmlAttrs: {
        lang: 'de',
      },
      title: 'VatiPlani',
      meta: [
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
        },
        {
          name: 'description',
          content: 'Material-, Aktions- und Kochbuchplanung mit VatiPlani.',
        },
      ],
    },
  },

  compatibilityDate: '2025-01-01',

  vite: {
    plugins: [tailwindcss()],
  },

  modules: ['shadcn-nuxt'],

  shadcn: {
    prefix: 'Ui',
    componentDir: '@/components/ui',
  },

  // Runtime Configuration
  runtimeConfig: {
    public: {
      frontendOnly,
    },
  },

  // API Proxy
  routeRules: frontendOnly
    ? {}
    : {
        '/api/**': {
          proxy: 'http://127.0.0.1:5000/api/**',
        },
      },
})