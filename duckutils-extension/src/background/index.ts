import { listenForPages } from "./external.ts";
import { trackWebTabs } from "./tabs.ts";

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
trackWebTabs();
listenForPages();
