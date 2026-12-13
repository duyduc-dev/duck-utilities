import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react";
import type { ModelChoice } from "@/app/Chat/models";
import { Button } from "@/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu";
import { useT } from "@/i18n";

export function ModelPicker({ models, selected, onPick }: ModelChoice) {
  const { t } = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            aria-label={t("chat:composer.model")}
            disabled={models.length === 0}
          >
            {selected?.name ?? t("chat:composer.model")}
            <CaretDownIcon aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent side="top" align="end" className="w-72">
        {models.map((model) => (
          <DropdownMenuItem key={model.id} onClick={() => onPick(model.id)}>
            <span className="flex flex-1 flex-col">
              <span className="font-medium">{model.name}</span>
              {model.note ? <span className="text-muted-foreground">{model.note}</span> : null}
            </span>
            {model.id === selected?.id ? <CheckIcon aria-hidden /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
