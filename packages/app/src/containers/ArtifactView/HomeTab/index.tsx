import { ArrowArcLeftIcon, ArrowArcRightIcon } from "@phosphor-icons/react";
import type { PageSettings } from "@/api/artifacts/models";
import type { FormatControls } from "@/containers/ArtifactEditor/models";
import { useT } from "@/i18n";
import { RibbonButton } from "../Ribbon/RibbonButton";
import { RibbonGroup } from "../Ribbon/RibbonGroup";
import { FontGroup } from "./FontGroup";
import { InsertGroup } from "./InsertGroup";
import { ParagraphGroup } from "./ParagraphGroup";
import { StylesGallery } from "./StylesGallery";

interface HomeTabProps {
  settings: PageSettings;
  onSettingsChange: (change: Partial<PageSettings>) => void;
  /** What can be done to the text; nothing while the document is only read. */
  format?: FormatControls;
}

export function HomeTab({ settings, onSettingsChange, format }: HomeTabProps) {
  const { t } = useT();

  return (
    <>
      <RibbonGroup name={t("artifacts:ribbon.history")} tour="groupHistory">
        <RibbonButton label={t("artifacts:ribbon.undo")} onClick={format?.undo}>
          <ArrowArcLeftIcon aria-hidden />
        </RibbonButton>
        <RibbonButton label={t("artifacts:ribbon.redo")} onClick={format?.redo}>
          <ArrowArcRightIcon aria-hidden />
        </RibbonButton>
      </RibbonGroup>
      <FontGroup settings={settings} onSettingsChange={onSettingsChange} format={format} />
      <ParagraphGroup settings={settings} onSettingsChange={onSettingsChange} format={format} />
      <RibbonGroup name={t("artifacts:ribbon.styles")} tour="groupStyles">
        <StylesGallery active={format?.style} onSelect={format?.setStyle} />
      </RibbonGroup>
      <InsertGroup format={format} />
    </>
  );
}
