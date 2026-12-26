import { flip, offset, type UseVirtualFloatingOptions } from "@platejs/floating";
import { getLinkAttributes } from "@platejs/link";
import {
  FloatingLinkUrlInput,
  useFloatingLinkEdit,
  useFloatingLinkEditState,
  useFloatingLinkInsert,
  useFloatingLinkInsertState,
} from "@platejs/link/react";
import {
  LinkSimpleIcon,
  LinkBreakIcon,
  ArrowSquareOutIcon,
  TextTIcon,
} from "@phosphor-icons/react";
import { KEYS, type TLinkElement } from "platejs";
import { useEditorRef, useEditorSelection, useFormInputProps } from "platejs/react";
import { buttonVariants } from "@duckutils/ui-kit/components/Button";
import { Separator } from "@duckutils/ui-kit/components/Separator";
import { useT } from "@/i18n";

const popoverClasses =
  "z-50 w-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden";
const inputClasses =
  "flex h-7 w-full rounded-md bg-transparent px-1.5 py-1 text-sm outline-none placeholder:text-muted-foreground";

const floatingOptions: UseVirtualFloatingOptions = {
  middleware: [
    offset(8),
    flip({ fallbackPlacements: ["bottom-end", "top-start", "top-end"], padding: 12 }),
  ],
  placement: "bottom-start",
};

function OpenLinkButton() {
  const { t } = useT();
  const editor = useEditorRef();
  // the link under the cursor changes with the selection, so it is read again on every selection change
  useEditorSelection();
  const entry = editor.api.node<TLinkElement>({ match: { type: editor.getType(KEYS.link) } });
  const attributes = entry ? getLinkAttributes(editor, entry[0]) : {};

  return (
    <a
      {...attributes}
      className={buttonVariants({ size: "sm", variant: "ghost" })}
      onMouseOver={(event) => event.stopPropagation()}
      aria-label={t("editor:link.open")}
      target="_blank"
    >
      <ArrowSquareOutIcon aria-hidden />
    </a>
  );
}

export function LinkFloatingToolbar() {
  const { t } = useT();
  const insertState = useFloatingLinkInsertState({ floatingOptions });
  const {
    hidden,
    props: insertProps,
    ref: insertRef,
    textInputProps,
  } = useFloatingLinkInsert(insertState);
  const editState = useFloatingLinkEditState({ floatingOptions });
  const {
    editButtonProps,
    props: editProps,
    ref: editRef,
    unlinkButtonProps,
  } = useFloatingLinkEdit(editState);
  const inputProps = useFormInputProps({ preventDefaultOnEnterKeydown: true });

  if (hidden) return null;

  const input = (
    <div className="flex w-80 flex-col" {...inputProps}>
      <div className="flex items-center">
        <LinkSimpleIcon className="mx-2 size-4 text-muted-foreground" aria-hidden />
        <FloatingLinkUrlInput
          className={inputClasses}
          placeholder={t("editor:link.paste")}
          data-plate-focus
        />
      </div>
      <Separator className="my-1" />
      <div className="flex items-center">
        <TextTIcon className="mx-2 size-4 text-muted-foreground" aria-hidden />
        <input
          className={inputClasses}
          placeholder={t("editor:link.text")}
          data-plate-focus
          {...textInputProps}
        />
      </div>
    </div>
  );

  return (
    <>
      <div ref={insertRef} className={popoverClasses} {...insertProps}>
        {input}
      </div>
      <div ref={editRef} className={popoverClasses} {...editProps}>
        {editState.isEditing ? (
          input
        ) : (
          <div className="flex items-center">
            <button
              type="button"
              className={buttonVariants({ size: "sm", variant: "ghost" })}
              {...editButtonProps}
            >
              {t("editor:link.edit")}
            </button>
            <Separator orientation="vertical" />
            <OpenLinkButton />
            <Separator orientation="vertical" />
            <button
              type="button"
              aria-label={t("editor:link.remove")}
              className={buttonVariants({ size: "sm", variant: "ghost" })}
              {...unlinkButtonProps}
            >
              <LinkBreakIcon aria-hidden />
            </button>
          </div>
        )}
      </div>
    </>
  );
}
