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
      role="status"
      className="flex items-center justify-between gap-3 border-b border-indigo-200/80 bg-gradient-to-r from-[#3B5BFD] via-[#4F46E5] to-[#5B4DF7] px-4 py-2 text-xs font-medium text-white print:hidden sm:px-6"
    >
      <div className="flex min-w-0 items-center gap-2">
        <Megaphone className="h-3.5 w-3.5 shrink-0 text-amber-200" />
        <p className="truncate sm:whitespace-normal">{message}</p>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss announcement"
        className="shrink-0 rounded-md p-1 text-white/80 transition hover:bg-white/15 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
