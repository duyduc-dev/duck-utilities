import { GraduationCapIcon, PaintBrushIcon, SealCheckIcon, type Icon } from "@phosphor-icons/react";
import type { KnownTool } from "./models";

/** The tools with wording of their own, in `chat:tools.<name>`. */
export const KNOWN_TOOLS: KnownTool[] = [
  "calculator",
  "current_time",
  "translate_pdf",
  "web_search",
  "fetch_url",
  "read_attachment",
  "create_artifact",
  "create_file",
  "generate_image",
  "ask_illustrator",
  "ask_expert",
  "review_answer",
  "read_memory",
  "save_memory",
  "delete_memory",
  "search_chats",
];

/** Shown beside the label of the tools that are other agents. */
export const TOOL_ICONS: Record<string, Icon> = {
  ask_illustrator: PaintBrushIcon,
  ask_expert: GraduationCapIcon,
  review_answer: SealCheckIcon,
};
