import * as React from "react";

function readStoredValue<T>(key: string, initialValue: T): T {
  if (typeof window === "undefined") {
    return initialValue;
  }
  try {
    const item = window.localStorage.getItem(key);
    return item ? JSON.parse(item) : initialValue;
  } catch (error) {
    console.warn(`Error reading localStorage key "${key}":`, error);
    return initialValue;
  }
}

/** The new value, or null if the update function threw. */
function resolveUpdate<T>(
  key: string,
  update: T | ((val: T) => T),
  current: T,
): { value: T } | null {
  try {
    return { value: update instanceof Function ? update(current) : update };
  } catch (error) {
    console.warn(`Error setting localStorage key "${key}":`, error);
    return null;
  }
}

function writeStoredValue<T>(key: string, value: T): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`Error setting localStorage key "${key}":`, error);
  }
}

export function useLocalStorage<T>(key: string, initialValue: T) {
  const [storedValue, setStoredValue] = React.useState<T>(() => readStoredValue(key, initialValue));

  const setValue = (value: T | ((val: T) => T)) => {
    const next = resolveUpdate(key, value, storedValue);
    if (!next) {
      return;
    }
    setStoredValue(next.value);
    writeStoredValue(key, next.value);
  };

  return [storedValue, setValue] as const;
}
