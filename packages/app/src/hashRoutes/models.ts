import type { ComponentType, LazyExoticComponent } from "react";

/** What one part of the hash may be: one of a list, the first being the default, or anything. */
export type Segment = readonly string[] | "any";

export interface HashRoute {
  /** Shown while the hash is its own; it reads its parts with `useHashRoute`. */
  component: LazyExoticComponent<ComponentType>;
  /** What may follow the name: "#<name>/<segment>/<segment>". */
  // written as a tuple so each part keeps its own type
  segments: readonly [] | readonly [Segment, ...Segment[]];
}
