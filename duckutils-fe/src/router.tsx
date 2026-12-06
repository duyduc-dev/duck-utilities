import { createRouter, createRootRoute, createRoute, Outlet } from '@tanstack/react-router'
import Layout from './containers/Layout'
import HomePage from './pages/HomePage'

const rootRoute = createRootRoute({
  component: () => <Layout><Outlet /></Layout>,
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
})

const routeTree = rootRoute.addChildren([indexRoute])

export const router = createRouter({ routeTree })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}