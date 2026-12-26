import type { Icon } from "@phosphor-icons/react";
import type { TextKey } from "@/i18n/models";

type InsertKind = "table" | "img" | "hr";

export interface InsertOption {
  block: InsertKind;
  labelKey: TextKey;
  Icon: Icon;
}
