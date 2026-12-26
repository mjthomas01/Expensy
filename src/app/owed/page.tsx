import { redirect } from "next/navigation";
import { OwedWorkspace } from "@/components/debts/OwedWorkspace";
import { loadOwedPageData } from "@/lib/queries/owed";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface OwedPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function OwedPage({ searchParams }: OwedPageProps) {
  const supabase = await createSupabaseServerClient();
  const [
    {
      data: { user },
    },
    resolvedParams,
  ] = await Promise.all([supabase.auth.getUser(), searchParams]);

  if (!user || !isAllowedUserEmail(user.email)) {
    redirect("/login");
  }

  const data = await loadOwedPageData(user.id, resolvedParams);

  return <OwedWorkspace data={data} />;
}
