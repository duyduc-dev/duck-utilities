import { createContext, useContext, type ReactNode } from "react";
import type { Platform } from "./models";
import { getPlatform } from "./registry";

const PlatformContext = createContext<Platform | null>(null);

interface PlatformProviderProps {
  platform: Platform;
  children: ReactNode;
}

export function PlatformProvider({ platform, children }: PlatformProviderProps) {
  return <PlatformContext.Provider value={platform}>{children}</PlatformContext.Provider>;
}

/** The platform of the app, from the provider or, without one, the one set at start. */
export function usePlatform(): Platform {
  return useContext(PlatformContext) ?? getPlatform();
}
