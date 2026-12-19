import { MessageSquare } from "lucide-react";
import { PlaceholderTabPage } from "@/components/layout/PlaceholderTabPage";

export default function ChatPage() {
  return (
    <PlaceholderTabPage
      title="Chat"
      phaseLabel="Phase 7"
      description="Natural-language AI expense logging wired directly into your live database with confirmation receipts and inline edit or undo actions."
      icon={<MessageSquare className="h-6 w-6" aria-hidden="true" />}
    />
  );
}
