import { PRESETS } from "../constants";
import type { MarginPreset, Margins } from "../models";
import { PresetItem } from "./PresetItem";

interface PresetListProps {
  /** The preset the margins are those of; none for margins of one's own. */
  chosen: MarginPreset | undefined;
  onSelect: (margins: Margins) => void;
}

export function PresetList({ chosen, onSelect }: PresetListProps) {
  return PRESETS.map((preset) => (
    <PresetItem
      key={preset.labelKey}
      preset={preset}
      chosen={chosen === preset}
      onSelect={onSelect}
    />
  ));
}
