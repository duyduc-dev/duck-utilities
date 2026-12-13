import { ImageIcon, MinusIcon, TableIcon } from "@phosphor-icons/react";
import type { FormatControls } from "@/containers/ArtifactEditor/models";
import { RibbonButton } from "@/containers/ArtifactView/Ribbon/RibbonButton";
import { RibbonGroup } from "@/containers/ArtifactView/Ribbon/RibbonGroup";
import { useT } from "@/i18n";

const INSERTS = [
  ["table", "editor:blocks.table", TableIcon],
  ["img", "editor:blocks.image", ImageIcon],
  ["hr", "editor:blocks.divider", MinusIcon],
] as const;

interface InsertGroupProps {
  /** What can be done to the text; nothing while the document is only read. */
  format?: FormatControls;
}

export function InsertGroup({ format }: InsertGroupProps) {
  const { t } = useT();

  return (
    <RibbonGroup name={t("artifacts:ribbon.insert")}>
      {INSERTS.map(([block, labelKey, Icon]) => (
        <RibbonButton
          key={block}
          label={t(labelKey)}
          onClick={
            format && (block !== "img" || format.canImage) ? () => format.insert(block) : undefined
          }
        >
          <Icon aria-hidden />
        </RibbonButton>
      ))}
    </RibbonGroup>
  );
}
