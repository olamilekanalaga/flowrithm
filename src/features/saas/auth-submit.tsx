"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui";
import type { ComponentProps, ReactNode } from "react";

export function AuthSubmit({ children, pendingLabel = "Please wait…", disabled, variant }: {
  children: ReactNode;
  pendingLabel?: string;
  disabled?: boolean;
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const { pending } = useFormStatus();

  return <Button type="submit" variant={variant} aria-busy={pending} disabled={disabled || pending}>
    {pending ? pendingLabel : children}
  </Button>;
}
