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

export interface SlashItem {
  value: string;
  label: string;
  icon: ReactNode;
  keywords?: string[];
  /** Inline items are put in the text; the others are blocks. */
  inline?: boolean;
}

export interface SlashGroup {
  group: string;
  items: SlashItem[];
}

export const slashGroups: SlashGroup[] = [
  {
    group: "Basic blocks",
    items: [
      { value: KEYS.p, label: "Text", icon: <TextAaIcon />, keywords: ["paragraph"] },
      { value: KEYS.h1, label: "Heading 1", icon: <TextHOneIcon />, keywords: ["title", "h1"] },
      { value: KEYS.h2, label: "Heading 2", icon: <TextHTwoIcon />, keywords: ["subtitle", "h2"] },
      { value: KEYS.h3, label: "Heading 3", icon: <TextHThreeIcon />, keywords: ["h3"] },
      { value: KEYS.ul, label: "Bulleted list", icon: <ListBulletsIcon />, keywords: ["ul", "-"] },
      { value: KEYS.ol, label: "Numbered list", icon: <ListNumbersIcon />, keywords: ["ol", "1"] },
      {
        value: KEYS.listTodo,
        label: "To-do list",
        icon: <ListChecksIcon />,
        keywords: ["checklist", "task", "checkbox", "[]"],
      },
      {
        value: KEYS.blockquote,
        label: "Quote",
        icon: <QuotesIcon />,
        keywords: ["blockquote", ">"],
      },
      { value: KEYS.codeBlock, label: "Code block", icon: <CodeIcon />, keywords: ["```"] },
      {
        value: KEYS.callout,
        label: "Callout",
        icon: <InfoIcon />,
        keywords: ["note", "tip", "warning", "alert", "box"],
      },
      {
        value: KEYS.toggle,
        label: "Toggle",
        icon: <CaretRightIcon />,
        keywords: ["collapse", "details", "expand", "fold"],
      },
      { value: KEYS.table, label: "Table", icon: <TableIcon /> },
      {
        value: KEYS.img,
        label: "Image",
        icon: <ImageIcon />,
        keywords: ["picture", "photo", "upload"],
      },
      { value: KEYS.hr, label: "Divider", icon: <MinusIcon />, keywords: ["line", "---"] },
    ],
  },
  {
    group: "Math",
    items: [
      {
        value: KEYS.equation,
        label: "Equation",
        icon: <RadicalIcon />,
        keywords: ["math", "latex"],
      },
      {
        value: KEYS.inlineEquation,
        label: "Inline equation",
        icon: <RadicalIcon />,
        keywords: ["math", "latex"],
        inline: true,
      },
    ],
  },
];
