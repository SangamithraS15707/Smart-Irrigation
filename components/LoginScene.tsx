"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import Mascot from "./Mascot";

type TimeOfDay = "dawn" | "day" | "dusk" | "night";
type SceneMood = "calm" | "rainy";
type MascotMood = "dance" | "peek" | "cheer" | "shake";

function getTimeOfDay(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 8) return "dawn";
  if (hour >= 8 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "dusk";
  return "night";
}

function subscribeToTimeOfDay(onChange: () => void) {
  const timer = window.setTimeout(onChange, 0);
  return () => window.clearTimeout(timer);
}

function getTimeOfDaySnapshot(): TimeOfDay {
  return getTimeOfDay(new Date().getHours());
}

function getServerTimeOfDaySnapshot(): TimeOfDay {
  return "day";
}

const stars = Array.from({ length: 18 }, (_, index) => ({
  left: `${(index * 47 + 8) % 94}%`,
  top: `${(index * 29 + 7) % 43}%`,
  delay: `${(index % 7) * -0.6}s`,
}));

const fireflies = Array.from({ length: 8 }, (_, index) => ({
  left: `${(index * 37 + 13) % 92}%`,
  top: `${48 + (index * 17) % 37}%`,
  delay: `${(index % 5) * -0.8}s`,
}));

const rainDrops = Array.from({ length: 35 }, (_, index) => ({
  left: `${(index * 31 + 4) % 98}%`,
  height: `${12 + (index * 11) % 18}px`,
  duration: `${0.72 + (index % 6) * 0.13}s`,
  delay: `${(index % 11) * -0.19}s`,
  opacity: 0.3 + (index % 6) * 0.1,
}));

