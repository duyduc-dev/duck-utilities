import { ListDashesIcon } from "@phosphor-icons/react";
import { useEditorRef } from "platejs/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Popover, PopoverContent, PopoverTrigger } from "@duckutils/ui-kit/components/Popover";
import { cn } from "@duckutils/ui-kit/lib/utils";
import type { OutlineItem } from "../models";
import { useT } from "@/i18n";

interface OutlineProps {
  items: OutlineItem[];
}

export function Outline({ items }: OutlineProps) {
  const { t } = useT();
  const editor = useEditorRef();

  function handleGo(item: OutlineItem) {
    const node = editor.children[item.index];
    if (node) editor.api.toDOMNode(node)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
        <ListDashesIcon aria-hidden />
        {t("editor:outline.title")}
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-80 w-72 overflow-y-auto p-1">
        {items.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("editor:outline.empty")}</p>
        ) : (
          <nav aria-label={t("editor:outline.title")}>
            {items.map((item) => (
              <button
                key={item.index}
                type="button"
                className={cn(
                  "block w-full truncate rounded-md py-1.5 pr-2 text-left text-sm hover:bg-accent",
                  item.level === 1 && "pl-2 font-medium",
                  item.level === 2 && "pl-5",
                  item.level === 3 && "pl-8 text-muted-foreground",
                )}
                onClick={() => handleGo(item)}
              >
                {item.text}
              </button>
            ))}
          </nav>
        )}
      </PopoverContent>
    </Popover>
  );
}
