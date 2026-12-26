export interface TimeChoice {
  /** Hour of the day, minute, or 0 and 12 for the half of the day. */
  value: number;
  label: string;
  disabled: boolean;
}
