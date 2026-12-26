import { DotsThreeIcon } from "@phosphor-icons/react";
import { TablePlugin } from "@platejs/table/react";
import type { TTableCellElement, TTableElement } from "platejs";
import { PlateElement, type PlateElementProps, useEditorRef, useReadOnly } from "platejs/react";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import { useT } from "@/i18n";

function TableMenu() {
  const { t } = useT();
  const editor = useEditorRef();
  const { insert, remove } = editor.getTransforms(TablePlugin);
  const run = (action: () => void) => () => {
    action();
    editor.tf.focus();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon-xs"
            aria-label={t("editor:table.options")}
            className="absolute top-1 right-0 opacity-0 transition-opacity group-focus-within/table:opacity-100 group-hover/table:opacity-100"
          />
        }
      >
        <DotsThreeIcon weight="bold" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onClick={run(() => insert.tableRow({ before: true }))}>
          {t("editor:table.rowAbove")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => insert.tableRow())}>
          {t("editor:table.rowBelow")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => insert.tableColumn({ before: true }))}>
          {t("editor:table.columnLeft")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => insert.tableColumn())}>
          {t("editor:table.columnRight")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={run(() => remove.tableRow())}>
          {t("editor:table.deleteRow")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => remove.tableColumn())}>
          {t("editor:table.deleteColumn")}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={run(() => remove.table())}>
          {t("editor:table.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TableElement(props: PlateElementProps<TTableElement>) {
  const readOnly = useReadOnly();

  return (
    <PlateElement {...props} className="group/table relative my-3 overflow-x-auto py-1 pr-8">
      {readOnly ? null : (
        <div contentEditable={false}>
          <TableMenu />
        </div>
      )}
      <table className="w-full table-fixed border-collapse text-xs">
        <tbody>{props.children}</tbody>
      </table>
    </PlateElement>
  );
}

export function TableRowElement(props: PlateElementProps) {
  return <PlateElement {...props} as="tr" />;
}

export function TableCellElement({
  isHeader,
  ...props
}: PlateElementProps<TTableCellElement> & { isHeader?: boolean }) {
  return (
    <PlateElement
      {...props}
      as={isHeader ? "th" : "td"}
      className={
        isHeader
          ? "border bg-muted px-3 py-2 text-left font-medium *:m-0"
          : "border px-3 py-2 align-top *:m-0"
      }
      attributes={{
        ...props.attributes,
        colSpan: props.element.colSpan ?? 1,
        rowSpan: props.element.rowSpan ?? 1,
      }}
    />
  );
}

export function TableCellHeaderElement(props: PlateElementProps<TTableCellElement>) {
  return <TableCellElement {...props} isHeader />;
}
