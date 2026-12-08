import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import AuthLayout from '@/containers/AuthLayout'
import { safeRedirect } from '@/features/auth/safe-redirect'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/_auth')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  beforeLoad: ({ search }) => {
    if (useAuthStore.getState().tokens) {
      throw redirect({ href: safeRedirect(search.redirect), replace: true })
    }
  },
  component: () => (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  ),
})
