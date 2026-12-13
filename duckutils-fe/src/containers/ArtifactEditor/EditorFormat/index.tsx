import type { ReactNode } from "react";
import { useLinkToolbarButton, useLinkToolbarButtonState } from "@platejs/link/react";
import { KEYS } from "platejs";
import { useEditorRef, useEditorSelector } from "platejs/react";
import { useImageUploader } from "../Image/upload";
import { insertBlock } from "../SlashInput/service";
import { currentOption, turnInto } from "../FloatingToolbar/TurnInto/service";
import type { FormatControls, TextMark } from "../models";

interface EditorFormatProps {
  children: (format: FormatControls) => ReactNode;
}

/** What can be done to the text of the open editor, and what applies where the cursor is. */
export function EditorFormat({ children }: EditorFormatProps) {
  const editor = useEditorRef();
  const uploader = useImageUploader();
  const { props: linkButton } = useLinkToolbarButton(useLinkToolbarButtonState());
  // primitives, so the commands are drawn again only when one of them changes
  const bold = useEditorSelector((state) => state.api.hasMark(KEYS.bold), []);
  const italic = useEditorSelector((state) => state.api.hasMark(KEYS.italic), []);
  const strikethrough = useEditorSelector((state) => state.api.hasMark(KEYS.strikethrough), []);
  const code = useEditorSelector((state) => state.api.hasMark(KEYS.code), []);
  const current = useEditorSelector((state) => currentOption(state).value, []);
  const quote = useEditorSelector(
    (state) => state.api.some({ match: { type: state.getType(KEYS.blockquote) } }),
    [],
  );
  const canUndo = useEditorSelector((state) => state.history.undos.length > 0, []);
  const canRedo = useEditorSelector((state) => state.history.redos.length > 0, []);

  const list = current === KEYS.ul || current === KEYS.ol || current === KEYS.listTodo;

  const run = (command: () => void) => {
    command();
    editor.tf.focus();
  };

  return children({
    marks: { bold, italic, strikethrough, code },
    link: linkButton.pressed,
    style: list ? undefined : current,
    list: list ? current : undefined,
    quote,
    canImage: !!uploader,
    undo: canUndo ? () => run(() => editor.tf.undo()) : undefined,
    redo: canRedo ? () => run(() => editor.tf.redo()) : undefined,
    toggleMark: (mark: TextMark) => run(() => editor.tf.toggleMark(editor.getType(mark))),
    editLink: () => linkButton.onClick(),
    toggleList: (type) => run(() => turnInto(editor, current === type ? KEYS.p : type)),
    toggleQuote: () =>
      run(() => editor.tf.toggleBlock(editor.getType(KEYS.blockquote), { wrap: true })),
    setStyle: (type) => run(() => turnInto(editor, type)),
    insert: (block) => {
      if (block === KEYS.img) uploader?.choose();
      else run(() => insertBlock(editor, block));
    },
  });
}
