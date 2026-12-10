/** Runs a task and returns its error message, or an empty string when it worked. */
export async function failureOf(task: () => Promise<void>): Promise<string> {
  try {
    await task();
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : "Could not send the message.";
  }
}
