export interface Choice<Value extends string> {
  value: Value;
  label: string;
}

/** A number of days from now, or a date typed in. */
export type ExpiryChoice = "1" | "7" | "30" | "custom";
