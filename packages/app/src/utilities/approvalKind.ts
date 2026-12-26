/** What a click is about, from what the element says; it picks the words of the question on the card. */
export enum ApprovalKind {
  Send = "send",
  Delete = "delete",
  Pay = "pay",
  Submit = "submit",
  Other = "other",
}

// the same words the extension's own dialog goes by, with Vietnamese ones for the pages the users read
const SEND = /\b(send|post|reply|comment|publish|tweet|share)\b|gửi|đăng|trả lời|bình luận/i;
const DELETE = /\b(delete|remove|erase|discard|clear all)\b|xóa|xoá|gỡ/i;
const PAY =
  /\b(pay|buy|purchase|checkout|check out|place order|order now|subscribe)\b|thanh toán|mua|đặt hàng/i;
const SUBMIT = /\b(submit|apply|sign up|register)\b|nộp|đăng ký/i;

export function kindOf(label: string): ApprovalKind {
  if (DELETE.test(label)) return ApprovalKind.Delete;
  if (PAY.test(label)) return ApprovalKind.Pay;
  if (SEND.test(label)) return ApprovalKind.Send;
  if (SUBMIT.test(label)) return ApprovalKind.Submit;
  return ApprovalKind.Other;
}
