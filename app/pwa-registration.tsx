"use client";

import { useEffect } from "react";

export default function PwaRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    void navigator.serviceWorker
      .register("/sw.js")
      .catch((error: unknown) => {
        console.error("SmartFarm service worker registration failed.", error);
      });
  }, []);

  return null;
}
