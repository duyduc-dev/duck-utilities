import { useState, type ChangeEvent, type DragEvent } from "react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { messageText, type Message } from "@/utilities/message";
import type { FilePlan } from "../models";
import { Section } from "./Section";

/** The endings a file can have to be of any use here, and ZIP. */
const ACCEPT = ".zip,.png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.md,.csv,.docx";

interface FilesStepProps {
  plan: FilePlan;
  added: number;
  chats: number;
  reading: boolean;
  problems: Message[];
  onAdd: (files: File[]) => void;
  onClear: () => void;
  onBack: () => void;
  onImport: () => void;
}

/** Optional: the files of the chats, which the export only names, and what each added one is for. */
export function FilesStep(props: FilesStepProps) {
  const { plan, added, chats, reading, problems, onAdd, onClear, onBack, onImport } = props;
  const { t } = useT();
  const [dragging, setDragging] = useState(false);
  const { uploads, documents, unused, missing } = plan;

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault();
    setDragging(true);
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    onAdd([...event.dataTransfer.files]);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // allows choosing the same files again
    event.target.value = "";
    if (files.length) onAdd(files);
  };

  return (
    <>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-5">
        <p>{t("chat:import.files.hint")}</p>
        <label
          onDragOver={handleDragOver}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-muted-foreground px-3 py-4 text-center hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring",
            dragging && "bg-muted",
          )}
        >
          <span className="font-medium">
            {reading ? t("chat:import.files.reading") : t("chat:import.files.drop")}
          </span>
          <span className="text-muted-foreground">{t("chat:import.files.types")}</span>
          <input type="file" multiple accept={ACCEPT} onChange={handleChange} className="sr-only" />
        </label>
        <p className="text-muted-foreground">{t("chat:import.files.skippedHint")}</p>
        {problems.map((problem, index) => (
          <p key={index} role="alert" className="text-destructive">
            {messageText(problem, t)}
          </p>
        ))}
        {added ? (
          <p className="flex items-center justify-between gap-2" role="status">
            {t("chat:import.files.added", { count: added })}
            <Button variant="outline" size="xs" onClick={onClear}>
              {t("chat:import.files.clear")}
            </Button>
          </p>
        ) : null}
        <Section
          title={t("chat:import.files.attach")}
          rows={uploads.map(({ chatId, chatTitle, name, times }) => (
            <li key={`${chatId}/${name}`}>
              {name} → {chatTitle}
              {times > 1 ? (
                <span className="block text-muted-foreground">
                  {t("chat:import.files.times", { count: times })}
                </span>
              ) : null}
            </li>
          ))}
        />
        <Section
          title={t("chat:import.files.documents")}
          rows={documents.map(({ name }) => (
            <li key={name}>{name}</li>
          ))}
        />
        <Section
          title={t("chat:import.files.unused")}
          rows={unused.map(({ name, reason }) => (
            <li key={`${name}/${JSON.stringify(reason)}`}>
              {name}
              <span className="block text-muted-foreground">{messageText(reason, t)}</span>
            </li>
          ))}
        />
        <Section
          title={t("chat:import.files.missing")}
          rows={missing.map(({ chatId, chatTitle, names }) => (
            <li key={chatId}>
              <span className="font-medium">{chatTitle}:</span> {names.join(", ")}
            </li>
          ))}
        />
      </div>
      <div className="flex flex-col-reverse gap-2 p-5 pt-0 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onBack}>
          {t("chat:import.back")}
        </Button>
        <Button disabled={reading || (!chats && !documents.length)} onClick={onImport}>
          {t("chat:import.submit")}
        </Button>
      </div>
    </>
  );
}
