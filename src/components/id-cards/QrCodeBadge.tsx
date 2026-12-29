"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrCodeBadgeProps {
  value: string;
  size?: number;
}

export function QrCodeBadge({ value, size = 46 }: QrCodeBadgeProps) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      margin: 0,
      width: size * 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0F172A", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded border border-slate-200 bg-slate-50"
      />
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={dataUrl}
      alt="Verification QR Code"
      data-id-qr="true"
      width={size}
      height={size}
      className="rounded-sm bg-white p-0.5 ring-1 ring-slate-200"
    />
  );
}
