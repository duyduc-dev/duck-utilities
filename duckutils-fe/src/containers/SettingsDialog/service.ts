import type { Translate } from "@/i18n/models";
import type { SectionEntry, Shows } from "./models";

/** Without case or accents, so "tai khoan" finds "Tài khoản". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d");

const found = (text: string, query: string) => plain(text).includes(plain(query.trim()));

/** The sections whose name, or one of whose settings, has what is searched for. */
export const searchSections = (sections: SectionEntry[], query: string, t: Translate) =>
  sections.filter(({ labelKey, settings }) =>
    [labelKey, ...settings].some((key) => found(t(key), query)),
  );

/** All the settings of a section found by its name; otherwise those found by their own. */
export const settingFilter =
  (section: SectionEntry, query: string, t: Translate): Shows =>
  (labelKey) =>
    found(t(section.labelKey), query) || found(t(labelKey), query);
