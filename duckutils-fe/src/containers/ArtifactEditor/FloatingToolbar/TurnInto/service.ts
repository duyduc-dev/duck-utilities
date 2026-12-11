import { KEYS, type TElement } from "platejs";
import type { PlateEditor } from "platejs/react";

export interface TurnIntoOption {
  value: string;
  label: string;
}

export const turnIntoOptions: TurnIntoOption[] = [
  { value: KEYS.p, label: "Text" },
  { value: KEYS.h1, label: "Heading 1" },
  { value: KEYS.h2, label: "Heading 2" },
  { value: KEYS.h3, label: "Heading 3" },
  { value: KEYS.ul, label: "Bulleted list" },
  { value: KEYS.ol, label: "Numbered list" },
  { value: KEYS.listTodo, label: "To-do list" },
];

const LIST_TYPES: string[] = [KEYS.ul, KEYS.ol, KEYS.listTodo];

/** What the selected blocks are shown as: lists keep the paragraph type and carry a list style instead. */
export function currentOption(editor: PlateEditor): TurnIntoOption {
  const block = editor.api.block<TElement>();
  const node = block?.[0];
  const style = node?.[KEYS.listType] as string | undefined;
  const value = style ?? node?.type ?? KEYS.p;
  return turnIntoOptions.find((option) => option.value === value) ?? turnIntoOptions[0];
}

export function turnInto(editor: PlateEditor, type: string) {
  editor.tf.withoutNormalizing(() => {
    for (const [node, path] of editor.api.blocks<TElement>({ mode: "lowest" })) {
      if (node[KEYS.listType]) editor.tf.unsetNodes([KEYS.listType, "indent"], { at: path });
      if (LIST_TYPES.includes(type)) {
        editor.tf.setNodes({ indent: 1, listStyleType: type }, { at: path });
      } else if (node.type !== type) {
        editor.tf.setNodes({ type }, { at: path });
      }
    }
  });
}
