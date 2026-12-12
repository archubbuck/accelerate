import { redirect } from "next/navigation";
import { currentAccount } from "../../lib/auth";
import { facebookConnection, facebookSettings, facebookWebhookToken } from "../../lib/facebook";
import { readState, workspace } from "../../lib/store";
import { Dashboard } from "./workspace";

export const dynamic = "force-dynamic";

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentAccount();
  if (!user) redirect("/admin/login");
  const params = await searchParams;
  const available = user.role === "owner" && !!facebookSettings();
  const connection = available ? await facebookConnection() : null;
  return <Dashboard initial={workspace(await readState(), user.role)} role={user.role} username={user.username}
    social={params.section === "social"} facebook={{
      available, webhookAvailable: available && !!facebookWebhookToken(), notice: typeof params.facebook === "string" ? params.facebook : "",
      connection: connection && { id: connection.connection_id, name: connection.page_name,
        status: connection.status, count: connection.posts.length, lastSuccess: connection.last_success.toISOString() },
    }} />;
}
