"use client";

import { useActionState, useRef, type FormEvent } from "react";
import { AlertCircle, Loader2, LogOut } from "lucide-react";
import { signOutAction, type SignOutActionState } from "@/app/actions/auth";
import { confirmAndPrepareOfflineLogout } from "@/lib/offline/logout";

interface LogoutButtonProps {
  variant?: "dark" | "light";
  fullWidth?: boolean;
}

const INITIAL_STATE: SignOutActionState = {
  error: null,
};

export function LogoutButton({
  variant = "dark",
  fullWidth = false,
}: LogoutButtonProps) {
  const [state, formAction, isPending] = useActionState(
    signOutAction,
    INITIAL_STATE
  );
  const formRef = useRef<HTMLFormElement | null>(null);
  const bypassOfflineCheckRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (bypassOfflineCheckRef.current) {
      bypassOfflineCheckRef.current = false;
      return;
    }
    event.preventDefault();
    const ok = await confirmAndPrepareOfflineLogout();
    if (!ok) return;
    bypassOfflineCheckRef.current = true;
    formRef.current?.requestSubmit();
  }

  const buttonStyles =
    variant === "dark"
      ? "border border-[#262626] bg-[#1A1A1A] text-[#F5F5F5] hover:border-[#3F3F46] hover:bg-[#262626] focus:ring-white/20"
      : "border border-[#E4E4E7] bg-white text-[#171717] hover:border-[#D4D4D8] hover:bg-[#F3F4F6] focus:ring-[#171717]/20 dark:border-[#262626] dark:bg-[#121212] dark:text-[#F5F5F5] dark:hover:border-[#3F3F46] dark:hover:bg-[#262626] dark:focus:ring-white/20";

  return (
    <div className={fullWidth ? "w-full space-y-2" : "flex flex-col items-end gap-1"}>
      <form
        ref={formRef}
        action={formAction}
        onSubmit={handleSubmit}
        className={fullWidth ? "w-full" : undefined}
      >
        <button
          type="submit"
          disabled={isPending}
          className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.985] focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 ${
            fullWidth ? "w-full" : ""
          } ${buttonStyles}`}
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <LogOut className="h-4 w-4" />
          )}
          <span>{isPending ? "Signing out..." : "Logout"}</span>
        </button>
      </form>

      {state.error && (
        <p
          role="alert"
          className={`flex items-center gap-1.5 text-xs ${
            variant === "dark" ? "text-red-300" : "text-red-600"
          }`}
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{state.error}</span>
        </p>
      )}
    </div>
  );
}
