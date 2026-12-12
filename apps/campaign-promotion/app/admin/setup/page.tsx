import { notFound } from "next/navigation";
import { previewOwnerSetupAvailable } from "../../../lib/owner-setup";
import { OwnerSetup } from "./setup";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set Preview owner password", referrer: "no-referrer" as const };

export default async function OwnerSetupPage() {
  if (!(await previewOwnerSetupAvailable())) notFound();
  return <OwnerSetup />;
}
