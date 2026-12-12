"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui";

export function VisitorSubmit({ label, secondary = false }: { label: string; secondary?: boolean }) {
  const { pending } = useFormStatus();
  return <Button variant={secondary ? "secondary" : "primary"} type="submit" disabled={pending}>
    {pending ? "Saving…" : label}
  </Button>;
}
