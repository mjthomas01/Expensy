import type { SupabaseClient } from "@supabase/supabase-js";
import type { Person } from "@/types/database";

export type PersonSelection =
  | { mode: "existing"; personId: string }
  | { mode: "new"; name: string };

/**
 * Resolves a PersonSelection to a persisted `public.people` UUID.
 * If the user chose `+ Add a new name...`, looks up case-insensitively first
 * (avoiding duplicate rows) and otherwise inserts the new person.
 */
export async function resolveOrCreatePerson(
  supabase: SupabaseClient,
  userId: string,
  selection: PersonSelection,
  knownPeople: readonly Person[],
): Promise<{ person: Person | null; error: string | null }> {
  if (selection.mode === "existing") {
    const existing = knownPeople.find((p) => p.id === selection.personId);
    if (existing) {
      return { person: existing, error: null };
    }
    const { data, error } = await supabase
      .from("people")
      .select("id, user_id, name, created_at")
      .eq("id", selection.personId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !data) {
      return {
        person: null,
        error: error?.message ?? "Selected person was not found.",
      };
    }
    return { person: data as Person, error: null };
  }

  const trimmed = selection.name.trim();
  if (!trimmed) {
    return { person: null, error: "Enter a person's name." };
  }
  if (trimmed.length > 60) {
    return { person: null, error: "Name must be 60 characters or fewer." };
  }

  const lowerMatch = knownPeople.find(
    (p) => p.name.trim().toLowerCase() === trimmed.toLowerCase(),
  );
  if (lowerMatch) {
    return { person: lowerMatch, error: null };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("people")
    .insert({ user_id: userId, name: trimmed })
    .select("id, user_id, name, created_at")
    .single();

  if (!insertError && inserted) {
    return { person: inserted as Person, error: null };
  }

  // Handle unique constraint collision (23505) gracefully via case-insensitive re-fetch.
  if (insertError?.code === "23505") {
    const { data: existingRows, error: fetchError } = await supabase
      .from("people")
      .select("id, user_id, name, created_at")
      .eq("user_id", userId);

    if (!fetchError && existingRows) {
      const matched = (existingRows as Person[]).find(
        (p) => p.name.trim().toLowerCase() === trimmed.toLowerCase(),
      );
      if (matched) {
        return { person: matched, error: null };
      }
    }
  }

  return {
    person: null,
    error: insertError?.message ?? "Could not save this person's name.",
  };
}
