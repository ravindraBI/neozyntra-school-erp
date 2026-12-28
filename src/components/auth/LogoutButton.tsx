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
      ? "border border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-700 focus:ring-slate-400"
      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 focus:ring-slate-900";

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
          className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 ${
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
