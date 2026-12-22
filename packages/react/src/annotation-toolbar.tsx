"use client";

import { mountAnnotationToolbar } from "@acceleratorsdk/ui/annotation-toolbar";
import { useEffect, useRef } from "react";

/** Floating annotation controls. Mount inside an acc-theme root. */
export function AnnotationToolbar() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (host.current) return mountAnnotationToolbar(host.current);
  }, []);

  return <div ref={host} />;
}
