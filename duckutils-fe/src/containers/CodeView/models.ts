/** A piece of highlighted code: text, or a marked stretch of it. */
export interface CodeNode {
  type: string;
  value?: string;
  properties?: { className?: unknown };
  children?: CodeNode[];
}
