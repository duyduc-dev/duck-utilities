import { useState } from "react";
import { LANGUAGE_CODES, languageName } from "@/utilities/jobs";
import { LanguageSelect } from "@/containers/LanguageSelect";
import { UploadCard } from "@/containers/UploadCard";
import { useCreateTranslation } from "@/queries/translatePdf/create";
import { useT } from "@/i18n";

interface UploadFormProps {
  onCreated: (id: string) => void;
}

export function UploadForm({ onCreated }: UploadFormProps) {
  const { t } = useT();
  const [sourceLanguage, setSourceLanguage] = useState("auto");
  const [targetLanguage, setTargetLanguage] = useState("vi");
  const create = useCreateTranslation();
  const languages = LANGUAGE_CODES.map((code) => ({ code, label: languageName(code, t) }));
  const sources = [{ code: "auto", label: t("jobs:translation.detect") }, ...languages];

  const handleSubmit = (file: File) => {
    // Passed here, not to the hook, so leaving the form during the upload cancels the jump.
    create.mutate(
      { file, sourceLanguage, targetLanguage },
      { onSuccess: (translation) => onCreated(String(translation.id)) },
    );
  };

  return (
    <UploadCard
      readyHint={t("jobs:translation.ready")}
      note={t("jobs:translation.note")}
      submitLabel={t("jobs:translation.submit")}
      pending={create.isPending}
      serverError={create.error}
      onPick={create.reset}
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <LanguageSelect
          label={t("jobs:translation.from")}
          value={sourceLanguage}
          options={sources}
          onChange={setSourceLanguage}
        />
        <LanguageSelect
          label={t("jobs:translation.to")}
          value={targetLanguage}
          options={languages}
          onChange={setTargetLanguage}
        />
      </div>
    </UploadCard>
  );
}
