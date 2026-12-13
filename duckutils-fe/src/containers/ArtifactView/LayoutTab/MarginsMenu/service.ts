import type { Margins } from "./models";

/** The same margin on all four sides. */
export const same = (value: number): Margins => ({
  marginTop: value,
  marginBottom: value,
  marginLeft: value,
  marginRight: value,
});

/** The margins of a setup, without the rest of it. */
export const marginsOf = ({ marginTop, marginBottom, marginLeft, marginRight }: Margins) => ({
  marginTop,
  marginBottom,
  marginLeft,
  marginRight,
});
