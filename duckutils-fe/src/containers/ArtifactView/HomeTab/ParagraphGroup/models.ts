import type { Icon } from "@phosphor-icons/react";
import type { TextKey } from "@/i18n/models";

export type ListKind = "disc" | "decimal" | "todo";

export interface ListOption {
  list: ListKind;
  labelKey: TextKey;
  Icon: Icon;
}
