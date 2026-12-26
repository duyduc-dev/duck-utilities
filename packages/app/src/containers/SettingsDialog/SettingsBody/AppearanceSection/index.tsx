import { useTheme } from "@duckutils/ui-kit/hooks/useTheme";
import { Language, setLanguage, useT } from "@/i18n";
import type { Shows } from "@/containers/SettingsDialog/models";
import { SettingRow } from "@/containers/SettingsDialog/SettingRow";
import { Choice } from "./Choice";
import type { AppLanguage } from "@/i18n/models";

const THEMES = ["light", "dark", "system"] as const;
const LANGUAGES = [Language.VI, Language.EN];

export function AppearanceSection({ shows }: { shows: Shows }) {
  const { t, language } = useT();
  const { preference, setPreference } = useTheme();

  return (
    <>
      {shows("settings:appearance.theme") ? (
        <SettingRow
          label={t("settings:appearance.theme")}
          hint={t("settings:appearance.themeHint")}
        >
          <Choice
            label={t("settings:appearance.theme")}
            value={preference}
            options={THEMES.map((value) => ({ value, text: t(`settings:appearance.${value}`) }))}
            onChange={setPreference}
          />
        </SettingRow>
      ) : null}
      {shows("settings:appearance.language") ? (
        <SettingRow
          label={t("settings:appearance.language")}
          hint={t("settings:appearance.languageHint")}
        >
          <Choice
            label={t("settings:appearance.language")}
            value={language}
            options={LANGUAGES.map((value) => ({ value, text: t(`common:language.${value}`) }))}
            onChange={(value) => setLanguage(value as AppLanguage)}
          />
        </SettingRow>
      ) : null}
    </>
  );
}
