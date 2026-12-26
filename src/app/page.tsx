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
  const [
    {
      data: { user },
    },
    resolvedParams,
  ] = await Promise.all([supabase.auth.getUser(), searchParams]);

  if (!user || !isAllowedUserEmail(user.email)) {
    redirect("/login");
  }

  const data = await loadHomePageData(
    user.id,
    user.email ?? "",
    resolvedParams.month,
  );
  const openEditPlanInitially = resolvedParams.editPlan === "1";
  const openSalaryPromptInitially = resolvedParams.salaryPrompt === "1";
  const pickSingle = (value: string | string[] | undefined): string | null => {
    const raw = Array.isArray(value) ? value[0] : value;
    return raw && raw.trim() !== "" ? raw.trim() : null;
  };
  const initialCategoryFilterId = pickSingle(resolvedParams.category);
  const initialEditExpenseId = pickSingle(resolvedParams.editExpense);
  const initialEditPetrolSplitId = pickSingle(resolvedParams.editPetrolSplit);
  const initialEditSalaryId = pickSingle(resolvedParams.editSalary);
  const initialEditTransferId = pickSingle(resolvedParams.editTransfer);

  return (
    <HomeWorkspace
      data={data}
      openEditPlanInitially={openEditPlanInitially}
      openSalaryPromptInitially={openSalaryPromptInitially}
      initialCategoryFilterId={initialCategoryFilterId}
      initialEditExpenseId={initialEditExpenseId}
      initialEditPetrolSplitId={initialEditPetrolSplitId}
      initialEditSalaryId={initialEditSalaryId}
      initialEditTransferId={initialEditTransferId}
    />
  );
}
