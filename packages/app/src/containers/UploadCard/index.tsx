import { useState, type ReactNode } from "react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Card, CardContent } from "@duckutils/ui-kit/components/Card";
import { FileDropZone } from "@/containers/UploadCard/FileDropZone";
import { fileProblem, uploadMessage } from "@/utilities/jobs";
import { useT } from "@/i18n";
import type { TextKey } from "@/i18n/models";
import { messageText } from "@/utilities/message";

interface UploadCardProps {
  readyHint: string;
  note: ReactNode;
  submitLabel: string;
  pending: boolean;
  serverError: Error | null;
  onPick: () => void;
  onSubmit: (file: File) => void;
  /** The tool's own fields. */
  children: ReactNode;
}

export function UploadCard({
  readyHint,
  note,
  submitLabel,
  pending,
  serverError,
  onPick,
  onSubmit,
  children,
}: UploadCardProps) {
  const { t } = useT();
  const [file, setFile] = useState<File>();
  const [problem, setProblem] = useState<TextKey | "">("");
  const error = problem || (serverError ? uploadMessage(serverError) : "");

  const handlePick = (picked: File) => {
    const reason = fileProblem(picked);
    onPick();
    setProblem(reason);
    setFile(reason ? undefined : picked);
  };

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <FileDropZone fileName={file?.name} readyHint={readyHint} onPick={handlePick} />
        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive px-2.5 py-2 text-destructive"
          >
            {messageText(error, t)}
          </div>
        ) : null}
        {children}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <span className="min-w-0 flex-1 basis-60 text-muted-foreground">{note}</span>
          <Button
            size="lg"
            className="px-4"
            disabled={!file || pending}
            onClick={() => file && onSubmit(file)}
          >
            {pending ? t("jobs:uploading") : submitLabel}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
