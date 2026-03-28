import * as React from "react";

import { cn } from "@/lib/utils";

type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement>;

export function Label({ className, ...props }: LabelProps) {
  return (
    <label
      className={cn(
        "mb-2 block text-xs font-medium uppercase tracking-[0.22em] text-zinc-500",
        className,
      )}
      {...props}
    />
  );
}