export default function LoginScene({
  mood = "calm",
  mascotMood = "dance",
  bubble,
}: {
  mood?: SceneMood;
  mascotMood?: MascotMood;
  bubble: string;
}) {
  const timeOfDay = useSyncExternalStore(
    subscribeToTimeOfDay,
    getTimeOfDaySnapshot,
    getServerTimeOfDaySnapshot,
  );
  const [parallaxEnabled, setParallaxEnabled] = useState(false);
  const reducedMotion = useReducedMotion();
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const skyX = useSpring(useTransform(pointerX, [-1, 1], [-4, 4]), { stiffness: 70, damping: 22 });
  const skyY = useSpring(useTransform(pointerY, [-1, 1], [-3, 3]), { stiffness: 70, damping: 22 });
  const hillX = useSpring(useTransform(pointerX, [-1, 1], [-9, 9]), { stiffness: 70, damping: 22 });
  const hillY = useSpring(useTransform(pointerY, [-1, 1], [-6, 6]), { stiffness: 70, damping: 22 });
  const mascotX = useSpring(useTransform(pointerX, [-1, 1], [-15, 15]), { stiffness: 70, damping: 22 });
  const mascotY = useSpring(useTransform(pointerY, [-1, 1], [-10, 10]), { stiffness: 70, damping: 22 });

  useEffect(() => {
    const finePointer = window.matchMedia("(pointer: fine)");
    const updateParallax = () => setParallaxEnabled(finePointer.matches && !reducedMotion);
    updateParallax();
    finePointer.addEventListener("change", updateParallax);
    return () => finePointer.removeEventListener("change", updateParallax);
  }, [reducedMotion]);

  useEffect(() => {
    if (!parallaxEnabled) {
      pointerX.set(0);
      pointerY.set(0);
      return;
    }

    function movePointer(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      pointerX.set((event.clientX / window.innerWidth) * 2 - 1);
      pointerY.set((event.clientY / window.innerHeight) * 2 - 1);
    }
    function resetPointer() {
      pointerX.set(0);
      pointerY.set(0);
    }

    window.addEventListener("pointermove", movePointer);
    window.addEventListener("blur", resetPointer);
    return () => {
      window.removeEventListener("pointermove", movePointer);
      window.removeEventListener("blur", resetPointer);
    };
  }, [parallaxEnabled, pointerX, pointerY]);

  return (
    <div
      className={`auth-image__scene${reducedMotion ? " auth-scene--reduce-motion" : ""}`}
      data-time-of-day={timeOfDay}
      aria-hidden="true"
    >
      <motion.div className="auth-scene__sky" style={{ x: skyX, y: skyY }}>
        <svg className="auth-sun" viewBox="0 0 120 120">
          <defs>
            <radialGradient id="login-sun-glow">
              <stop offset="0" stopColor="#FFF6C5" />
              <stop offset="0.62" stopColor="#F2B134" />
              <stop offset="1" stopColor="#E9893C" stopOpacity="0.1" />
            </radialGradient>
          </defs>
          <g className="auth-sun__rays" stroke="url(#login-sun-glow)" strokeLinecap="round" strokeWidth="3">
            <path d="M60 4v15M60 101v15M4 60h15M101 60h15M20 20l11 11M89 89l11 11M100 20 89 31M31 89 20 100" />
          </g>
          <circle cx="60" cy="60" r="37" fill="url(#login-sun-glow)" />
        </svg>
        <span className="auth-moon" />
        <svg className="auth-clouds auth-clouds--far" viewBox="0 0 700 230" preserveAspectRatio="none">
          <g className="auth-cloud-group auth-cloud-group--slow">
            <path d="M34 118c-22 0-34-12-34-28s13-29 31-29c8-27 31-43 59-43 29 0 51 18 58 43 23 0 40 14 40 33s-16 31-39 31H34Z" />
            <path d="M402 83c-20 0-31-10-31-25s12-26 29-26c7-23 27-36 51-36 25 0 44 15 50 36 20 0 35 12 35 29s-14 27-34 27h-100Z" />
          </g>
        </svg>
        <svg className="auth-clouds auth-clouds--near" viewBox="0 0 700 230" preserveAspectRatio="none">
          <g className="auth-cloud-group auth-cloud-group--fast">
            <path d="M127 177c-18 0-28-10-28-23s11-24 27-24c7-21 25-33 47-33 23 0 40 14 45 33 18 0 32 11 32 26s-13 25-31 25H127Z" />
            <path d="M493 157c-15 0-24-9-24-20s9-21 23-21c6-18 22-29 41-29 20 0 35 12 40 29 16 0 28 10 28 23s-12 22-27 22h-81Z" />
          </g>
        </svg>
        {stars.map((star, index) => (
          <span
            className="auth-star"
            key={index}
            style={{ left: star.left, top: star.top, animationDelay: star.delay }}
          />
        ))}
        {fireflies.map((firefly, index) => (
          <span
            className="auth-firefly"
            key={index}
            style={{ left: firefly.left, top: firefly.top, animationDelay: firefly.delay }}
          />
        ))}
      </motion.div>

      <motion.div className="auth-scene__hills" style={{ x: hillX, y: hillY }}>
        <svg className="auth-crop-rows" viewBox="0 0 1000 520" preserveAspectRatio="none">
          <defs>
            <linearGradient id="login-hill-far" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#668C5B" />
              <stop offset="1" stopColor="#345B37" />
            </linearGradient>
            <linearGradient id="login-hill-near" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#345B37" />
              <stop offset="1" stopColor="#0F2A1D" />
            </linearGradient>
          </defs>
          <path className="auth-hill-far" d="M0 174Q210 85 390 163T1000 145V520H0Z" fill="url(#login-hill-far)" />
          <path className="auth-hill-near" d="M0 260Q265 154 520 240T1000 214V520H0Z" fill="url(#login-hill-near)" />
          <g className="auth-crop-lines">
            <path d="M0 520 500 205M120 520 500 205M250 520 500 205M380 520 500 205M620 520 500 205M750 520 500 205M880 520 500 205M1000 520 500 205" />
            <path d="M0 470Q500 332 1000 470M0 410Q500 292 1000 410M0 350Q500 250 1000 350M0 300Q500 224 1000 300" />
          </g>
        </svg>
      </motion.div>

      <div className="auth-scene__scrim" />

      <motion.div className="auth-image__mascot" style={{ x: mascotX, y: mascotY }} aria-hidden="true">
        <div className="auth-image__mascot-figure">
          <Mascot size={260} mood={mascotMood} />
        </div>
        <span className="auth-image__bubble">{bubble}</span>
      </motion.div>

      {mood === "rainy" && (
        <div className="auth-rain" aria-hidden="true">
          {rainDrops.map((drop, index) => (
            <span className="auth-rain__track" key={index} style={{ left: drop.left }}>
              <i
                className="auth-rain__drop"
                style={{
                  height: drop.height,
                  opacity: drop.opacity,
                  animationDuration: drop.duration,
                  animationDelay: drop.delay,
                }}
              />
              <i
                className="auth-rain__ripple"
                style={{ animationDuration: drop.duration, animationDelay: drop.delay }}
              />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
