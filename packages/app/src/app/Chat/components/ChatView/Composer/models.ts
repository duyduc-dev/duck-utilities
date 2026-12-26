/** A document picked with @, whose name is in the text. */
export interface Mention {
  id: string;
  title: string;
}

export interface ComposerHandle {
  /** Puts a message the server refused back in the box. */
  giveBack: (text: string) => void;
  /** Adds files as the attach button does: the same checks, limits and messages. */
  attach: (files: File[]) => void;
}
