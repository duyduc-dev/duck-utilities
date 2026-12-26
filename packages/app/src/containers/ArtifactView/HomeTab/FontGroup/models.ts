import type { TextMark } from "@/containers/ArtifactEditor/models";
import type { Icon } from "@phosphor-icons/react";
import type { TextKey } from "@/i18n/models";

export interface MarkOption {
  mark: TextMark;
  labelKey: TextKey;
  Icon: Icon;
}
