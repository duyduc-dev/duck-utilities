import type { Segment } from "./models";
import { HASH_ROUTES } from "./registry";

export type HashRouteName = keyof typeof HASH_ROUTES;

type ValueOf<S> = S extends readonly (infer Value)[] ? Value : string;

type ValuesOf<Segments extends readonly Segment[]> = {
  -readonly [Index in keyof Segments]?: ValueOf<Segments[Index]>;
};

/** The parts that may be given for a route; those left out take their defaults. */
export type HashSegments<Name extends HashRouteName> = ValuesOf<
  (typeof HASH_ROUTES)[Name]["segments"]
>;

export type HashMatch = {
  [Name in HashRouteName]: { name: Name; segments: HashSegments<Name> };
}[HashRouteName];

/** A part that is missing or not allowed becomes the default; a free one that is missing stays so. */
const allowed = (segment: Segment, given: string | undefined) => {
  if (segment === "any") return given || undefined;
  return given && segment.includes(given) ? given : segment[0];
};

const isRoute = (name: string): name is HashRouteName => Object.hasOwn(HASH_ROUTES, name);

/** The route a hash asks for; null for every other hash, such as an anchor in the page. */
export function matchHash(hash: string): HashMatch | null {
  const [name, ...given] = hash.replace(/^#/, "").split("/");
  if (!isRoute(name)) return null;
  const segments = HASH_ROUTES[name].segments.map((segment, index) =>
    allowed(segment, given[index]),
  );
  return { name, segments } as HashMatch;
}

/** The hash of a route, without the "#", as the router takes it. */
export function hashOf<Name extends HashRouteName>(name: Name, segments: HashSegments<Name>) {
  const given: readonly (string | undefined)[] = segments as string[];
  const parts = HASH_ROUTES[name].segments.map((segment, index) => allowed(segment, given[index]));
  return [name, ...parts.filter(Boolean)].join("/");
}
