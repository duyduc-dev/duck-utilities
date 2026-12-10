import type { SVGProps } from "react";

const DUCK =
  "M9 27C16 30 26 29 32.54 24.08A9 9 0 0 1 49.2 17.2L57 20Q59 21.5 57 23L49.2 24.8C54 29 55 38 47 44C41 49 27 49 20 44C15 41 12 33 9 27ZM43 17.4a1.7 1.7 0 1 0 0 3.4a1.7 1.7 0 1 0 0-3.4ZM22 36C28 32.5 36 33.5 38.5 39C32 40.5 26 40.5 22 36Z";

/** The DuckUtils duck. It takes its colour from the text colour, so it follows the theme. */
export function Logo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="currentColor" aria-hidden {...props}>
      <path fillRule="evenodd" d={DUCK} />
    </svg>
  );
}
