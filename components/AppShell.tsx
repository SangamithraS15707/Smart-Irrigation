"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import AppIcon, { type IconName } from "./AppIcon";
import { usePreferences } from "./PreferencesProvider";
import { clearToken } from "../lib/api";

const navigation: Array<{ href: string; label: string; icon: IconName }> = [
  { href: "/", label: "Dashboard", icon: "grid" },
  { href: "/fields", label: "My fields", icon: "field" },
  { href: "/planner", label: "Irrigation", icon: "calendar" },
  { href: "/weather", label: "Weather", icon: "cloud" },
  { href: "/analytics", label: "Analytics", icon: "chart" },
  { href: "/sensors", label: "Sensors", icon: "sensor" },
  { href: "/alerts", label: "Alerts", icon: "bell" },
  { href: "/assistant", label: "AI assistant", icon: "sparkles" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

const languageOptions = [
  { value: "English", label: "English" },
  { value: "Hindi", label: "हिन्दी" },
  { value: "Kannada", label: "ಕನ್ನಡ" },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export default function AppShell({
  title,
  eyebrow,
  farmerName,
  hasAlerts = false,
  actions,
  children,
}: {
  title: string;
  eyebrow?: string;
  farmerName?: string;
  hasAlerts?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { language, setLanguage, translate, theme, toggleTheme } = usePreferences();
  const [drawerRequested, setDrawerRequested] = useState(false);
  const [drawerPath, setDrawerPath] = useState(pathname);
  const [collapsed, setCollapsed] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const drawerOpen = drawerRequested && drawerPath === pathname;

  useEffect(() => {
    if (!drawerOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerRequested(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawerOpen]);

  function logout() {
    clearToken();
    router.replace("/login");
  }

  const greeting = now
    ? now.getHours() < 12 ? "Good morning" : now.getHours() < 17 ? "Good afternoon" : "Good evening"
    : "Welcome";
  const dateLabel = now?.toLocaleDateString(language === "Kannada" ? "kn-IN" : language === "Hindi" ? "hi-IN" : "en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const pageTransition = reduceMotion
    ? { duration: 0.18 }
    : { type: "spring" as const, stiffness: 280, damping: 28 };

  return (
    <div className={`app-shell${collapsed ? " app-shell--collapsed" : ""}`}>
      <aside className="app-sidebar" aria-label={translate("Primary navigation")}>
        <Link href="/" className="app-brand" aria-label={translate("SmartFarm dashboard")}>
          <span className="app-brand__mark"><span /></span>
          <span className="app-brand__text">Smart<span>Farm</span></span>
        </Link>
        <button
          type="button"
          className="sidebar-collapse"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={translate(collapsed ? "Expand sidebar" : "Collapse sidebar")}
          aria-expanded={!collapsed}
        >
          <span aria-hidden="true">{collapsed ? "›" : "‹"}</span>
        </button>
        <nav className="app-nav">
          {navigation.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link key={item.href} href={item.href} className={active ? "active" : ""} title={collapsed ? translate(item.label) : undefined}>
                {active && <motion.span layoutId="active-nav" className="nav-active-indicator" transition={pageTransition} />}
                <AppIcon name={item.icon} />
                <span>{translate(item.label)}</span>
              </Link>
            );
          })}
        </nav>
        <div className="app-profile">
          <div className="app-profile__avatar">{(farmerName || "F").charAt(0).toUpperCase()}</div>
          <div className="app-profile__copy">
            <strong>{farmerName || "Farmer"}</strong>
            <span>{translate("Farm account")}</span>
          </div>
          <button type="button" onClick={logout} aria-label={translate("Log out")} title={translate("Log out")}>
            <AppIcon name="logout" size={18} />
          </button>
        </div>
      </aside>

      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.button
              className="drawer-backdrop"
              type="button"
              aria-label={translate("Close navigation")}
              onClick={() => setDrawerRequested(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.aside
              className="mobile-drawer open"
              aria-label={translate("Mobile navigation")}
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={pageTransition}
            >
              <div className="mobile-drawer__head">
                <Link href="/" className="app-brand" onClick={() => setDrawerRequested(false)}>
                  <span className="app-brand__mark"><span /></span>
                  <span className="app-brand__text">Smart<span>Farm</span></span>
                </Link>
                <button type="button" onClick={() => setDrawerRequested(false)} aria-label={translate("Close navigation")}>×</button>
              </div>
              <nav className="app-nav">
                {navigation.map((item) => (
                  <Link key={item.href} href={item.href} onClick={() => setDrawerRequested(false)} className={isActive(pathname, item.href) ? "active" : ""}>
                    <AppIcon name={item.icon} />
                    <span>{translate(item.label)}</span>
                  </Link>
                ))}
              </nav>
              <button type="button" className="secondary-button mt-5 w-full" onClick={logout}>
                <AppIcon name="logout" size={18} />{translate("Log out")}
              </button>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main className="app-main">
        <header className="app-header">
          <button type="button" className="mobile-menu" onClick={() => { setDrawerPath(pathname); setDrawerRequested(true); }} aria-label={translate("Open navigation")}>
            <AppIcon name="menu" />
          </button>
          <div className="app-header__title">
            {eyebrow && <span>{translate(eyebrow)}</span>}
            <h1>{translate(title)}</h1>
            <small className="app-header__greeting">{translate(greeting)}{farmerName ? `, ${farmerName.split(" ")[0]}` : ""}{dateLabel ? ` · ${dateLabel}` : ""}</small>
          </div>
          <div className="app-header__actions">
            {actions}
            <div className="app-language" role="group" aria-label={translate("Display language")}>
              {languageOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`app-language__option${language === option.value ? " is-selected" : ""}`}
                  aria-pressed={language === option.value}
                  onClick={() => setLanguage(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <button type="button" className="icon-button" onClick={toggleTheme} aria-label={translate("Toggle color theme")} title={translate("Toggle theme")}>
              <span aria-hidden="true">{theme === "dark" ? "☼" : "◐"}</span>
            </button>
            <Link href="/alerts" className="icon-button notification-button" aria-label={translate("Notifications")}>
              <AppIcon name="bell" size={18} />
              {hasAlerts && <span className="notification-dot" aria-label={translate("New alerts")} />}
            </Link>
          </div>
        </header>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={pathname}
            className="app-content"
            initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={pageTransition}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </main>

      <nav className="mobile-bottom-nav" aria-label={translate("Quick navigation")}>
        {navigation.slice(0, 5).map((item) => (
          <Link key={item.href} href={item.href} className={isActive(pathname, item.href) ? "active" : ""} aria-current={isActive(pathname, item.href) ? "page" : undefined}>
            <AppIcon name={item.icon} size={19} />
            <span>{translate(item.label === "Dashboard" ? "Home" : item.label === "Irrigation" ? "Plan" : item.label.replace("My ", ""))}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
