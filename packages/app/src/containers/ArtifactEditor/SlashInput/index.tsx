import { useEffect, useMemo, useRef, useState } from "react";
import { filterWords } from "@platejs/combobox";
import { useComboboxInput, useHTMLInputCursorState } from "@platejs/combobox/react";
import type { TComboboxInputElement } from "platejs";
import { KEYS } from "platejs";
import { PlateElement, type PlateElementProps, useEditorRef } from "platejs/react";
import { Popover, PopoverContent } from "@duckutils/ui-kit/components/Popover";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useImageUploader } from "../Image/upload";
import { slashGroups, type SlashItem } from "./constants";
import { insertBlock, insertInline } from "./service";
import { useT } from "@/i18n";
import type { TextKey, Translate } from "@/i18n/models";

const TRIGGER = "/";

function matches(item: SlashItem, group: TextKey, search: string, t: Translate): boolean {
  return [item.value, String(t(item.labelKey)), String(t(group)), ...(item.keywords ?? [])].some(
    (term) => filterWords(term, search),
  );
}

export function SlashInputElement(props: PlateElementProps<TComboboxInputElement>) {
  const { t } = useT();
  const editor = useEditorRef();
  const inputRef = useRef<HTMLInputElement>(null);
  const cursorState = useHTMLInputCursorState(inputRef);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);

  const { props: inputProps, removeInput } = useComboboxInput({
    cancelInputOnBlur: true,
    cursorState,
    autoFocus: true,
    ref: inputRef,
    onCancelInput: (cause) => {
      // cancelling keeps what was typed as plain text, except for Backspace which deletes the "/"
      if (cause !== "backspace") editor.tf.insertText(TRIGGER + search);
      if (cause === "arrowLeft" || cause === "arrowRight") {
        editor.tf.move({ distance: 1, reverse: cause === "arrowLeft" });
      }
    },
  });

  const uploader = useImageUploader();

  const groups = useMemo(
    () =>
      slashGroups
        .map(({ group, items }) => ({
          group,
          items: items.filter(
            // images can only be added to a document that is saved
            (item) => (item.value !== KEYS.img || uploader) && matches(item, group, search, t),
          ),
        }))
        .filter(({ items }) => items.length > 0),
    [search, uploader, t],
  );
  const flat = useMemo(() => groups.flatMap(({ items }) => items), [groups]);
  const activeItem = flat[Math.min(active, flat.length - 1)];

  useEffect(() => {
    document
      .getElementById(`slash-item-${activeItem?.value}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeItem]);

  function handleSelect(item: SlashItem) {
    removeInput(true);
    if (item.value === KEYS.img) uploader?.choose();
    else if (item.inline) insertInline(editor, item.value);
    else insertBlock(editor, item.value);
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    setSearch(event.target.value);
    setActive(0);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (current + step + flat.length) % Math.max(flat.length, 1));
      return;
    }
    if (event.key === "Enter" && activeItem) {
      event.preventDefault();
      handleSelect(activeItem);
      return;
    }
    inputProps.onKeyDown(event);
  }

  return (
    <PlateElement {...props} as="span">
      <span contentEditable={false}>
        {TRIGGER}
        <span className="relative min-h-[1lh]">
          <span className="invisible overflow-hidden text-nowrap" aria-hidden>
            {search || "\u200B"}
          </span>
          <input
            ref={inputRef}
            value={search}
            role="combobox"
            aria-expanded
            aria-controls="slash-list"
            aria-activedescendant={activeItem ? `slash-item-${activeItem.value}` : undefined}
            className="absolute top-0 left-0 size-full bg-transparent outline-none"
            onChange={handleChange}
            onBlur={inputProps.onBlur}
            onKeyDown={handleKeyDown}
          />
        </span>
        <Popover open>
          <PopoverContent
            anchor={inputRef}
            side="bottom"
            align="start"
            initialFocus={false}
            finalFocus={false}
            className="max-h-72 w-72 overflow-y-auto p-1"
          >
            <div id="slash-list" role="listbox">
              {flat.length === 0 ? (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("editor:noResults")}</p>
              ) : null}
              {groups.map(({ group, items }) => (
                <div key={group} role="group" aria-label={String(t(group))}>
                  <p className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
                    {t(group)}
                  </p>
                  {items.map((item) => (
                    <div
                      key={item.value}
                      id={`slash-item-${item.value}`}
                      role="option"
                      aria-selected={item === activeItem}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm select-none [&_svg]:size-4 [&_svg]:text-muted-foreground",
                        item === activeItem && "bg-accent text-accent-foreground",
                      )}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handleSelect(item)}
                      onMouseMove={() => setActive(flat.indexOf(item))}
                    >
                      {item.icon}
                      {t(item.labelKey)}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </span>
      {props.children}
    </PlateElement>
  );
}
