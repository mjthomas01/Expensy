import { redirect } from "next/navigation";
import { HomeWorkspace } from "@/components/home/HomeWorkspace";
import { loadHomePageData } from "@/lib/queries/home";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    redirect("/login");
  }

  const resolvedParams = await searchParams;
  const data = await loadHomePageData(
    user.id,
    user.email ?? "",
    resolvedParams.month,
  );
  const openEditPlanInitially = resolvedParams.editPlan === "1";
  const rawCategory = Array.isArray(resolvedParams.category)
    ? resolvedParams.category[0]
    : resolvedParams.category;
  const initialCategoryFilterId =
    rawCategory && rawCategory.trim() !== "" ? rawCategory.trim() : null;

  return (
    <HomeWorkspace
      data={data}
      openEditPlanInitially={openEditPlanInitially}
      initialCategoryFilterId={initialCategoryFilterId}
    />
  );
}
