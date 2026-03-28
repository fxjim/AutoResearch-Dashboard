import * as React from "react";

import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          "flex min-h-[140px] w-full rounded-[24px] border border-white/10 bg-black/20 px-4 py-3 text-sm leading-6 text-white placeholder:text-zinc-500 focus-visible:border-cyan-300/30 focus-visible:ring-2 focus-visible:ring-cyan-300/15",
          className,
        )}
        {...props}
      />
    );
  },
);

Textarea.displayName = "Textarea";

export { Textarea };
