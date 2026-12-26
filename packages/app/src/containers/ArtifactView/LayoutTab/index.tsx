import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import type { PageSettings } from "@/api/artifacts/models";
import { useT } from "@/i18n";
import { DEFAULT_PAGE_SETTINGS } from "@/utilities/pageSettings";
import { RibbonButton } from "../Ribbon/RibbonButton";
import { RibbonGroup } from "../Ribbon/RibbonGroup";
import { MarginsMenu } from "./MarginsMenu";
import { WidthControl } from "./WidthControl";

interface LayoutTabProps {
  settings: PageSettings;
  onChange: (change: Partial<PageSettings>) => void;
}

export function LayoutTab({ settings, onChange }: LayoutTabProps) {
  const { t } = useT();

  return (
    <>
      <RibbonGroup name={t("artifacts:ribbon.pageSetup")}>
        <MarginsMenu settings={settings} onChange={onChange} />
      </RibbonGroup>
      <RibbonGroup name={t("artifacts:pageSetup.width")}>
        <WidthControl
          value={settings.pageWidth}
          onChange={(pageWidth) => onChange({ pageWidth })}
        />
      </RibbonGroup>
      <RibbonGroup name={t("artifacts:pageSetup.reset")}>
        <RibbonButton
          label={t("artifacts:pageSetup.reset")}
          onClick={() => onChange(DEFAULT_PAGE_SETTINGS)}
        >
          <ArrowCounterClockwiseIcon aria-hidden />
        </RibbonButton>
      </RibbonGroup>
    </>
  );
}
