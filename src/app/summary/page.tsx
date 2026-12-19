import { redirect } from "next/navigation";
import { SummaryWorkspace } from "@/components/summary/SummaryWorkspace";
import { loadSummaryPageData } from "@/lib/queries/summary";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface SummaryPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SummaryPage({ searchParams }: SummaryPageProps) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    redirect("/login");
  }

  const resolvedParams = await searchParams;
  const data = await loadSummaryPageData(user.id, resolvedParams.month);

  return <SummaryWorkspace data={data} />;
}
