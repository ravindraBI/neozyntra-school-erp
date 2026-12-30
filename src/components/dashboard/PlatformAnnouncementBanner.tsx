"use client";

import { useEffect, useState } from "react";
import { Megaphone, X } from "lucide-react";

interface PlatformAnnouncementBannerProps {
  message: string;
}

const STORAGE_KEY = "nz_dismissed_announcement";

export function PlatformAnnouncementBanner({
  message,
}: PlatformAnnouncementBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved === message) {
        setDismissed(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [message]);

  if (!message.trim() || dismissed) return null;

  function handleDismiss() {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, message);
    } catch {
      // ignore storage errors
    }
  }

  return (
    <div
      data-app-chrome="true"
      role="status"
      className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E4E4E7] bg-[#171717] px-4 py-2 text-xs font-medium text-white dark:border-[#262626] dark:bg-[#1A1A1A] dark:text-[#F5F5F5] print:hidden sm:px-6"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Megaphone className="h-3.5 w-3.5 shrink-0 text-amber-400" />
        <p className="truncate sm:whitespace-normal">{message}</p>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss announcement"
        className="shrink-0 rounded-md p-1 text-white/75 transition-colors duration-150 hover:bg-white/15 hover:text-white dark:text-[#A1A1AA] dark:hover:bg-white/10 dark:hover:text-[#F5F5F5]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
