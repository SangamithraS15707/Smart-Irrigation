"use client";

import dynamic from "next/dynamic";

const Mascot = dynamic(() => import("./Mascot"), { ssr: false });

type LoaderProps = {
  label: string;
  compact?: boolean;
};

export default function Loader({ label, compact = false }: LoaderProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={`water-loader${compact ? " water-loader--compact" : ""}`}
    >
      {!compact && <Mascot size={120} mood="dance" />}
      <span className="water-loader__label">{label}</span>
    </div>
  );
}
