import { createContext, useContext, type ReactNode } from "react";

/** The words the components say on their own (for screen readers). The app supplies them translated. */
export interface UiLabels {
  close: string;
  sidebarTitle: string;
  sidebarDescription: string;
  sidebarToggle: string;
}

const DEFAULT_LABELS: UiLabels = {
  close: "Close",
  sidebarTitle: "Sidebar",
  sidebarDescription: "Displays the mobile sidebar.",
  sidebarToggle: "Toggle sidebar",
};

const LabelsContext = createContext<UiLabels>(DEFAULT_LABELS);

interface UiLabelsProviderProps {
  labels: UiLabels;
  children: ReactNode;
}

export function UiLabelsProvider({ labels, children }: UiLabelsProviderProps) {
  return <LabelsContext.Provider value={labels}>{children}</LabelsContext.Provider>;
}

export function useUiLabels(): UiLabels {
  return useContext(LabelsContext);
}
