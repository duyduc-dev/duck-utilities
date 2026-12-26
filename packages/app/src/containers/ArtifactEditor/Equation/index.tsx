import { useRef, useState } from "react";
import { ArrowElbowDownLeftIcon, RadicalIcon } from "@phosphor-icons/react";
import type { TEquationElement } from "platejs";
import { useEquationElement, useEquationInput } from "@platejs/math/react";
import {
  PlateElement,
  type PlateElementProps,
  createPrimitiveComponent,
  useEditorRef,
  useElement,
  useReadOnly,
  useSelected,
} from "platejs/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@duckutils/ui-kit/components/Popover";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useT } from "@/i18n";

const katexOptions = {
  displayMode: true,
  throwOnError: false,
  strict: "warn",
  trust: false,
} as const;

const EquationInput = createPrimitiveComponent("textarea")({ propsHook: useEquationInput });

function expressionOf(element: TEquationElement): string {
  return typeof element.texExpression === "string" ? element.texExpression : "";
}

interface EquationEditorProps {
  inline: boolean;
  open: boolean;
  placeholder: string;
  onOpenChange: (open: boolean) => void;
}

function EquationEditor({ inline, open, placeholder, onOpenChange }: EquationEditorProps) {
  const { t } = useT();
  const editor = useEditorRef();
  const element = useElement<TEquationElement>();
  const readOnly = useReadOnly();

  if (readOnly) return null;

  function handleClose() {
    onOpenChange(false);
    editor.tf.select(element, { focus: true, next: true });
  }

  return (
    <PopoverContent className="flex w-96 gap-2" contentEditable={false}>
      <EquationInput
        className="max-h-[50vh] min-h-9 grow resize-none rounded-md border bg-background p-2 font-mono text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
        state={{ isInline: inline, open, onClose: handleClose }}
        placeholder={placeholder}
        autoFocus
      />
      <Button variant="secondary" onClick={handleClose}>
        {t("common:actions.done")} <ArrowElbowDownLeftIcon aria-hidden />
      </Button>
    </PopoverContent>
  );
}

export function EquationElement(props: PlateElementProps<TEquationElement>) {
  const { t } = useT();
  const expression = expressionOf(props.element);
  const selected = useSelected();
  const [open, setOpen] = useState(selected);
  const katexRef = useRef<HTMLDivElement | null>(null);

  useEquationElement({ element: props.element, katexRef, options: katexOptions });

  return (
    <PlateElement className="my-1" {...props}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          nativeButton={false}
          render={<div role="button" contentEditable={false} />}
          className={cn(
            "flex cursor-pointer items-center justify-center rounded-sm select-none hover:bg-primary/10",
            selected && "bg-primary/10",
            expression ? "px-2 py-1" : "bg-muted p-3",
          )}
        >
          {expression ? (
            <span ref={katexRef} />
          ) : (
            <span className="flex h-7 items-center gap-2 text-sm text-muted-foreground">
              <RadicalIcon className="size-5" aria-hidden />
              {t("editor:equation.add")}
            </span>
          )}
        </PopoverTrigger>
        <EquationEditor inline={false} open={open} onOpenChange={setOpen} placeholder="E = mc^2" />
      </Popover>
      {props.children}
    </PlateElement>
  );
}

export function InlineEquationElement(props: PlateElementProps<TEquationElement>) {
  const { t } = useT();
  const expression = expressionOf(props.element);
  const selected = useSelected();
  const [open, setOpen] = useState(false);
  const katexRef = useRef<HTMLDivElement | null>(null);

  useEquationElement({
    element: props.element,
    katexRef,
    options: { ...katexOptions, displayMode: false },
  });

  return (
    <PlateElement {...props} className="mx-0.5 inline-block rounded-sm select-none">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          nativeButton={false}
          render={<span contentEditable={false} />}
          className={cn(
            "cursor-pointer rounded-sm px-0.5",
            (selected || open) && "bg-primary/15",
            !expression && "bg-muted text-muted-foreground",
          )}
        >
          <span ref={katexRef} className={cn(!expression && "hidden")} />
          {expression ? null : t("editor:equation.new")}
        </PopoverTrigger>
        <EquationEditor inline open={open} onOpenChange={setOpen} placeholder="E = mc^2" />
      </Popover>
      {props.children}
    </PlateElement>
  );
}
