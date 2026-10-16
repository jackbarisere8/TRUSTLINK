"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ECOSYSTEM_TABS = [
  { href: "/explore", label: "Career & Trade Atlas", icon: "🗺️" },
  { href: "/pathfinder", label: "Pathfinder Quiz", icon: "🧭" },
  { href: "/learn", label: "Learning Blueprints", icon: "🛠️" },
  { href: "/opportunities", label: "Apprenticeships & Gigs", icon: "🤝" },
  { href: "/providers", label: "Marketplace Providers", icon: "⚡" },
];

export function EcosystemSubnav({ className = "" }: { className?: string }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Career-to-Work Ecosystem Navigation"
      className={cn(
        "sticky top-[72px] z-40 w-full border-b border-[#dbe2e3]/80 bg-white/85 backdrop-blur-md transition-all shadow-sm",
        className
      )}
    >
      <div className="shell flex items-center justify-between overflow-x-auto py-2.5 scrollbar-thin">
        <div className="flex items-center gap-1.5 sm:gap-2">
          {ECOSYSTEM_TABS.map((tab) => {
            const isActive = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all select-none",
                  isActive
                    ? "bg-navy-900 text-white shadow-antigravity-pill hover:bg-navy-850"
                    : "text-surface-600 hover:bg-surface-100 hover:text-navy-900 active:scale-[0.98]"
                )}
                aria-current={isActive ? "page" : undefined}
              >
                <span className="text-sm" aria-hidden="true">{tab.icon}</span>
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>

        <div className="hidden lg:flex items-center gap-2 pl-4 text-2xs font-semibold text-teal-800">
          <span className="h-1.5 w-1.5 rounded-full bg-teal-500 animate-pulse" />
          <span>Integrated 10-Year Career Lifecycle</span>
        </div>
      </div>
    </nav>
  );
}

