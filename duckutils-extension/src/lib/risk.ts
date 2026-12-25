// In "auto" mode, which steps still stop to ask. Plain rules, not a judgment of what the page means.

// Words on a button that sends, deletes, pays or changes an account (English and Vietnamese).
const RISKY_LABEL =
  /\b(send|post|publish|share|repost|comment|reply|delete|remove|discard|buy|pay|purchase|order|checkout|subscribe|unsubscribe|submit|save|confirm|accept|connect|follow|unfollow|invite|apply|transfer|endorse|log ?out|sign ?out|deactivate)\b|gửi|đăng|chia sẻ|bình luận|trả lời|xóa|xoá|gỡ|mua|thanh toán|chuyển|lưu|xác nhận|chấp nhận|kết nối|theo dõi|mời|ứng tuyển/i;

// An address this long after "?" can carry page data away to another site.
const LONG_QUERY = 200;

export interface ElementFacts {
  name: string;
  /** A password, card or one-time code field. */
  secret: boolean;
  /** A button that sends a form (a search box's does not count). */
  submits: boolean;
}

/** An element with no name is unknown, so it is asked about. */
export const riskyClick = ({ name, submits }: ElementFacts) => !name || submits || RISKY_LABEL.test(name);

/** A new line can send what was typed. */
export const riskyType = ({ secret }: ElementFacts, text: string) => secret || /[\r\n]/.test(text);

export function riskyAddress(address: string) {
  const { search, hash, username, password } = new URL(address);
  return search.length + hash.length > LONG_QUERY || !!username || !!password;
}
