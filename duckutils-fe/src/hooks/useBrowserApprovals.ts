import { create } from "zustand";
import type { BrowserApproval, BrowserDecision } from "@/lib/browser/models";

interface BrowserApprovals {
  /** The clicks and typing the user has been asked to allow, in the order asked. */
  approvals: BrowserApproval[];
  /** Shows the card; resolves when the user decides or the run ends. */
  ask: (approval: BrowserApproval) => Promise<BrowserDecision>;
  decide: (id: string, decision: BrowserDecision) => void;
  /** The run of this chat is over: its cards go away. */
  endRun: (chatId: string) => void;
}

// kept out of the store: a function is not state
const waiting = new Map<string, (decision: BrowserDecision) => void>();

export const useBrowserApprovals = create<BrowserApprovals>((set, get) => ({
  approvals: [],
  ask: (approval) =>
    new Promise((resolve) => {
      waiting.set(approval.id, resolve);
      set((state) => ({ approvals: [...state.approvals, approval] }));
    }),
  decide: (id, decision) => {
    set((state) => ({ approvals: state.approvals.filter((approval) => approval.id !== id) }));
    waiting.get(id)?.(decision);
    waiting.delete(id);
  },
  endRun: (chatId) => {
    for (const approval of get().approvals) {
      if (approval.chatId === chatId) get().decide(approval.id, "gone");
    }
  },
}));
