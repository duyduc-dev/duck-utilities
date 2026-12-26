import { useState } from "react";
import { GlobeIcon } from "@phosphor-icons/react";

interface SiteIconProps {
  /** The site's own icon; empty for the globe. */
  iconUrl: string;
}

/** The icon of the site, or a globe when there is none or it does not load. Never an icon from another service. */
export function SiteIcon({ iconUrl }: SiteIconProps) {
  const [failed, setFailed] = useState(false);

  function handleError() {
    setFailed(true);
  }

  if (!iconUrl || failed) {
    return <GlobeIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
  }
  return (
    <img
      src={iconUrl}
      alt=""
      referrerPolicy="no-referrer"
      onError={handleError}
      className="size-4 shrink-0"
    />
  );
}
