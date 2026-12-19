import { Users } from "lucide-react";
import { PlaceholderTabPage } from "@/components/layout/PlaceholderTabPage";

export default function OwedPage() {
  return (
    <PlaceholderTabPage
      title="Owed"
      phaseLabel="Phase 4"
      description="Track money owed to you, money you owe, split expenses, petrol splits, and 'Someone paid for me' entries with two-way net positions."
      icon={<Users className="h-6 w-6" aria-hidden="true" />}
    />
  );
}
