// What a question to the user says: a plain title, why DuckAI wants to, and what will happen.

import { MAX_URL } from "./protocol.ts";

/** Everything shown is set as text, never as markup. */
export interface Ask {
  title: string;
  /** The AI's sentence about what it is trying to do. */
  why?: string;
  /** The button or field, or the key. */
  chip?: string;
  host: string;
  pageTitle: string;
  /** The conversation or dialog the text goes to. */
  where?: string;
  textLabel?: string;
  text?: string;
  /** Follows "DuckAI did not" once declined. */
  verb: string;
}

export const MAX_WHY = 160;
const MAX_TEXT = 300;
const MAX_NAME = 80;

// Control and direction characters can make text look like something else.
export const clean = (value: string, max = MAX_NAME) => {
  const text = value.replace(/(?![\n\t\u200d])[\p{Cc}\p{Cf}]/gu, "").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const SENDS = /\b(send|post|publish|share|repost|comment|reply)\b|gửi|đăng|chia sẻ|bình luận|trả lời/i;
const DELETES = /\b(delete|remove|discard)\b|xóa|xoá|gỡ/i;
const PAYS = /\b(buy|pay|purchase|order|checkout|subscribe|transfer)\b|mua|thanh toán|chuyển khoản/i;
const SUBMITS = /\b(submit|apply)\b|ứng tuyển/i;
const CHANGES =
  /\b(save|confirm|accept|connect|follow|unfollow|unsubscribe|invite|endorse|log ?out|sign ?out|deactivate)\b|lưu|xác nhận|chấp nhận|kết nối|theo dõi|mời/i;

/** The kind of a button by its name, for the title and for which text to show. */
export function clickTitle(name: string, submits = false) {
  if (SENDS.test(name)) return "Send this message?";
  if (DELETES.test(name)) return "Delete this?";
  if (PAYS.test(name)) return "Pay or buy?";
  if (submits || SUBMITS.test(name)) return "Submit this form?";
  if (CHANGES.test(name)) return "Confirm this change?";
  return name ? `Click “${clean(name, 40)}”?` : "Click this unnamed element?";
}

/** Whether what is in the text field goes off with the click. */
export const sendsText = (name: string, submits = false) => submits || SENDS.test(name) || SUBMITS.test(name);

interface Page {
  url: string;
  title: string;
}

/** The fields every question has, from the tab it is about. */
export function about(page: Page, title: string, verb: string, rest: Partial<Ask> = {}): Ask {
  const host = URL.canParse(page.url) ? new URL(page.url).hostname : "";
  return {
    ...rest,
    title,
    verb,
    host,
    pageTitle: clean(page.title),
    chip: rest.chip === undefined ? undefined : clean(rest.chip, 60),
    where: rest.where ? clean(rest.where) : undefined,
    // an address is shown whole: what it carries is the thing to check
    text: rest.text ? clean(rest.text, rest.textLabel === "Address" ? MAX_URL : MAX_TEXT) : undefined,
  };
}
