import {
  BrowserIcon,
  CallBellIcon,
  ChartBarIcon,
  DatabaseIcon,
  PaletteIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import type { SectionEntry } from "./models";

export const SECTIONS: SectionEntry[] = [
  {
    id: "account",
    labelKey: "settings:sections.account",
    icon: UserCircleIcon,
    settings: [
      "settings:account.avatar",
      "settings:account.name",
      "settings:account.firstName",
      "settings:account.lastName",
      "settings:account.email",
      "settings:account.userId",
      "settings:account.logoutAll",
    ],
  },
  {
    id: "appearance",
    labelKey: "settings:sections.appearance",
    icon: PaletteIcon,
    settings: ["settings:appearance.theme", "settings:appearance.language"],
  },
  {
    id: "memory",
    labelKey: "settings:sections.memory",
    icon: CallBellIcon,
    settings: [
      "settings:memory.instructions",
      "settings:memory.title",
      "settings:memory.search",
      "settings:memory.generate",
      "settings:memory.sensitive",
      "settings:memory.documents",
      "settings:memory.import",
      "settings:memory.export",
    ],
  },
  {
    id: "usage",
    labelKey: "settings:sections.usage",
    icon: ChartBarIcon,
    settings: [
      "settings:limits.yourUsage",
      "settings:limits.session",
      "settings:limits.week",
      "settings:limits.resets",
      "settings:usage.today",
      "settings:usage.week",
      "settings:usage.month",
      "settings:usage.chats",
      "settings:usage.messages",
      "settings:usage.documents",
      "settings:usage.storage",
    ],
  },
  {
    id: "data",
    labelKey: "settings:sections.data",
    icon: DatabaseIcon,
    settings: ["settings:data.import"],
  },
  {
    id: "browser",
    labelKey: "settings:sections.browser",
    icon: BrowserIcon,
    settings: [
      "settings:browser.status",
      "settings:browser.code",
      "settings:browser.stepsTitle",
      "settings:browser.reset",
    ],
  },
];
