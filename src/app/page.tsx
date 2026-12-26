import { redirect } from "next/navigation";
import { HomeWorkspace } from "@/components/home/HomeWorkspace";
import { loadHomePageData } from "@/lib/queries/home";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function resolveDisplayName(
  metadata: Record<string, unknown> | undefined,
  email: string | undefined,
): string {
  const rawFullName =
    typeof metadata?.full_name === "string" ? metadata.full_name.trim() : "";
  if (rawFullName) {
    return rawFullName;
  }

  const rawName =
    typeof metadata?.name === "string" ? metadata.name.trim() : "";
  if (rawName) {
    return rawName;
  }

  const prefix = (email ?? "").split("@")[0]?.trim() ?? "";
  if (prefix) {
    return prefix.charAt(0).toUpperCase() + prefix.slice(1);
  }

  return "There";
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

  const userDisplayName = resolveDisplayName(user.user_metadata, user.email);

  return (
    <HomeWorkspace
      data={data}
      userDisplayName={userDisplayName}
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
