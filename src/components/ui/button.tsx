import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/** shadcn/ui Button — 브랜드 디자인 토큰을 사용합니다. */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-gradient-to-b from-[#3d2c24] to-[#1d1814] text-primary-foreground shadow-[0_1px_0_rgba(255,255,255,.18)_inset,0_8px_18px_-6px_rgba(29,24,20,.55)] hover:-translate-y-px hover:shadow-[0_1px_0_rgba(255,255,255,.18)_inset,0_14px_26px_-8px_rgba(29,24,20,.6)]",
        secondary: "border border-border bg-white text-foreground shadow-[0_6px_14px_-6px_rgba(40,25,10,.18)] hover:-translate-y-px hover:bg-white",
        outline: "border border-current/25 bg-transparent hover:border-current/60 hover:bg-current/5",
        ghost: "hover:bg-muted",
        link: "text-foreground underline-offset-4 hover:underline",
      },
      size: {
        default: "h-12 px-7",
        sm: "h-11 px-4 sm:h-9",
        lg: "h-12 px-7 text-base",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
