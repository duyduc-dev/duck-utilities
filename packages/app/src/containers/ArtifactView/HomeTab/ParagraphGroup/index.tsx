import {
  ListBulletsIcon,
  ListChecksIcon,
  ListNumbersIcon,
  QuotesIcon,
  TextAlignJustifyIcon,
  TextIndentIcon,
} from "@phosphor-icons/react";
import type { PageSettings } from "@/api/artifacts/models";
import type { FormatControls } from "@/containers/ArtifactEditor/models";
import { RibbonButton } from "@/containers/ArtifactView/Ribbon/RibbonButton";
import { RibbonGroup } from "@/containers/ArtifactView/Ribbon/RibbonGroup";
import { useT } from "@/i18n";
import type { ListOption } from "./models";

const LISTS: ListOption[] = [
  { list: "disc", labelKey: "editor:blocks.bulleted_list", Icon: ListBulletsIcon },
  { list: "decimal", labelKey: "editor:blocks.numbered_list", Icon: ListNumbersIcon },
  { list: "todo", labelKey: "editor:blocks.todo_list", Icon: ListChecksIcon },
];

interface ParagraphGroupProps {
  settings: PageSettings;
  onSettingsChange: (change: Partial<PageSettings>) => void;
  /** What can be done to the text; nothing while the document is only read. */
  format?: FormatControls;
}

export function ParagraphGroup({ settings, onSettingsChange, format }: ParagraphGroupProps) {
  const { t } = useT();

  return (
    <RibbonGroup tour="groupParagraph" name={t("artifacts:ribbon.paragraph")}>
      <div className="flex flex-col gap-0.5 max-sm:flex-row">
        <div className="flex gap-0.5">
          {LISTS.map(({ list, labelKey, Icon }) => (
            <RibbonButton
              key={list}
              label={t(labelKey)}
              pressed={format?.list === list}
              onClick={format && (() => format.toggleList(list))}
            >
              <Icon aria-hidden />
            </RibbonButton>
          ))}
        </div>
        <div className="flex gap-0.5">
          <RibbonButton
            label={t("artifacts:pageSetup.justify")}
            pressed={settings.justify}
            onClick={() => onSettingsChange({ justify: !settings.justify })}
          >
            <TextAlignJustifyIcon aria-hidden />
          </RibbonButton>
          <RibbonButton
            label={t("artifacts:pageSetup.indent")}
            pressed={settings.indent}
            onClick={() => onSettingsChange({ indent: !settings.indent })}
          >
            <TextIndentIcon aria-hidden />
          </RibbonButton>
          <RibbonButton
            label={t("editor:blocks.quote")}
            pressed={format?.quote ?? false}
            onClick={format?.toggleQuote}
          >
            <QuotesIcon aria-hidden />
          </RibbonButton>
        </div>
      </div>
    </RibbonGroup>
  );
}
