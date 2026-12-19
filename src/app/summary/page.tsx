import { BarChart3 } from "lucide-react";
import { PlaceholderTabPage } from "@/components/layout/PlaceholderTabPage";

export default function SummaryPage() {
  return (
    <PlaceholderTabPage
      title="Summary"
      phaseLabel="Phase 6"
      description="In-app monthly summary cards, category pie chart (tap to filter), previous-month comparison with Same days / Full month toggle, and 6-month trend."
      icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
    />
  );
}
