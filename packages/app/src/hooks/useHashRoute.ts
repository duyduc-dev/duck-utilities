import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { hashOf, matchHash, type HashRouteName, type HashSegments } from "@/hashRoutes/service";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Set on the entry that opening a hash route added, so closing can take it back. */
    hashOpened?: boolean;
  }
}

/** The hash route on screen, and the ways to open, change and close one. */
export function useHashRoute() {
  const navigate = useNavigate();
  const { history } = useRouter();
  const location = useLocation();
  const { hashOpened } = location.state;

  // the page stays as it is, path, query and scroll: only the hash changes
  const setHash = (hash: string, replace: boolean, opened?: boolean) =>
    navigate({
      to: ".",
      search: true,
      hash,
      replace,
      state: { hashOpened: opened },
      resetScroll: false,
      hashScrollIntoView: false,
    });

  return {
    route: matchHash(location.hash),
    /** One new entry, so the browser's Back closes it. */
    open: <Name extends HashRouteName>(name: Name, ...segments: HashSegments<Name>) =>
      setHash(hashOf(name, segments), false, true),
    /** In the same entry: Back still closes, whatever was looked at. */
    select: <Name extends HashRouteName>(name: Name, ...segments: HashSegments<Name>) =>
      setHash(hashOf(name, segments), true, hashOpened),
    /** Takes the hash off in place, for when the page is about to be left. */
    drop: () => setHash("", true),
    close: () => {
      // an address opened as it is has nothing to go back to
      if (hashOpened) history.back();
      else void setHash("", true);
    },
  };
}
