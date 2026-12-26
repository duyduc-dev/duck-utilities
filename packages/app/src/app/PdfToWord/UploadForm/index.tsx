import { useState } from "react";
import { LanguageSelect } from "@/containers/LanguageSelect";
import { UploadCard } from "@/containers/UploadCard";
import { LANGUAGE_CODES, languageName } from "@/utilities/jobs";
import { useCreateConversion } from "@/queries/pdfToWord/create";
import { useT } from "@/i18n";

interface UploadFormProps {
  onCreated: (id: string) => void;
}

export function UploadForm({ onCreated }: UploadFormProps) {
  const { t } = useT();
  const [sourceLanguage, setSourceLanguage] = useState("auto");
  const create = useCreateConversion();
  // the agent reads scanned pages as English when the language is `auto`
  const languages = [
    { code: "auto", label: t("jobs:conversion.automatic") },
    ...LANGUAGE_CODES.map((code) => ({ code, label: languageName(code, t) })),
  ];

  const handleSubmit = (file: File) => {
    // Passed here, not to the hook, so leaving the form during the upload cancels the jump.
    create.mutate(
      { file, sourceLanguage },
      { onSuccess: (conversion) => onCreated(String(conversion.id)) },
    );
  };

  return (
    <UploadCard
      readyHint={t("jobs:conversion.ready")}
      note={`${t("jobs:conversion.slow")} ${t("jobs:conversion.layoutWarning")} ${t("jobs:conversion.textOnly")}`}
      submitLabel={t("jobs:conversion.submit")}
      pending={create.isPending}
      serverError={create.error}
      onPick={create.reset}
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <LanguageSelect
          label={t("jobs:conversion.language")}
          value={sourceLanguage}
          options={languages}
          onChange={setSourceLanguage}
        />
      </div>
    </UploadCard>
  );
}
