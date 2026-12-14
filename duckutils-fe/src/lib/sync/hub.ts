import { openConnection } from "./connection";
import type { HubMessage, TabMessage } from "./models";

type Post = (message: HubMessage) => void;

interface Account {
  tabs: Set<Post>;
  connection: ReturnType<typeof openConnection>;
}

/**
 * What the tabs of a browser share: one event stream per account, and the replies they pass to each other.
 * Runs in the shared worker, or in a tab of its own where there is none.
 */
export function createHub() {
  const accounts = new Map<string, Account>();

  function leave(scope: string, tab: Post) {
    const account = accounts.get(scope);
    if (!account) return;
    account.tabs.delete(tab);
    if (account.tabs.size > 0) return;
    account.connection.close();
    accounts.delete(scope);
  }

  function join(scope: string, tab: Post, token: string, apiUrl: string) {
    let account = accounts.get(scope);
    if (!account) {
      const tabs = new Set<Post>();
      const post = (message: HubMessage) => tabs.forEach((each) => each(message));
      account = {
        tabs,
        connection: openConnection(apiUrl, token, {
          onNotice: (notice) => post({ type: "notice", scope, notice }),
          onReconnected: () => post({ type: "reconnected", scope }),
          onExpired: (refused) => post({ type: "expired", scope, token: refused }),
        }),
      };
      accounts.set(scope, account);
    }
    account.tabs.add(tab);
    account.connection.use(token);
  }

  return {
    /** Adds a tab; returns what takes the messages it sends. */
    connect(tab: Post) {
      let scope: string | null = null;
      return (message: TabMessage) => {
        if (message.type === "relay") {
          // only between tabs signed in to the account the text belongs to
          if (message.scope !== scope) return;
          accounts.get(scope)?.tabs.forEach((other) => {
            if (other !== tab) other({ type: "relay", scope: message.scope, relay: message.relay });
          });
          return;
        }
        const next = message.type === "join" ? message.scope : null;
        if (scope && scope !== next) leave(scope, tab);
        scope = next;
        if (message.type === "join") join(message.scope, tab, message.token, message.apiUrl);
      };
    },
    wake: () => accounts.forEach((account) => account.connection.wake()),
  };
}
