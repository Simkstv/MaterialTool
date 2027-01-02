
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
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/icons/apple-touch-icon.png' },
      ],
      style: [
        {
          innerHTML: `@font-face{font-family:'Inter Variable';font-style:normal;font-display:swap;font-weight:100 900;src:url('/fonts/inter-latin-wght-normal.woff2') format('woff2-variations');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}@font-face{font-family:'Inter Variable Fallback';src:local('Arial');ascent-override:90.49%;descent-override:22.56%;line-gap-override:0%;size-adjust:107.06%;}`,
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
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-title', content: 'VatiPlani' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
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

  // Nuxt Modules
  modules: [
    'shadcn-nuxt',
    'nuxt-security',
  ],

  // Security Configuration
  security: {
    nonce: true,
    contentSecurityPolicyReportOnly: false,

    headers: {
      contentSecurityPolicy: {
        'default-src': ["'self'"],
        'script-src': ["'self'", "'nonce-{{nonce}}'"],
        'script-src-attr': ["'none'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
        'font-src': ["'self'", 'data:'],
        'connect-src': ["'self'", 'blob:'],
        'worker-src': ["'self'", 'blob:'],
        'frame-src': ["'self'", 'blob:'],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'frame-ancestors': ["'self'"],
        'form-action': ["'self'"],
      },

      // Other headers are managed by Nginx
      crossOriginResourcePolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginEmbedderPolicy: false,
      originAgentCluster: false,
      referrerPolicy: false,
      strictTransportSecurity: false,
      xContentTypeOptions: false,
      xDNSPrefetchControl: false,
      xDownloadOptions: false,
      xFrameOptions: false,
      xPermittedCrossDomainPolicies: false,
      xXSSProtection: false,
      permissionsPolicy: false,
    },

    // Managed by Nginx and ASP.NET Core
    requestSizeLimiter: false,
    rateLimiter: false,
    xssValidator: false,
    corsHandler: false,
    allowedMethodsRestricter: false,
    csrf: false,
    basicAuth: false,
    hidePoweredBy: false,

    // Additional module features
    removeLoggers: false,
    sri: false,
    ssg: false,
  },

  // Shadcn Configuration
  shadcn: {
    prefix: 'Ui',
    componentDir: '@/components/ui',
  },

  // Frühere Einzelseiten sind jetzt Tabs der Stammes- und Tool-Verwaltung
  routeRules: {
    '/stammdata': { redirect: '/admin?tab=stammdaten' },
    '/admin/OrganisationsManagement': { redirect: '/admin?tab=organisation' },
    '/admin/UserManagement': { redirect: '/admin?tab=mitglieder' },
    '/admin/AccountRequests': { redirect: '/admin?tab=mitglieder&bereich=anfragen' },
    '/admin/Roles': { redirect: '/admin?tab=rollen' },
    '/admin/AuditLog': { redirect: '/admin?tab=protokoll' },
    '/admin/AccessHistory': { redirect: '/admin?tab=zugriffe' },
    '/toolverwaltung/StammAdministration': { redirect: '/toolverwaltung?tab=organisationen' },
    '/toolverwaltung/UserAdministration': { redirect: '/toolverwaltung?tab=benutzer' },
    '/toolverwaltung/AccountRequests': { redirect: '/toolverwaltung?tab=anfragen&bereich=accounts' },
    '/toolverwaltung/OrganizationRequests': { redirect: '/toolverwaltung?tab=anfragen&bereich=organisationen' },
    '/toolverwaltung/ContentAdministration': { redirect: '/toolverwaltung?tab=inhalte' },
    '/toolverwaltung/ToolAdministration': { redirect: '/toolverwaltung?tab=system' },
    '/toolverwaltung/AuditLog': { redirect: '/toolverwaltung?tab=protokoll' },
  },

  // Runtime Configuration
  runtimeConfig: {
    apiProxyTarget:
      process.env.NUXT_API_PROXY_TARGET || 'http://127.0.0.1:5000',

    // Eigene Adressen, die der Link-Titel-Abruf nicht aufrufen darf
    // (NUXT_LINK_TITLE_BLOCKED_HOSTS, IPv4 und Domains durch Komma getrennt).
    linkTitleBlockedHosts: '',

    public: {
      frontendOnly,
    },
  },
})
