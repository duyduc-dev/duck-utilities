import { useEffect, useRef, useState, type DragEvent } from "react";

/** Only a drag that carries files counts: text and elements dragged inside the page do not. */
const hasFiles = (event: DragEvent | globalThis.DragEvent) =>
  !!event.dataTransfer && [...event.dataTransfer.types].includes("Files");

/**
 * Takes files dropped anywhere over an area. `isOver` is true while files are dragged over it; a counter of the
 * enters and leaves keeps it from flickering as the pointer crosses the elements inside. Elsewhere in the page a
 * dropped file does nothing instead of being opened by the browser, for as long as this is in use.
 */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [isOver, setIsOver] = useState(false);
  const depth = useRef(0);

  function reset() {
    depth.current = 0;
    setIsOver(false);
  }

  function handleDragEnter(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth.current += 1;
    setIsOver(true);
  }

  function handleDragOver(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }

  function handleDragLeave(event: DragEvent) {
    if (!hasFiles(event)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setIsOver(false);
  }

  function handleDrop(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    reset();
    const files = [...event.dataTransfer.files];
    if (files.length > 0) onFiles(files);
  }

  // the browser opens a file dropped where nothing takes it: not in this page
  useEffect(() => {
    function stop(event: globalThis.DragEvent) {
      if (hasFiles(event)) event.preventDefault();
    }
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  // Escape lets go of the overlay; the drag itself goes on
  useEffect(() => {
    if (!isOver) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        depth.current = 0;
        setIsOver(false);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOver]);

  return {
    isOver,
    handlers: {
      onDragEnter: handleDragEnter,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDrop: handleDrop,
    },
  };
}
