import process from 'node:process'
import tailwindcss from '@tailwindcss/vite'

const frontendOnly =
  process.env.NODE_ENV === 'development' &&
  process.env.NUXT_PUBLIC_FRONTEND_ONLY === 'true'

export default defineNuxtConfig({
  css: ['~/assets/css/tailwind.css'],

  app: {
    head: {
      htmlAttrs: {
        lang: 'de',
      },
      title: 'VatiPlani',
      link: [
        {
          rel: 'preload',
          as: 'font',
          type: 'font/woff2',
          href: '/fonts/inter-latin-wght-normal.woff2',
          crossorigin: 'anonymous',
        },
      ],
      style: [
        {
          innerHTML: `@font-face{font-family:'Inter Variable';font-style:normal;font-display:swap;font-weight:100 900;src:url('/fonts/inter-latin-wght-normal.woff2') format('woff2-variations');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'Inter Variable Fallback';src:local('Arial');ascent-override:90.49%;descent-override:22.56%;line-gap-override:0%;size-adjust:107.06%;}`,
        },
      ],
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
    optimizeDeps: {
      exclude: ['pdfjs-dist'],
    },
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