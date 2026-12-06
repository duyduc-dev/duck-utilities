import Layout from '@/containers/Layout'
import { createFileRoute, Outlet } from '@tanstack/react-router'

export const Route = createFileRoute('/_main')({
  component: () => (
    <Layout>
      <Outlet />
    </Layout>
  ),
})
