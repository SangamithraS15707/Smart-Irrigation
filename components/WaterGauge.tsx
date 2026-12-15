"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId, type CSSProperties } from "react";

export default function WaterGauge({ moisture }: { moisture: number }) {
  const reduceMotion = useReducedMotion();
  const id = useId().replace(/:/g, "");
  const clipId = `water-gauge-clip-${id}`;
  const fillId = `water-gauge-fill-${id}`;
  const level = Math.max(0, Math.min(100, moisture));
  const color = level < 25 ? "var(--terracotta)" : level < 40 ? "var(--marigold)" : "var(--leaf)";
  const waveY = 132 - level * 1.08;
  const wave = `M14 ${waveY} C26 ${waveY - 5} 38 ${waveY + 5} 50 ${waveY} C62 ${waveY - 5} 74 ${waveY + 5} 86 ${waveY} L86 132 L14 132 Z`;

  return (
    <div className="water-gauge" style={{ "--gauge-color": color } as CSSProperties}>
      <svg viewBox="0 0 100 146" role="img" aria-label={`Soil moisture ${level.toFixed(1)} percent`}>
        <defs>
          <clipPath id={clipId}>
            <rect x="14" y="12" width="72" height="120" rx="28" />
          </clipPath>
          <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--gauge-color)" stopOpacity=".72" />
            <stop offset="100%" stopColor="var(--gauge-color)" />
          </linearGradient>
        </defs>
        <rect x="10" y="8" width="80" height="128" rx="32" fill="var(--surface-soft)" stroke="var(--line)" strokeWidth="3" />
        <g clipPath={`url(#${clipId})`}>
          <motion.g
            animate={reduceMotion ? undefined : { y: [0, 2, 0] }}
            transition={{ duration: 2.5, ease: "easeInOut", repeat: Infinity }}
          >
            <path d={wave} fill={`url(#${fillId})`} />
          </motion.g>
        </g>
        <text x="50" y="74" textAnchor="middle" fill="var(--foreground)" fontSize="18" fontWeight="700">{level.toFixed(0)}%</text>
      </svg>
    </div>
  );
}
