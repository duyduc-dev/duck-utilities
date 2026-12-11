/** A colour for text or for its background; `null` takes the colour off. */
export interface Swatch {
  label: string;
  value: string | null;
}

export const TEXT_COLORS: Swatch[] = [
  { label: "Default", value: null },
  { label: "Gray", value: "#787774" },
  { label: "Brown", value: "#9f6b53" },
  { label: "Orange", value: "#d9730d" },
  { label: "Yellow", value: "#cb912f" },
  { label: "Green", value: "#448361" },
  { label: "Blue", value: "#337ea9" },
  { label: "Purple", value: "#9065b0" },
  { label: "Pink", value: "#c14c8a" },
  { label: "Red", value: "#d44c47" },
];

export const BACKGROUND_COLORS: Swatch[] = [
  { label: "No highlight", value: null },
  { label: "Gray", value: "#e3e2e080" },
  { label: "Brown", value: "#eee0da80" },
  { label: "Orange", value: "#fadec980" },
  { label: "Yellow", value: "#fdecc880" },
  { label: "Green", value: "#dbeddb80" },
  { label: "Blue", value: "#d3e5ef80" },
  { label: "Purple", value: "#e8deee80" },
  { label: "Pink", value: "#f5e0e980" },
  { label: "Red", value: "#ffe2dd80" },
];
