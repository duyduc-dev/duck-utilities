/* Pages opened by the hash, over whatever page is on screen: "#<name>/<segment>/<segment>". */
import { lazy, type ComponentType } from "react";
import { SETTINGS_SECTIONS } from "@/containers/SettingsDialog/sections";
import type { HashRoute } from "./models";

export const HASH_ROUTES = {
  settings: {
    component: lazy<ComponentType>(() => import("@/containers/SettingsDialog")),
    segments: [SETTINGS_SECTIONS],
  },
} satisfies Record<string, HashRoute>;
