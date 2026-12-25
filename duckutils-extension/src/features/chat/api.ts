import * as actions from "../../lib/actions.ts";
import type { Reply } from "./types.ts";

const HELP =
  "To chat, open DuckAI at duckai.asia in this browser. Here you can type:\nscreenshot\nlist\nclick 3\ntype 2 hello";

async function currentTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !/^(https?|file):/.test(tab.url ?? "")) {
    throw new Error("Open a normal web page first.");
  }
  return tab.id;
}

export async function runCommand(input: string): Promise<Reply> {
  const [, name, number, rest] = /^(screenshot|list|click|type)(?:\s+(\d+))?(?:\s+([\s\S]+))?$/i.exec(input) ?? [];
  const command = name?.toLowerCase();
  const index = Number(number) - 1;
  const complete =
    command === "screenshot" || command === "list"
      ? !number && !rest
      : command === "click"
        ? index >= 0 && !rest
        : command === "type" && index >= 0 && !!rest;
  if (!complete) return { text: HELP };

  try {
    const tabId = await currentTabId();
    if (command === "screenshot") {
      return { text: "Took a screenshot", image: `data:image/png;base64,${await actions.screenshot(tabId)}` };
    }
    if (command === "list") {
      const elements = await actions.list(tabId);
      return { text: `Found ${elements.length} elements`, elements };
    }
    if (command === "click") {
      await actions.click(tabId, index);
      return { text: `Clicked element ${number}` };
    }
    await actions.type(tabId, index, rest);
    return { text: `Typed into element ${number}` };
  } catch (error) {
    return { text: error instanceof Error ? error.message : String(error), failed: true };
  }
}
