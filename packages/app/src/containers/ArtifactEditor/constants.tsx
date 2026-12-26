import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import {
  BlockquoteRules,
  BoldRules,
  CodeRules,
  HeadingRules,
  HorizontalRuleRules,
  ItalicRules,
  StrikethroughRules,
  UnderlineRules,
} from "@platejs/basic-nodes";
import {
  BlockquotePlugin,
  BoldPlugin,
  CodePlugin,
  H1Plugin,
  H2Plugin,
  H3Plugin,
  H4Plugin,
  HorizontalRulePlugin,
  ItalicPlugin,
  StrikethroughPlugin,
  UnderlinePlugin,
} from "@platejs/basic-nodes/react";
import { CodeBlockRules } from "@platejs/code-block";
import { CodeBlockPlugin, CodeLinePlugin, CodeSyntaxPlugin } from "@platejs/code-block/react";
import { CalloutPlugin } from "@platejs/callout/react";
import { FontBackgroundColorPlugin, FontColorPlugin } from "@platejs/basic-styles/react";
import { DndPlugin } from "@platejs/dnd";
import { IndentPlugin } from "@platejs/indent/react";
import { LinkRules } from "@platejs/link";
import { LinkPlugin } from "@platejs/link/react";
import { BulletedListRules, OrderedListRules, TaskListRules, isOrderedList } from "@platejs/list";
import { ListPlugin } from "@platejs/list/react";
import { MarkdownPlugin } from "@platejs/markdown";
import { MathRules } from "@platejs/math";
import { EquationPlugin, InlineEquationPlugin } from "@platejs/math/react";
import { SlashInputPlugin, SlashPlugin } from "@platejs/slash-command/react";
import {
  TableCellHeaderPlugin,
  TableCellPlugin,
  TablePlugin,
  TableRowPlugin,
} from "@platejs/table/react";
import { common, createLowlight } from "lowlight";
import { ExitBreakPlugin, KEYS, TrailingBlockPlugin, type SlateEditor } from "platejs";
import { ParagraphPlugin, createPlatePlugin } from "platejs/react";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { BlockDraggable } from "./BlockDraggable";
import { BlockList } from "./BlockList";
import { BlockquoteElement } from "./Blockquote";
import { CalloutElement } from "./Callout";
import { CodeBlockElement, CodeLineElement, CodeSyntaxLeaf } from "./CodeBlock";
import { DividerElement } from "./Divider";
import { EquationElement, InlineEquationElement } from "./Equation";
import { H1Element, H2Element, H3Element, H4Element } from "./Heading";
import { ImageElement } from "./Image";
import { InlineCodeLeaf } from "./InlineCode";
import { LinkElement } from "./Link";
import { LinkFloatingToolbar } from "./Link/LinkFloatingToolbar";
import { markdownRules, remarkDetails } from "./markdownRules";
import { ParagraphElement } from "./Paragraph";
import { SlashInputElement } from "./SlashInput";
import { TableCellElement, TableCellHeaderElement, TableElement, TableRowElement } from "./Table";
import { TogglePlugin, ToggleSummaryPlugin } from "./Toggle/plugin";

const lowlight = createLowlight(common);

const BLOCKS_WITH_INDENT: string[] = [
  KEYS.p,
  KEYS.h1,
  KEYS.h2,
  KEYS.h3,
  KEYS.blockquote,
  KEYS.codeBlock,
];

