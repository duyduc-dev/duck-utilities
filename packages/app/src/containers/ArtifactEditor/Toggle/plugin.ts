import { KEYS, NodeApi, PathApi, type TElement } from "platejs";
import { createPlatePlugin } from "platejs/react";
import { ToggleElement, ToggleSummaryElement } from "./index";

/** The title of a toggle: the first child of it. With a `level` it is a toggle heading. */
export const TOGGLE_SUMMARY = "toggle_summary";

/**
 * Keeps a toggle in shape: its first child is the title, the other children are content, and there is always some
 * content to type in. A title anywhere else (Enter in the title makes a second one) becomes a paragraph.
 */
export const TogglePlugin = createPlatePlugin({
  key: KEYS.toggle,
  node: { isElement: true, component: ToggleElement },
}).overrideEditor(({ editor, tf: { normalizeNode } }) => ({
  transforms: {
    normalizeNode([node, path]) {
      const element = node as TElement;

      if (element.type === KEYS.toggle) {
        const children = element.children as TElement[];
        if (children[0]?.type !== TOGGLE_SUMMARY) {
          editor.tf.setNodes({ type: TOGGLE_SUMMARY }, { at: path.concat(0) });
          return;
        }
        const extraTitle = children.findIndex(
          (child, index) => index > 0 && child.type === TOGGLE_SUMMARY,
        );
        if (extraTitle > 0) {
          editor.tf.setNodes({ type: KEYS.p, level: undefined }, { at: path.concat(extraTitle) });
          return;
        }
        if (children.length === 1) {
          editor.tf.insertNodes(editor.api.create.block({ type: KEYS.p }), { at: path.concat(1) });
          return;
        }
      }

      if (element.type === TOGGLE_SUMMARY && path.length > 0) {
        const parent = path.length > 1 ? NodeApi.get<TElement>(editor, PathApi.parent(path)) : null;
        if (parent?.type !== KEYS.toggle) {
          editor.tf.setNodes({ type: KEYS.p, level: undefined }, { at: path });
          return;
        }
      }

      normalizeNode([node, path]);
    },
  },
}));

export const ToggleSummaryPlugin = createPlatePlugin({
  key: TOGGLE_SUMMARY,
  node: { isElement: true, component: ToggleSummaryElement },
});
