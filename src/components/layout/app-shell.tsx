"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FlaskConical, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type AppShellProps = {
  children: ReactNode;
};

const navItems = [
  { href: "/experiments", label: "Experiments" },
  { href: "/experiments/new", label: "New Experiment" },
];

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1500px] gap-6 px-4 py-4 sm:px-6 lg:px-8">
        <aside className="hidden w-72 shrink-0 flex-col rounded-[30px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-5 shadow-[0_30px_120px_rgba(0,0,0,0.45)] backdrop-blur xl:flex">
          <div className="flex items-center gap-3 border-b border-white/10 pb-5">
            <div className="flex size-12 items-center justify-center rounded-[20px] bg-[radial-gradient(circle_at_top,rgba(107,233,255,0.38),rgba(34,211,238,0.18),transparent)] text-cyan-50 ring-1 ring-inset ring-cyan-200/20">
              <FlaskConical className="size-5" />
            </div>
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-cyan-200/70">
                Local-First MVP
              </p>
              <h1 className="font-display text-lg font-semibold tracking-tight text-white">
                Autoresearch Studio
              </h1>
            </div>
          </div>

          <nav className="mt-6 space-y-2">
            {navItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== "/experiments" && pathname.startsWith(item.href));

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center rounded-[22px] px-4 py-3 text-sm transition",
                    isActive
                      ? "bg-cyan-400/12 text-white ring-1 ring-inset ring-cyan-300/20"
                      : "text-zinc-300 hover:bg-white/6 hover:text-white",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-auto rounded-[28px] border border-cyan-300/12 bg-cyan-400/[0.07] p-5">
            <div className="flex items-center gap-2 text-cyan-100">
              <Sparkles className="size-4" />
              <span className="font-display text-sm">One builder, one local control center</span>
            </div>
            <p className="mt-3 text-sm leading-6 text-zinc-300">
              Set up constrained experiments, compare candidates with real scoring, and promote a winner without backend ceremony.
            </p>
          </div>
        </aside>

        <div className="flex min-h-full min-w-0 flex-1 flex-col gap-4">
          <header className="rounded-[30px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] px-5 py-4 shadow-[0_24px_90px_rgba(0,0,0,0.35)] backdrop-blur">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-zinc-500">
                  Experiment Control Center
                </p>
                <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  Local-first autoresearch loops
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {navItems.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    (item.href !== "/experiments" && pathname.startsWith(item.href));

                  return (
                    <Link key={item.href} href={item.href} className="xl:hidden">
                      <Button variant={isActive ? "primary" : "secondary"} size="sm">
                        {item.label}
                      </Button>
                    </Link>
                  );
                })}
                <Link href="/experiments/new">
                  <Button size="sm">Create Experiment</Button>
                </Link>
              </div>
            </div>
          </header>

          <main className="min-w-0 [overflow-wrap:anywhere] flex-1 rounded-[34px] border border-white/10 bg-[linear-gradient(180deg,rgba(8,11,21,0.82),rgba(4,6,14,0.94))] p-4 shadow-[0_24px_100px_rgba(0,0,0,0.42)] backdrop-blur sm:p-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
