import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import Layout from "@/containers/Layout";
import { useCurrentUser } from "@/queries/auth/authUser";
import { useAuthStore } from "@/hooks/useAuthStore";
import { useChatSync } from "@/hooks/useChatSync";

export const Route = createFileRoute("/_main")({
  beforeLoad: ({ location }) => {
    if (!useAuthStore.getState().tokens) {
      throw redirect({
        to: "/login",
        search: location.href === "/" ? {} : { redirect: location.href },
        replace: true,
      });
    }
  },
  component: MainLayout,
});

function MainLayout() {
  // Checks the session on load, even where the sidebar (and its user menu) is not mounted.
  useCurrentUser();
  useChatSync();

  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}
