import { insertCodeBlock } from "@platejs/code-block";
import { insertEquation, insertInlineEquation } from "@platejs/math";
import { TablePlugin } from "@platejs/table/react";
import { KEYS, PathApi, type TElement } from "platejs";
import type { PlateEditor } from "platejs/react";
import { TOGGLE_SUMMARY } from "../Toggle/plugin";

const LIST_TYPES: string[] = [KEYS.ul, KEYS.ol, KEYS.listTodo];

const CONTAINER_TYPES: string[] = [KEYS.blockquote, KEYS.callout, KEYS.toggle];

function insertList(editor: PlateEditor, type: string) {
  editor.tf.insertNodes(editor.api.create.block({ indent: 1, listStyleType: type }), {
    select: true,
  });
}

const emptyBlock = (type: string) => ({ type, children: [{ text: "" }] });

/** Blocks that hold other blocks: what a new one is made of. A toggle starts with its title and one paragraph. */
function containerOf(type: string) {
  if (type === KEYS.toggle) {
    return { type, children: [emptyBlock(TOGGLE_SUMMARY), emptyBlock(KEYS.p)] };
  }
  if (type === KEYS.callout) return { type, variant: "note", children: [emptyBlock(KEYS.p)] };
  return { type, children: [emptyBlock(KEYS.p)] };
}

function insertContainer(editor: PlateEditor, type: string, at: number[]) {
  editor.tf.insertNodes(containerOf(type), { at });
  const start = editor.api.start(at.concat([0]));
  if (start) editor.tf.select(start);
}

/** The kind a block counts as when it is compared with the one being inserted: lists are told apart by style. */
function blockKind(block: TElement): string {
  const listType = block[KEYS.listType];
  if (!listType) return block.type;
  return listType === KEYS.ol || listType === KEYS.listTodo ? listType : KEYS.ul;
}

/** Puts a block of `type` at the cursor; an empty paragraph is replaced instead of left behind. */
export function insertBlock(editor: PlateEditor, type: string) {
  editor.tf.withoutNormalizing(() => {
    const block = editor.api.block();
    if (!block) return;
    const [node, path] = block;
    const empty = editor.api.isEmpty(node);
    const sameKind = blockKind(node as TElement) === type;
    if (empty && sameKind) return;

    if (CONTAINER_TYPES.includes(type)) {
      const next = PathApi.next(path);
      insertContainer(editor, type, next);
      if (empty) editor.tf.removeNodes({ at: path });
      return;
    }

    if (LIST_TYPES.includes(type)) {
      insertList(editor, type);
    } else if (type === KEYS.codeBlock) {
      insertCodeBlock(editor, { select: true });
    } else if (type === KEYS.equation) {
      insertEquation(editor, { select: true });
    } else if (type === KEYS.table) {
      editor.getTransforms(TablePlugin).insert.table({}, { select: true });
    } else {
      editor.tf.insertNodes(editor.api.create.block({ type }), {
        at: PathApi.next(path),
        select: true,
      });
    }

    if (!sameKind) editor.tf.removeNodes({ previousEmptyBlock: true });
  });
}

export function insertInline(editor: PlateEditor, type: string) {
  if (type === KEYS.inlineEquation) insertInlineEquation(editor, "", { select: true });
}
