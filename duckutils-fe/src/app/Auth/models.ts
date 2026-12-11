export type FieldErrors = Record<string, string>;

export interface UserDisplay {
  name: string;
  email: string;
  initials: string;
  avatarUrl: string | undefined;
}
