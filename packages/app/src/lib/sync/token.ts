interface Claims {
  userId?: string;
  impersonatedBy?: string;
  exp?: number;
}

/** The claims of an access token, unchecked: the server does the checking. */
function claimsOf(token: string): Claims | null {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)) as Claims;
  } catch {
    return null;
  }
}

/** Whose data a token reads: the user, and the admin if it is one signed in as them. Null: no sync. */
export function scopeOf(token: string | undefined): string | null {
  const claims = token ? claimsOf(token) : null;
  return claims?.userId ? `${claims.userId}:${claims.impersonatedBy ?? ""}` : null;
}

export const expiryOf = (token: string) => claimsOf(token)?.exp ?? 0;
