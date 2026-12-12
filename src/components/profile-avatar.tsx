"use client";

import { useState } from "react";
import Image from "next/image";

export function ProfileAvatar({ name, src, size = 42, className = "" }: {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const [failedSource, setFailedSource] = useState<string>();
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map(part => Array.from(part)[0]).join("").toLocaleUpperCase("en-GB") || "FG";
  return <span className={"profile-avatar " + className} aria-hidden="true"
    style={{ width: size, height: size, fontSize: Math.ceil(size * .34) }}>
    {src && failedSource !== src
      ? <Image src={src} width={size} height={size} alt="" unoptimized onError={() => setFailedSource(src)} />
      : initials}
  </span>;
}
