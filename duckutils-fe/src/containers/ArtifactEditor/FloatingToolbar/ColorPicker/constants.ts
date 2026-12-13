/** A colour for text or for its background; `null` takes the colour off. */
export interface Swatch {
  /** Named by `editor:color.<name>`. */
  name:
    | "default"
    | "gray"
    | "brown"
    | "orange"
    | "yellow"
    | "green"
    | "blue"
    | "purple"
    | "pink"
    | "red"
    | "none";
  value: string | null;
}

export const TEXT_COLORS: Swatch[] = [
  { name: "default", value: null },
  { name: "gray", value: "#787774" },
  { name: "brown", value: "#9f6b53" },
  { name: "orange", value: "#d9730d" },
  { name: "yellow", value: "#cb912f" },
  { name: "green", value: "#448361" },
  { name: "blue", value: "#337ea9" },
  { name: "purple", value: "#9065b0" },
  { name: "pink", value: "#c14c8a" },
  { name: "red", value: "#d44c47" },
];

export const BACKGROUND_COLORS: Swatch[] = [
  { name: "none", value: null },
  { name: "gray", value: "#e3e2e080" },
  { name: "brown", value: "#eee0da80" },
  { name: "orange", value: "#fadec980" },
  { name: "yellow", value: "#fdecc880" },
  { name: "green", value: "#dbeddb80" },
  { name: "blue", value: "#d3e5ef80" },
  { name: "purple", value: "#e8deee80" },
  { name: "pink", value: "#f5e0e980" },
  { name: "red", value: "#ffe2dd80" },
];
