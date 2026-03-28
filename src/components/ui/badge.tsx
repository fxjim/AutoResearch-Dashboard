import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.22em]",
  {
    variants: {
      variant: {
        neutral: "bg-white/6 text-zinc-300 ring-1 ring-inset ring-white/10",
        success: "bg-emerald-400/12 text-emerald-200 ring-1 ring-inset ring-emerald-300/15",
        warning: "bg-amber-400/12 text-amber-200 ring-1 ring-inset ring-amber-300/15",
        danger: "bg-rose-400/12 text-rose-200 ring-1 ring-inset ring-rose-300/15",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

type BadgeProps = React.HTMLAttributes<HTMLDivElement> &
  VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

