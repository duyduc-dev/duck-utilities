import type { TextMark } from "@/containers/ArtifactEditor/models";
import type { Icon } from "@phosphor-icons/react";
import type { TextKey } from "@/i18n";

export interface MarkOption {
  mark: TextMark;
  labelKey: TextKey;
  Icon: Icon;
}
