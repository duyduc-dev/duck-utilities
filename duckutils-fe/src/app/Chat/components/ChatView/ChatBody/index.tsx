import type { ReactNode } from "react";
import { EmptyHeading } from "@/app/Chat/components/EmptyState";
import { Button } from "@/components/Button";
import { Skeleton } from "@/components/Skeleton";

interface ChatBodyProps {
  /** Why the chat cannot be shown, if so. */
  loadError: string;
  loading: boolean;
  /** No messages yet. */
  empty: boolean;
  onNew: () => void;
  /** The conversation. */
  children: ReactNode;
}

/** Above the box: the conversation, or what stands in its place. */
export function ChatBody({ loadError, loading, empty, onNew, children }: ChatBodyProps) {
  if (loadError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p role="alert">{loadError}</p>
        <Button onClick={onNew}>New chat</Button>
      </div>
    );
  }
  if (loading) {
    return (
      <div className="flex-1 p-6">
        <Skeleton className="mx-auto h-32 w-full max-w-3xl" aria-label="Loading chat" />
      </div>
    );
  }
  return empty ? <EmptyHeading /> : children;
}
