import type { TListElement } from "platejs";
import { isOrderedList } from "@platejs/list";
import { useTodoListElement, useTodoListElementState } from "@platejs/list/react";
import type { PlateElementProps, RenderNodeWrapper } from "platejs/react";
import { useReadOnly } from "platejs/react";
import { Checkbox } from "@duckutils/ui-kit/components/Checkbox";
import { cn } from "@duckutils/ui-kit/lib/utils";
import { useT } from "@/i18n";

function TodoMarker(props: PlateElementProps) {
  const { t } = useT();
  const state = useTodoListElementState({ element: props.element });
  const { checkboxProps } = useTodoListElement(state);
  const readOnly = useReadOnly();

  return (
    <div contentEditable={false}>
      <Checkbox
        className={cn("absolute top-1 -left-6", readOnly && "pointer-events-none")}
        checked={checkboxProps.checked}
        onCheckedChange={checkboxProps.onCheckedChange}
        aria-label={t("common:actions.done")}
      />
    </div>
  );
}

function List(props: PlateElementProps) {
  const { listStart, listStyleType } = props.element as TListElement;
  const todo = listStyleType === "todo";
  const Tag = isOrderedList(props.element) ? "ol" : "ul";

  return (
    <Tag className="relative m-0 p-0" style={{ listStyleType }} start={listStart}>
      {todo ? <TodoMarker {...props} /> : null}
      <li
        className={cn(
          todo && "list-none",
          todo && props.element.checked ? "text-muted-foreground line-through" : "",
        )}
      >
        {props.children}
      </li>
    </Tag>
  );
}

// Only numbered and to-do items need a wrapper: bullets are plain blocks shown as list items by the list plugin
export const BlockList: RenderNodeWrapper = (props) => {
  if (!props.element.listStyleType) return;
  if (!isOrderedList(props.element)) return;

  return (wrapped) => <List {...wrapped} />;
};
