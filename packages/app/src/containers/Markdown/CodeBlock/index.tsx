import { CheckIcon, CopyIcon, SidebarSimpleIcon } from "@phosphor-icons/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { CodeView } from "@/containers/CodeView";
import { useCopy } from "@/hooks/useCopy";
import type { MarkdownFile } from "@/containers/Markdown/models";
import { codeFileName } from "@/utilities/chat";
import { useT } from "@/i18n";

interface CodeBlockProps {
  code: string;
  language: string | undefined;
  onOpen?: (file: MarkdownFile) => void;
}

export function CodeBlock({ code, language, onOpen }: CodeBlockProps) {
  const { t } = useT();
  const { copied, copy } = useCopy();
  const name = codeFileName(language, 0);

  return (
    <figure className="m-0 overflow-hidden rounded-2xl border border-edge bg-card">
      <figcaption className="flex items-center justify-between gap-2 border-b border-edge py-1 pr-1 pl-3 font-mono text-xs text-muted-foreground">
        <span className="truncate">{language ?? name}</span>
        <span className="flex shrink-0 gap-0.5">
          {onOpen ? (
            <Button variant="ghost" size="sm" onClick={() => onOpen({ name, code })}>
              <SidebarSimpleIcon aria-hidden />
              {t("common:actions.open")}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("common:actions.copyCode")}
            onClick={() => copy(code)}
          >
            {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
            {copied ? t("common:actions.copied") : t("common:actions.copy")}
          </Button>
        </span>
      </figcaption>
      <CodeView code={code} language={language} className="overflow-x-auto p-3 leading-relaxed" />
    </figure>
  );
}
