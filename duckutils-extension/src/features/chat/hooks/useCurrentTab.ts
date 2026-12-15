import { useEffect, useState } from "react";

/** The title of the tab the next command will act on. */
export function useCurrentTab() {
  const [title, setTitle] = useState("");

  useEffect(() => {
    const read = async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      setTitle(tab?.title ?? "");
    };
    void read();
    chrome.tabs.onActivated.addListener(read);
    chrome.tabs.onUpdated.addListener(read);
    return () => {
      chrome.tabs.onActivated.removeListener(read);
      chrome.tabs.onUpdated.removeListener(read);
    };
  }, []);

  return title;
}
