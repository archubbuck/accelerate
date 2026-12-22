import "@acceleratorsdk/ui/theme.css";
import "@acceleratorsdk/ui/data-table.css";
import "./admin.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "Campaign Promotion", template: "%s | Campaign Promotion" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
