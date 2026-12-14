import type { ReactNode } from "react";
import {
  CaretRightIcon,
  CodeIcon,
  ImageIcon,
  InfoIcon,
  ListBulletsIcon,
  ListChecksIcon,
  ListNumbersIcon,
  MinusIcon,
  QuotesIcon,
  RadicalIcon,
  TableIcon,
  TextAaIcon,
  TextHOneIcon,
  TextHThreeIcon,
  TextHTwoIcon,
} from "@phosphor-icons/react";
import { KEYS } from "platejs";
import type { TextKey } from "@/i18n/models";

export interface SlashItem {
  value: string;
  labelKey: TextKey;
  icon: ReactNode;
  keywords?: string[];
  /** Inline items are put in the text; the others are blocks. */
  inline?: boolean;
}

export interface SlashGroup {
  group: TextKey;
  items: SlashItem[];
}

export const slashGroups: SlashGroup[] = [
  {
    group: "editor:blocks.basic",
    items: [
      {
        value: KEYS.p,
        labelKey: "editor:blocks.text",
        icon: <TextAaIcon />,
        keywords: ["paragraph"],
      },
      {
        value: KEYS.h1,
        labelKey: "editor:blocks.heading_1",
        icon: <TextHOneIcon />,
        keywords: ["title", "h1"],
      },
      {
        value: KEYS.h2,
        labelKey: "editor:blocks.heading_2",
        icon: <TextHTwoIcon />,
        keywords: ["subtitle", "h2"],
      },
      {
        value: KEYS.h3,
        labelKey: "editor:blocks.heading_3",
        icon: <TextHThreeIcon />,
        keywords: ["h3"],
      },
      {
        value: KEYS.ul,
        labelKey: "editor:blocks.bulleted_list",
        icon: <ListBulletsIcon />,
        keywords: ["ul", "-"],
      },
      {
        value: KEYS.ol,
        labelKey: "editor:blocks.numbered_list",
        icon: <ListNumbersIcon />,
        keywords: ["ol", "1"],
      },
      {
        value: KEYS.listTodo,
        labelKey: "editor:blocks.todo_list",
        icon: <ListChecksIcon />,
        keywords: ["checklist", "task", "checkbox", "[]"],
      },
      {
        value: KEYS.blockquote,
        labelKey: "editor:blocks.quote",
        icon: <QuotesIcon />,
        keywords: ["blockquote", ">"],
      },
      {
        value: KEYS.codeBlock,
        labelKey: "editor:blocks.code_block",
        icon: <CodeIcon />,
        keywords: ["```"],
      },
      {
        value: KEYS.callout,
        labelKey: "editor:blocks.callout",
        icon: <InfoIcon />,
        keywords: ["note", "tip", "warning", "alert", "box"],
      },
      {
        value: KEYS.toggle,
        labelKey: "editor:blocks.toggle",
        icon: <CaretRightIcon />,
        keywords: ["collapse", "details", "expand", "fold"],
      },
      { value: KEYS.table, labelKey: "editor:blocks.table", icon: <TableIcon /> },
      {
        value: KEYS.img,
        labelKey: "editor:blocks.image",
        icon: <ImageIcon />,
        keywords: ["picture", "photo", "upload"],
      },
      {
        value: KEYS.hr,
        labelKey: "editor:blocks.divider",
        icon: <MinusIcon />,
        keywords: ["line", "---"],
      },
    ],
  },
  {
    group: "editor:blocks.math",
    items: [
      {
        value: KEYS.equation,
        labelKey: "editor:blocks.equation",
        icon: <RadicalIcon />,
        keywords: ["math", "latex"],
      },
      {
        value: KEYS.inlineEquation,
        labelKey: "editor:blocks.inline_equation",
        icon: <RadicalIcon />,
        keywords: ["math", "latex"],
        inline: true,
      },
    ],
  },
];
