import { BookOpenIcon, GithubLogoIcon, GlobeIcon } from "@phosphor-icons/react";
import type { ComponentType, SVGProps } from "react";
import { cn } from "@/lib/utils";

export function NpmLogoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M1.763 0C.786 0 0 .786 0 1.763v20.474C0 23.214.786 24 1.763 24h20.474c.977 0 1.763-.786 1.763-1.763V1.763C24 .786 23.214 0 22.237 0zM5.13 5.323l13.837.019-.009 13.836h-3.464l.01-10.382h-3.456L12.04 19.17H5.113z" />
    </svg>
  );
}

interface ISiteLink {
  label: string;
  href: string;
  Icon: ComponentType<{ className?: string }>;
}

export const SITE_LINKS: ISiteLink[] = [
  { label: "Website", href: "https://duckutils.dev", Icon: GlobeIcon },
  { label: "Docs", href: "https://docs.duckutils.dev", Icon: BookOpenIcon },
  { label: "GitHub", href: "https://github.com/duyduc-dev/duck-utilities", Icon: GithubLogoIcon },
  { label: "npm", href: "https://www.npmjs.com/package/duckutils", Icon: NpmLogoIcon },
];

export function SiteLinks({ showLabels = false, className }: { showLabels?: boolean; className?: string }) {
  return (
    <nav aria-label="duckutils on the web" data-tour="site-links" className={cn("flex items-center gap-0.5", className)}>
      {SITE_LINKS.map(({ label, href, Icon }) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={`${label} (opens in a new tab)`}
          aria-label={`${label} (opens in a new tab)`}
          className="flex h-7 items-center gap-1.5 rounded px-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Icon className="size-4 shrink-0" />
          {showLabels ? <span className="hidden sm:inline">{label}</span> : null}
        </a>
      ))}
    </nav>
  );
}