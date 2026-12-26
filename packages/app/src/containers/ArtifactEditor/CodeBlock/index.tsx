import { CaretDownIcon, CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { type TCodeBlockElement, type TCodeSyntaxLeaf, NodeApi } from "platejs";
import {
  PlateElement,
  PlateLeaf,
  type PlateElementProps,
  type PlateLeafProps,
  useEditorRef,
  useElement,
  useReadOnly,
} from "platejs/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { useCopy } from "@/hooks/useCopy";
import { codeHighlightClasses } from "@/utilities/codeHighlight";
import { codeLanguages } from "./constants";
import { useT } from "@/i18n";

function LanguagePicker() {
  const { t } = useT();
  const editor = useEditorRef();
  const element = useElement<TCodeBlockElement>();
  const readOnly = useReadOnly();
  const current = codeLanguages.find((item) => item.value === element.lang);
  const label =
    current?.label || (current ? t("editor:plainText") : (element.lang ?? t("editor:plainText")));

  if (readOnly) {
    return (
      <span className="flex h-6 items-center px-2 text-xs text-muted-foreground">{label}</span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="xs" className="text-muted-foreground" />}
      >
        {label}
        <CaretDownIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto">
        {codeLanguages.map((item) => (
          <DropdownMenuItem
            key={item.value}
            onClick={() =>
              editor.tf.setNodes<TCodeBlockElement>({ lang: item.value }, { at: element })
            }
          >
            {item.label || t("editor:plainText")}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function CodeBlockElement(props: PlateElementProps<TCodeBlockElement>) {
  const { t } = useT();
  const copy = useCopy();

  return (
    <PlateElement className={`py-1 ${codeHighlightClasses}`} {...props}>
      <div className="relative rounded-md bg-muted/50">
        <pre className="overflow-x-auto p-4 pt-8 font-mono text-xs leading-normal [tab-size:2]">
          <code>{props.children}</code>
        </pre>
        <div
          className="absolute top-1 right-1 z-10 flex gap-0.5 select-none"
          contentEditable={false}
        >
          <LanguagePicker />
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("common:actions.copyCode")}
            className="text-muted-foreground"
            onClick={() => copy.copy(NodeApi.string(props.element))}
          >
            {copy.copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          </Button>
        </div>
      </div>
    </PlateElement>
  );
}

export function CodeLineElement(props: PlateElementProps) {
  return <PlateElement {...props} />;
}

export function CodeSyntaxLeaf(props: PlateLeafProps<TCodeSyntaxLeaf>) {
  return <PlateLeaf className={props.leaf.className as string} {...props} />;
}
