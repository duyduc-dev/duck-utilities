import { CheckIcon, CodeIcon, CopyIcon, EyeIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { DuckWalker } from "@duckutils/ui-kit/components/DuckWalker";
import { useCopy } from "@/hooks/useCopy";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { WidgetFrame } from "./WidgetFrame";
import { useT } from "@/i18n";

interface WidgetBlockProps {
  code: string;
  /** The fence is still being written: nothing runs yet. */
  pending: boolean;
  /** Lets the widget send the user's choice; left out where it must not. */
  onSend?: (text: string) => void;
}

/** A widget sits on the page as part of the answer: no frame, only buttons in a row of their own above it. */
export function WidgetBlock({ code, pending, onSend }: WidgetBlockProps) {
  const { t } = useT();
  const { copied, copy } = useCopy();
  const [showCode, setShowCode] = useState(false);
  const [activeInside, setActiveInside] = useState(false);

  if (pending) {
    return (
      <div role="status" className="flex items-center gap-2 py-1 text-muted-foreground">
        <DuckWalker walking />
        {t("chat:widget.building")}
      </div>
    );
  }

  return (
    <div className="group pb-1">
      {/* its own row, so the buttons never cover a control of the widget; hidden ones keep their place */}
      <div
        className={cn(
          "flex justify-end gap-0.5 text-muted-foreground opacity-0 transition-opacity",
          "group-has-focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100",
          (activeInside || showCode || copied) && "opacity-100",
        )}
      >
        <Button variant="ghost" size="sm" onClick={() => setShowCode((shown) => !shown)}>
          {showCode ? <EyeIcon aria-hidden /> : <CodeIcon aria-hidden />}
          {showCode ? t("chat:widget.view") : t("chat:widget.code")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("common:actions.copyCode")}
          onClick={() => copy(code)}
        >
          {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          {copied ? t("common:actions.copied") : t("common:actions.copy")}
        </Button>
      </div>
      {/* kept mounted while the code is shown, so the widget keeps its state */}
      <WidgetFrame
        // other code is another document, with its own port
        key={code}
        code={code}
        hidden={showCode}
        onActiveChange={setActiveInside}
        onSend={onSend}
      />
      {showCode ? (
        <pre className="m-0 max-h-96 overflow-auto rounded-xl bg-muted p-3 leading-relaxed">
          <code>{code}</code>
        </pre>
      ) : null}
    </div>
  );
}
