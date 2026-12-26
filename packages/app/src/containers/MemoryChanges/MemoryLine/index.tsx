import { CallBellIcon } from "@phosphor-icons/react";
import type { MemoryChange } from "@/api/memory/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { MemoryText } from "@/containers/MemoryText";
import { useT } from "@/i18n";
import { useAnswerSuggestion } from "@/queries/memory/answer-suggestion";
import { useCreateDocument } from "@/queries/memory/create-document";
import { useRemoveDocument } from "@/queries/memory/remove-document";
import { useUpdateDocument } from "@/queries/memory/update-document";
import { memoryError } from "@/utilities/memory";
import { messageText } from "@/utilities/message";
import {
  useResolvedChanges,
  type Resolution,
} from "@/containers/MemoryChanges/hooks/useResolvedChanges";

export function MemoryLine({ changeKey, change }: { changeKey: string; change: MemoryChange }) {
  const { t } = useT();
  const resolution = useResolvedChanges((state) => state.resolved[changeKey]);
  const resolve = useResolvedChanges((state) => state.resolve);
  const create = useCreateDocument();
  const update = useUpdateDocument();
  const remove = useRemoveDocument();
  const answer = useAnswerSuggestion();

  const { action, id, pending, reason, previous, suggestionId } = change;
  const title = change.title || previous?.title || "";
  const busy = create.isPending || update.isPending || remove.isPending || answer.isPending;
  const failure = create.error ?? update.error ?? remove.error ?? answer.error;

  async function run(request: () => Promise<unknown>, result: Resolution) {
    create.reset();
    update.reset();
    remove.reset();
    answer.reset();
    try {
      await request();
      resolve(changeKey, result);
    } catch {
      // shown under the line
    }
  }

  function undoing() {
    if (action === "add") return () => remove.mutateAsync(id);
    if (!previous) return null;
    if (action === "update") return () => update.mutateAsync({ id, input: previous });
    return () => create.mutateAsync(previous);
  }

  const waiting = action !== "rejected" && !!pending && !resolution ? suggestionId : null;
  const undo = action !== "rejected" && !pending && !resolution ? undoing() : null;

  let text: string;
  if (action === "rejected") {
    text = t("chat:memory.rejected", { reason: messageText(reason ?? "errors:other", t) });
  } else if (resolution === "undone") {
    text = t("chat:memory.undone");
  } else if (resolution === "dismissed") {
    text = t("chat:memory.dismissed");
  } else {
    const state = waiting ? "confirm" : "saved";
    text = t(`chat:memory.${state}.${action}`, { title });
  }

  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <CallBellIcon aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 wrap-anywhere">{text}</span>
        {/* what would be written is read before it is agreed to */}
        {waiting && change.content ? (
          <div className="order-last w-full min-w-0 pl-5">
            <MemoryText>{change.content}</MemoryText>
          </div>
        ) : null}
        {waiting ? (
          <>
            <Button
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={() =>
                void run(() => answer.mutateAsync({ id: waiting, accept: true }), "saved")
              }
            >
              {t("settings:account.save")}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              disabled={busy}
              onClick={() =>
                void run(() => answer.mutateAsync({ id: waiting, accept: false }), "dismissed")
              }
            >
              {t("chat:memory.dismiss")}
            </Button>
          </>
        ) : null}
        {undo ? (
          <Button
            variant="ghost"
            size="xs"
            disabled={busy}
            onClick={() => void run(undo, "undone")}
          >
            {t("chat:memory.undo")}
          </Button>
        ) : null}
      </div>
      {failure ? (
        <p role="alert" className="text-destructive">
          {messageText(memoryError(failure), t)}
        </p>
      ) : null}
    </li>
  );
}
