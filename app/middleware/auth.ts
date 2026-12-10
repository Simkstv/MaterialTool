export default defineNuxtRouteMiddleware(async (to) => {
  const requestFetch = useRequestFetch()

  let authenticated = false

  try {
    const response = await requestFetch<{
      authenticated: boolean
    }>('/api/auth/me')

    authenticated = response.authenticated === true
  } catch {
    authenticated = false
  }

  // Nicht angemeldet
  if (!authenticated && to.path !== '/login') {
    return navigateTo('/login')
  }

  // Bereits angemeldet
  if (authenticated && to.path === '/login') {
    return navigateTo('/dashboard')
  }
})