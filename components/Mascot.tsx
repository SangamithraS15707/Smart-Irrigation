"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const animationDuration = 3150;

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getReducedMotion() {
  return window.matchMedia(reducedMotionQuery).matches;
}

function getSafari() {
  const userAgent = window.navigator.userAgent;
  return /Safari/.test(userAgent) && !/Chrome|Chromium|CriOS|Edg/.test(userAgent);
}

function subscribeToUserAgent() {
  return () => {};
}

function getServerFalse() {
  return false;
}

type MascotProps = {
  size?: number;
  mood?: "dance" | "idle" | "peek" | "cheer" | "shake";
  once?: boolean;
};

export default function Mascot({ size = 160, mood = "dance", once = false }: MascotProps) {
  const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, getReducedMotion, getServerFalse);
  const safari = useSyncExternalStore(subscribeToUserAgent, getSafari, getServerFalse);
  const [finished, setFinished] = useState(false);
  const [imageUnavailable, setImageUnavailable] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);

  const shouldPlay = mood === "dance" && !reducedMotion && !(once && finished);
  const showVideo = shouldPlay && imageUnavailable;

  useEffect(() => {
    if (!once || !shouldPlay || !imageLoaded || imageUnavailable) return;

    const timeout = window.setTimeout(() => setFinished(true), animationDuration);
    return () => window.clearTimeout(timeout);
  }, [imageLoaded, imageUnavailable, once, shouldPlay]);

  return (
    <span
      className={`mascot mascot--${mood}${showVideo ? " mascot--video-fallback" : ""}${showVideo && safari ? " mascot--safari" : ""}`}
      style={{ width: size, height: size * (400 / 448) }}
      aria-hidden="true"
    >
      {showVideo ? (
        <video
          autoPlay
          loop={!once}
          muted
          playsInline
          preload="none"
          poster="/mascot/farmer-poster.png"
          onEnded={once ? () => setFinished(true) : undefined}
        >
          {!safari && <source src="/mascot/farmer-dance.webm" type="video/webm" />}
          <source src="/mascot/farmer-dance.mp4" type="video/mp4" />
        </video>
      ) : shouldPlay ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/mascot/farmer-dance-alpha.webp"
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setImageLoaded(true)}
          onError={() => setImageUnavailable(true)}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/mascot/farmer-poster.png" alt="" />
      )}
    </span>
  );
}
