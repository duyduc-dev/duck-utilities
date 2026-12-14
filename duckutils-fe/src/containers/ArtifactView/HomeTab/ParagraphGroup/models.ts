import type { Icon } from "@phosphor-icons/react";
import type { TextKey } from "@/i18n";

export type ListKind = "disc" | "decimal" | "todo";

export interface ListOption {
  list: ListKind;
  labelKey: TextKey;
  Icon: Icon;
}
