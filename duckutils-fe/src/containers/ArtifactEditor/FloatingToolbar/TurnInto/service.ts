import { KEYS, type TElement } from "platejs";
import type { PlateEditor } from "platejs/react";
import type { TextKey } from "@/i18n/models";

export interface TurnIntoOption {
  value: string;
  labelKey: TextKey;
}

export const turnIntoOptions: TurnIntoOption[] = [
  { value: KEYS.p, labelKey: "editor:blocks.text" },
  { value: KEYS.h1, labelKey: "editor:blocks.heading_1" },
  { value: KEYS.h2, labelKey: "editor:blocks.heading_2" },
  { value: KEYS.h3, labelKey: "editor:blocks.heading_3" },
  { value: KEYS.h4, labelKey: "editor:blocks.heading_4" },
  { value: KEYS.ul, labelKey: "editor:blocks.bulleted_list" },
  { value: KEYS.ol, labelKey: "editor:blocks.numbered_list" },
  { value: KEYS.listTodo, labelKey: "editor:blocks.todo_list" },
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
