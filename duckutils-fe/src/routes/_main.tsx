import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import Layout from '@/containers/Layout'
import { useCurrentUser } from '@/features/auth/queries'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/_main')({
  beforeLoad: ({ location }) => {
    if (!useAuthStore.getState().tokens) {
      throw redirect({
        to: '/login',
        search: location.href === '/' ? {} : { redirect: location.href },
        replace: true,
      })
    }
  },
  component: MainLayout,
})

function MainLayout() {
  // Checks the session on load, even where the sidebar (and its user menu) is not mounted.
  useCurrentUser()

  return (
    <Layout>
      <Outlet />
    </Layout>
  )
}
