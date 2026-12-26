import type { ChatMessage } from "@/api/chat/models";
import { ConversationMessage } from "./ConversationMessage";

interface ConversationMessagesProps {
  messages: ChatMessage[];
}

export function ConversationMessages({ messages }: ConversationMessagesProps) {
  return (
    <ol className="flex flex-col gap-4">
      {messages.map((message) => (
        <ConversationMessage key={message.id} message={message} />
      ))}
    </ol>
  );
}
