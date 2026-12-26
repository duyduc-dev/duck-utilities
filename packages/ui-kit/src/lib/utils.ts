import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// the sizes added in globals.css: unknown ones would be read as text colours
const twMerge = extendTailwindMerge({ extend: { theme: { text: ["title", "composer", "chat"] } } });

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
