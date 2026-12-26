import { createRouter, type AnyRoute } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

/** The root of the routes: a desktop route is made with `getParentRoute: () => rootRoute`. */
export const rootRoute: AnyRoute = routeTree;

/** The app's routes, and the ones an app adds to them. */
export function createAppRouter(extraRoutes: AnyRoute[] = []) {
  if (extraRoutes.length > 0) {
    const own = Object.values(routeTree.children as unknown as Record<string, AnyRoute>);
    // asked twice (StrictMode renders twice at first), the tree must not grow twice
    const added = own.filter((route) => !extraRoutes.includes(route));
    rootRoute.addChildren([...added, ...extraRoutes]);
  }
  return createRouter({ routeTree });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
