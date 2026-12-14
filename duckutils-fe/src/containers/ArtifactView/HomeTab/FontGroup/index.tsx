import {
  CodeSimpleIcon,
  LinkSimpleIcon,
  TextBolderIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
} from "@phosphor-icons/react";
import type { PageSettings } from "@/api/artifacts/models";
import type { FormatControls } from "@/containers/ArtifactEditor/models";
import { RibbonButton } from "@/containers/ArtifactView/Ribbon/RibbonButton";
import { RibbonGroup } from "@/containers/ArtifactView/Ribbon/RibbonGroup";
import { useT } from "@/i18n";
import type { MarkOption } from "./models";
import { FontMenu } from "./FontMenu";
import { SizeSelect } from "./SizeSelect";

const MARKS: MarkOption[] = [
  { mark: "bold", labelKey: "editor:format.bold", Icon: TextBolderIcon },
  { mark: "italic", labelKey: "editor:format.italic", Icon: TextItalicIcon },
  { mark: "strikethrough", labelKey: "editor:format.strikethrough", Icon: TextStrikethroughIcon },
  { mark: "code", labelKey: "editor:format.code", Icon: CodeSimpleIcon },
];

interface FontGroupProps {
  settings: PageSettings;
  onSettingsChange: (change: Partial<PageSettings>) => void;
  /** What can be done to the text; nothing while the document is only read. */
  format?: FormatControls;
}

export function FontGroup({ settings, onSettingsChange, format }: FontGroupProps) {
  const { t } = useT();

  return (
    <RibbonGroup tour="groupFont" name={t("artifacts:pageSetup.font")}>
      {/* two rows as in Word; one on a phone */}
      <div className="flex flex-col gap-0.5 max-sm:flex-row max-sm:items-center">
        <div className="flex items-center gap-1">
          <FontMenu
            value={settings.fontFamily}
            onChange={(fontFamily) => onSettingsChange({ fontFamily })}
          />
          <SizeSelect
            value={settings.fontSize}
            onChange={(fontSize) => onSettingsChange({ fontSize })}
          />
        </div>
        <div className="flex items-center gap-0.5">
          {MARKS.map(({ mark, labelKey, Icon }) => (
            <RibbonButton
              key={mark}
              label={t(labelKey)}
              pressed={format?.marks[mark] ?? false}
              onClick={format && (() => format.toggleMark(mark))}
            >
              <Icon aria-hidden />
            </RibbonButton>
          ))}
          <RibbonButton
            label={t("editor:format.link")}
            pressed={format?.link ?? false}
            onClick={format?.editLink}
          >
            <LinkSimpleIcon aria-hidden />
          </RibbonButton>
        </div>
      </div>
    </RibbonGroup>
  );
}
