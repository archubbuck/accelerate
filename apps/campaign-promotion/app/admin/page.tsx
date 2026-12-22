import { redirect } from "next/navigation";
import { currentAccount } from "../../lib/auth";
import { readState, workspace } from "../../lib/store";
import { Dashboard } from "./workspace";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const user = await currentAccount();
  if (!user) redirect("/admin/login");
  return <Dashboard initial={workspace(await readState(), user.role)} role={user.role} username={user.username} />;
}
