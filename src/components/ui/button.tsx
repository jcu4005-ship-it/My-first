import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/** 버튼 세 가지: 검은(한 화면에 하나), 흰(그 외), 붉은(거절·삭제·취소). 모양은 globals.css 의 .btn 에서만 정한다 (D-054) */
const buttonVariants = cva("btn", {
  variants: { variant: { default: "btn-1", outline: "btn-2", danger: "btn-red" } },
  defaultVariants: { variant: "default" },
});

function Button({ className, variant, asChild = false, ...props }: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, className }))} {...props} />;
}

export { Button, buttonVariants };
