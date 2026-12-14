import { Suspense } from "react";
import { HASH_ROUTES } from "../registry";
import { useHashRoute } from "../useHashRoute";

/** Mounted once: shows the route the hash asks for, over the page. */
export function HashRouteOutlet() {
  const { route } = useHashRoute();
  if (!route) return null;
  const Route = HASH_ROUTES[route.name].component;

  return (
    <Suspense fallback={null}>
      <Route />
    </Suspense>
  );
}
