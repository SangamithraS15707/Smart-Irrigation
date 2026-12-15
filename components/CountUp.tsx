"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect } from "react";

export default function CountUp({
  value,
  decimals = 0,
  suffix = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
}) {
  const count = useMotionValue(0);
  const springCount = useTransform(count, (latest) => latest);
  const display = useTransform(springCount, (latest) => `${latest.toFixed(decimals)}${suffix}`);

  useEffect(() => {
    const controls = animate(count, value, { type: "spring", stiffness: 85, damping: 20 });
    return controls.stop;
  }, [count, value]);

  return <motion.span className="tabular-nums">{display}</motion.span>;
}
