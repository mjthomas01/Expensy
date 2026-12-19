import type { RpcErrorCode } from "@/types/database";

export interface MappedSupabaseError {
  code: RpcErrorCode | "UNIQUE_VIOLATION" | "UNKNOWN";
  message: string;
}

const KNOWN_CODES: ReadonlySet<RpcErrorCode> = new Set([
  "AUTHENTICATION_REQUIRED",
  "REPAID_SHARE_LOCKED",
  "OFFSET_DEBT_LOCKED",
  "PETROL_SPLITS_EXCEED_TOTAL",
  "PETROL_EXPENSE_HAS_SPLITS",
  "REPAYMENT_EXCEEDS_REMAINING",
  "VALIDATION_ERROR",
  "NOT_FOUND",
]);

interface SupabaseLikeError {
  code?: string;
  message?: string;
  hint?: string | null;
}

export function mapSupabaseError(
  error: SupabaseLikeError | null | undefined,
  fallbackMessage = "Something went wrong. Please try again.",
): MappedSupabaseError {
  if (!error) {
    return { code: "UNKNOWN", message: fallbackMessage };
  }

  const hint = typeof error.hint === "string" ? error.hint.trim() : "";
  const rawMessage = typeof error.message === "string" ? error.message.trim() : "";

  const matchedCode = KNOWN_CODES.has(hint as RpcErrorCode)
    ? (hint as RpcErrorCode)
    : Array.from(KNOWN_CODES).find((code) => rawMessage.startsWith(`${code}:`));

  if (matchedCode === "REPAID_SHARE_LOCKED") {
    return {
      code: matchedCode,
      message:
        "One or more shares have already been repaid. Mark them unpaid before editing this expense.",
    };
  }

  if (matchedCode === "OFFSET_DEBT_LOCKED") {
    return {
      code: matchedCode,
      message:
        "This entry is linked to a debt already cleared by a 'Someone paid for me' expense. Delete that expense first.",
    };
  }

  if (matchedCode === "PETROL_SPLITS_EXCEED_TOTAL") {
    return {
      code: matchedCode,
      message:
        "Attached petrol splits exceed this amount. Reduce or remove those splits first.",
    };
  }

  if (matchedCode === "PETROL_EXPENSE_HAS_SPLITS") {
    return {
      code: matchedCode,
      message:
        "Remove or reassign the attached petrol splits before changing this expense.",
    };
  }

  if (matchedCode === "AUTHENTICATION_REQUIRED") {
    return {
      code: matchedCode,
      message: "Your session expired. Please sign in again.",
    };
  }

  if (matchedCode) {
    const cleaned = rawMessage.replace(`${matchedCode}:`, "").trim();
    return {
      code: matchedCode,
      message: cleaned || fallbackMessage,
    };
  }

  if (error.code === "23505") {
    return {
      code: "UNIQUE_VIOLATION",
      message: "A record with that name already exists.",
    };
  }

  return {
    code: "UNKNOWN",
    message: rawMessage || fallbackMessage,
  };
}
