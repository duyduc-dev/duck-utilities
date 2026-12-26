import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react";
import type { ChatModel } from "@/api/chat/models";
import type { ModelChoice } from "@/app/Chat/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { useT } from "@/i18n";

export function ModelPicker({ models, selected, onPick }: ModelChoice) {
  const { t } = useT();
  const normalModels = models.filter((model) => !model.provider);
  // the models of a provider (the Claude agent) are listed apart, below the normal ones
  const agentModels = models.filter((model) => model.provider);

  function renderModel(model: ChatModel) {
    return (
      <DropdownMenuItem key={model.id} onClick={() => onPick(model.id)}>
        <span className="flex flex-1 flex-col">
          <span className="font-medium">{model.name}</span>
          {model.note ? <span className="text-muted-foreground">{model.note}</span> : null}
        </span>
        {model.id === selected?.id ? <CheckIcon aria-hidden /> : null}
      </DropdownMenuItem>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            aria-label={t("chat:composer.model")}
            data-tour="modelPicker"
            disabled={models.length === 0}
          >
            {selected?.name ?? t("chat:composer.model")}
            <CaretDownIcon aria-hidden />
          </Button>
        }
      />
      <DropdownMenuContent side="top" align="end" className="w-72">
        {normalModels.map(renderModel)}
        {agentModels.length > 0 ? (
          <>
            {normalModels.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("chat:composer.agentGroup")}</DropdownMenuLabel>
              {agentModels.map(renderModel)}
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
