import { createFileRoute } from "@tanstack/react-router";
import { ConversationPage } from "@/app/Admin/Conversation";

export const Route = createFileRoute("/_main/admin/conversations/$id")({
  component: ConversationRoute,
});

function ConversationRoute() {
  const { id } = Route.useParams();

  return <ConversationPage id={id} />;
}
