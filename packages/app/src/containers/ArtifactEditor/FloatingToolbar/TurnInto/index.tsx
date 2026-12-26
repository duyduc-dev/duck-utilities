import { CaretDownIcon } from "@phosphor-icons/react";
import { useEditorRef, useEditorSelector } from "platejs/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { currentOption, turnInto, turnIntoOptions } from "./service";
import { useT } from "@/i18n";

export function TurnInto() {
  const { t } = useT();
  const editor = useEditorRef();
  const current = useEditorSelector((state) => currentOption(state), []);

  function handleTurnInto(value: Parameters<typeof turnInto>[1]) {
    turnInto(editor, value);
    editor.tf.focus();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="sm" onMouseDown={(event) => event.preventDefault()} />
        }
      >
        {t(current.labelKey)}
        <CaretDownIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="ignore-click-outside/toolbar">
        {turnIntoOptions.map((option) => (
          <DropdownMenuItem key={option.value} onClick={() => handleTurnInto(option.value)}>
            {t(option.labelKey)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
