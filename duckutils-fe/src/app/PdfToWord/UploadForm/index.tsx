import { useState } from "react";
import { LanguageSelect } from "@/containers/LanguageSelect";
import { UploadCard } from "@/containers/UploadCard";
import { LAYOUT_WARNING, SCAN_LANGUAGES } from "@/app/PdfToWord/constants";
import { useCreateConversion } from "@/queries/pdfToWord/create";

interface UploadFormProps {
  onCreated: (id: string) => void;
}

export function UploadForm({ onCreated }: UploadFormProps) {
  const [sourceLanguage, setSourceLanguage] = useState("auto");
  const create = useCreateConversion();

  const handleSubmit = (file: File) => {
    // Passed here, not to the hook, so leaving the form during the upload cancels the jump.
    create.mutate(
      { file, sourceLanguage },
      { onSuccess: (conversion) => onCreated(String(conversion.id)) },
    );
  };

  return (
    <UploadCard
      readyHint="Ready to convert. Choose again to replace it."
      note={`It can take several minutes. ${LAYOUT_WARNING} Scanned pages keep only text.`}
      submitLabel="Convert"
      pending={create.isPending}
      serverError={create.error}
      onPick={create.reset}
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <LanguageSelect
          label="Language (used for scanned pages only)"
          value={sourceLanguage}
          options={SCAN_LANGUAGES}
          onChange={setSourceLanguage}
        />
      </div>
    </UploadCard>
  );
}
