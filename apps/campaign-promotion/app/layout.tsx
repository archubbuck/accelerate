import "@fontsource-variable/arimo";
import "@fontsource-variable/work-sans";
import "./public.css";
import type { ReactNode } from "react";

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
