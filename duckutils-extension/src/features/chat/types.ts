import type { PageElement } from "../../lib/page/list.ts";


export interface Reply {
  text: string;
  image?: string;
  elements?: PageElement[];
  failed?: boolean;
}

export type Message = { id: string } & ({ role: "user"; text: string } | ({ role: "assistant" } & Reply));
