/** "Jul 13", with the year once it is not this one. */
export function updatedOn(iso: string, language: string, now = new Date()) {
  const date = new Date(iso);
  return date.toLocaleDateString(language, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
