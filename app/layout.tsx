import type { Metadata } from "next";
import type { Viewport } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import PwaRegistration from "./pwa-registration";
import { PreferencesProvider } from "../components/PreferencesProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SmartFarm | Smart Irrigation",
  description: "Manage farm fields, irrigation sensors, and local weather.",
};

export const viewport: Viewport = {
  themeColor: [
    { color: "#F7F1E3", media: "(prefers-color-scheme: light)" },
    { color: "#0F2A1D", media: "(prefers-color-scheme: dark)" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <PreferencesProvider>
          <PwaRegistration />
          {children}
        </PreferencesProvider>
      </body>
    </html>
  );
}