/** The blocks of a document and what the user can do in it. Markdown shortcuts are the plugins' input rules. */
export const editorPlugins = [
  ParagraphPlugin.withComponent(ParagraphElement),
  H1Plugin.configure({
    inputRules: [HeadingRules.markdown()],
    node: { component: H1Element },
    rules: { break: { empty: "reset" } },
    shortcuts: { toggle: { keys: "mod+alt+1" } },
  }),
  H2Plugin.configure({
    inputRules: [HeadingRules.markdown()],
    node: { component: H2Element },
    rules: { break: { empty: "reset" } },
    shortcuts: { toggle: { keys: "mod+alt+2" } },
  }),
  H3Plugin.configure({
    inputRules: [HeadingRules.markdown()],
    node: { component: H3Element },
    rules: { break: { empty: "reset" } },
    shortcuts: { toggle: { keys: "mod+alt+3" } },
  }),
  H4Plugin.configure({
    inputRules: [HeadingRules.markdown()],
    node: { component: H4Element },
    rules: { break: { empty: "reset" } },
    shortcuts: { toggle: { keys: "mod+alt+4" } },
  }),
  BlockquotePlugin.configure({
    inputRules: [BlockquoteRules.markdown()],
    node: { component: BlockquoteElement },
  }),
  HorizontalRulePlugin.configure({
    inputRules: [
      HorizontalRuleRules.markdown({ variant: "-" }),
      HorizontalRuleRules.markdown({ variant: "_" }),
    ],
    node: { component: DividerElement },
  }),

  BoldPlugin.configure({
    inputRules: [BoldRules.markdown({ variant: "*" }), BoldRules.markdown({ variant: "_" })],
  }),
  ItalicPlugin.configure({
    inputRules: [ItalicRules.markdown({ variant: "*" }), ItalicRules.markdown({ variant: "_" })],
  }),
  UnderlinePlugin.configure({ inputRules: [UnderlineRules.markdown()] }),
  StrikethroughPlugin.configure({
    inputRules: [StrikethroughRules.markdown()],
    shortcuts: { toggle: { keys: "mod+shift+x" } },
  }),
  CodePlugin.configure({
    inputRules: [CodeRules.markdown()],
    node: { component: InlineCodeLeaf },
    shortcuts: { toggle: { keys: "mod+e" } },
  }),

  CodeBlockPlugin.configure({
    inputRules: [CodeBlockRules.markdown({ on: "match" })],
    node: { component: CodeBlockElement },
    options: { lowlight },
  }),
  CodeLinePlugin.withComponent(CodeLineElement),
  CodeSyntaxPlugin.withComponent(CodeSyntaxLeaf),

  TablePlugin.withComponent(TableElement),
  TableRowPlugin.withComponent(TableRowElement),
  TableCellPlugin.withComponent(TableCellElement),
  TableCellHeaderPlugin.withComponent(TableCellHeaderElement),

  CalloutPlugin.withComponent(CalloutElement),
  TogglePlugin,
  ToggleSummaryPlugin,
  // a picture is a block with no text of its own; it is loaded from the artifact's images
  createPlatePlugin({
    key: KEYS.img,
    node: { isElement: true, isVoid: true, component: ImageElement },
  }),
  // text and highlight colours are marks: the toolbar sets them
  FontColorPlugin,
  FontBackgroundColorPlugin,

  InlineEquationPlugin.configure({
    inputRules: [MathRules.markdown({ variant: "$" })],
    node: { component: InlineEquationElement },
  }),
  EquationPlugin.configure({
    inputRules: [MathRules.markdown({ on: "break", variant: "$$" })],
    node: { component: EquationElement },
  }),

  LinkPlugin.configure({
    inputRules: [
      LinkRules.markdown(),
      LinkRules.autolink({ variant: "paste" }),
      LinkRules.autolink({ variant: "space" }),
      LinkRules.autolink({ variant: "break" }),
    ],
    render: { node: LinkElement, afterEditable: () => <LinkFloatingToolbar /> },
  }),

  IndentPlugin.configure({
    inject: { targetPlugins: BLOCKS_WITH_INDENT },
    options: { offset: 24 },
  }),
  ListPlugin.configure({
    inputRules: [
      BulletedListRules.markdown({ variant: "-" }),
      BulletedListRules.markdown({ variant: "*" }),
      OrderedListRules.markdown({ variant: "." }),
      OrderedListRules.markdown({ variant: ")" }),
      TaskListRules.markdown({ checked: false }),
      TaskListRules.markdown({ checked: true }),
    ],
    inject: {
      nodeProps: {
        nodeKey: KEYS.listType,
        query: ({ nodeProps }) => {
          const element = nodeProps.element;
          return !!element?.listStyleType && !isOrderedList(element);
        },
        transformProps: ({ props }) => ({
          ...props,
          role: "listitem",
          style: { ...props.style, display: "list-item" },
        }),
      },
      targetPlugins: BLOCKS_WITH_INDENT,
    },
    render: { belowNodes: BlockList },
  }),

  SlashPlugin.configure({
    options: {
      triggerQuery: (editor: SlateEditor) =>
        !editor.api.some({ match: { type: editor.getType(KEYS.codeBlock) } }),
    },
  }),
  SlashInputPlugin.withComponent(SlashInputElement),
  DndPlugin.configure({
    options: { enableScroller: true },
    render: {
      aboveNodes: BlockDraggable,
      aboveSlate: ({ children }) => <DndProvider backend={HTML5Backend}>{children}</DndProvider>,
    },
  }),
  ExitBreakPlugin.configure({
    shortcuts: {
      insert: { keys: "mod+enter" },
      insertBefore: { keys: "mod+shift+enter" },
    },
  }),
  TrailingBlockPlugin,

  MarkdownPlugin.configure({
    options: { remarkPlugins: [remarkMath, remarkGfm, remarkDetails], rules: markdownRules },
  }),
];
