import type { ChangeEvent } from "react";
import { buttonVariants } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";
import { cn } from "@duckutils/ui-kit/lib/utils";
import type { ReadFailure } from "../models";

interface PickStepProps {
  reading: boolean;
  failure: ReadFailure | null;
  onPick: (files: File[]) => void;
}

/** How to get the export, and the choice of its files. */
export function PickStep({ reading, failure, onPick }: PickStepProps) {
  const { t } = useT();

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    // allows choosing the same files again
    event.target.value = "";
    if (files.length) onPick(files);
  };

  return (
    <div className="flex flex-col gap-3 p-5 pt-0">
      <ol className="list-decimal space-y-1 pl-4">
        <li>{t("chat:import.step1")}</li>
        <li>{t("chat:import.step2")}</li>
        <li>{t("chat:import.step3")}</li>
      </ol>
      <p className="text-muted-foreground">{t("chat:import.privacy")}</p>
      {failure ? (
        <p role="alert" className="text-destructive">
          {t(failure)}
        </p>
      ) : null}
      {reading ? (
        <p role="status" className="py-1.5 text-center text-muted-foreground">
          {t("chat:import.reading")}
        </p>
      ) : (
        <label
          className={cn(
            buttonVariants(),
            "cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-ring",
          )}
        >
          {t("chat:import.choose")}
          <input
            type="file"
            multiple
            accept=".zip,.json,application/zip,application/json"
            onChange={handleChange}
            className="sr-only"
          />
        </label>
      )}
    </div>
  );
}
