import { useState, type SubmitEvent } from "react";
import { MEMORY_CATEGORIES, type MemoryDocument } from "@/api/memory/models";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { useT } from "@/i18n";
import { useUpdateDocument } from "@/queries/memory/update-document";
import { memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";

interface DocumentFormProps {
  document: MemoryDocument;
  onDone: () => void;
}

export function DocumentForm({ document, onDone }: DocumentFormProps) {
  const { t } = useT();
  const update = useUpdateDocument();
  const [input, setInput] = useState({
    category: document.category,
    title: document.title,
    description: document.description,
    content: document.content,
  });
  const incomplete = !input.title.trim() || !input.content.trim();

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    update.mutate({ id: document.id, input }, { onSuccess: onDone });
  }

  const set = (field: keyof typeof input, value: string) =>
    setInput((current) => ({ ...current, [field]: value }));

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2 py-4">
      <div className="flex gap-2">
        <Input
          aria-label={t("settings:memory.fieldTitle")}
          value={input.title}
          maxLength={80}
          onChange={(event) => set("title", event.target.value)}
        />
        <select
          aria-label={t("settings:memory.fieldCategory")}
          value={input.category}
          onChange={(event) => set("category", event.target.value)}
          className="h-8 rounded-lg border bg-background px-2 outline-none focus-visible:border-ring"
        >
          {MEMORY_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {t(`settings:memory.category.${category}`)}
            </option>
          ))}
        </select>
      </div>
      <Input
        aria-label={t("settings:memory.fieldDescription")}
        placeholder={t("settings:memory.fieldDescription")}
        value={input.description}
        maxLength={200}
        onChange={(event) => set("description", event.target.value)}
      />
      <textarea
        aria-label={t("settings:memory.fieldContent")}
        value={input.content}
        maxLength={4000}
        rows={10}
        onChange={(event) => set("content", event.target.value)}
        className="w-full resize-y rounded-lg border bg-background px-2.5 py-2 outline-none focus-visible:border-ring"
      />
      {update.isError ? (
        <p role="alert" className="text-destructive">
          {messageText(memoryError(update.error), t)}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t("common:actions.cancel")}
        </Button>
        <Button type="submit" size="sm" disabled={incomplete || update.isPending}>
          {t("settings:account.save")}
        </Button>
      </div>
    </form>
  );
}
