import { ImageIcon, MinusIcon, TableIcon } from "@phosphor-icons/react";
import type { FormatControls } from "@/containers/ArtifactEditor/models";
import { RibbonButton } from "@/containers/ArtifactView/Ribbon/RibbonButton";
import { RibbonGroup } from "@/containers/ArtifactView/Ribbon/RibbonGroup";
import { useT } from "@/i18n";
import type { InsertOption } from "./models";

const INSERTS: InsertOption[] = [
  { block: "table", labelKey: "editor:blocks.table", Icon: TableIcon },
  { block: "img", labelKey: "editor:blocks.image", Icon: ImageIcon },
  { block: "hr", labelKey: "editor:blocks.divider", Icon: MinusIcon },
];

interface InsertGroupProps {
  /** What can be done to the text; nothing while the document is only read. */
  format?: FormatControls;
}

export function InsertGroup({ format }: InsertGroupProps) {
  const { t } = useT();

  return (
    <RibbonGroup tour="groupInsert" name={t("artifacts:ribbon.insert")}>
      {INSERTS.map(({ block, labelKey, Icon }) => (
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
