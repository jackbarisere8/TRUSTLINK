"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Sparkles, BookOpen, Briefcase, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const ECOSYSTEM_TABS = [
  { href: "/explore", label: "Career & Trade Atlas", Icon: Compass },
  { href: "/pathfinder", label: "Pathfinder Quiz", Icon: Sparkles },
  { href: "/learn", label: "Learning Blueprints", Icon: BookOpen },
  { href: "/opportunities", label: "Apprenticeships & Gigs", Icon: Briefcase },
  { href: "/providers", label: "Marketplace Providers", Icon: Users },
];

export function EcosystemSubnav({ className = "" }: { className?: string }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Career-to-Work Ecosystem Navigation"
      className={cn(
        "sticky top-[72px] z-40 w-full border-b border-surface-200/80 bg-white/90 backdrop-blur-md transition-all shadow-sm",
        className
      )}
    >
      <div className="shell flex items-center justify-between overflow-x-auto py-2.5 scrollbar-thin">
        <div className="flex items-center gap-1.5 sm:gap-2">
          {ECOSYSTEM_TABS.map(({ href, label, Icon }) => {
            const isActive = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-all select-none",
                  isActive
                    ? "bg-navy-900 text-white shadow-antigravity-pill"
                    : "border border-surface-200/60 bg-white/60 text-surface-600 hover:border-teal-500/40 hover:bg-white hover:text-navy-900 hover:shadow-sm active:scale-[0.98]"
                )}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon className={cn("size-3.5", isActive ? "text-teal-400" : "text-surface-400")} aria-hidden="true" />
                <span>{label}</span>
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
