import type { Translate } from "@/i18n/models";

/** An empty field is no limit. */
export const parseLimit = (text: string) => (text.trim() ? Number(text) : null);

export const limitLabel = (limit: number | null, t: Translate, language: string) =>
  limit === null ? t("admin:limits.unlimited") : limit.toLocaleString(language);
