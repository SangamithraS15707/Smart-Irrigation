import type { Transition, Variants } from "motion/react";

export const spring = {
  gentle: { type: "spring", stiffness: 260, damping: 24 },
  snappy: { type: "spring", stiffness: 420, damping: 30 },
} satisfies Record<string, Transition>;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: spring.gentle },
};

export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.065 } },
};
