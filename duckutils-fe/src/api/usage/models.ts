export interface UsageCounts {
  chats: number;
  messages: number;
  documents: number;
}

/** What the user made today, in the last 7 days and in the last 30, by the days of their time zone. */
export interface Usage {
  today: UsageCounts;
  week: UsageCounts;
  month: UsageCounts;
  storageBytes: number;
}
