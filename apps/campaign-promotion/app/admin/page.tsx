import { redirect } from "next/navigation";
import { currentAccount } from "../../lib/auth";
import { facebookAdminSettings, facebookConnection, facebookSettings, facebookWebhookToken } from "../../lib/facebook";
import { readState, workspace } from "../../lib/store";
import { Dashboard } from "./workspace";

export const dynamic = "force-dynamic";

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentAccount();
  if (!user) redirect("/admin/login");
  const params = await searchParams;
  const state = await readState();
  const settings = user.role === "owner" ? await facebookSettings(state) : null;
  const available = Boolean(settings);
  const connection = await facebookConnection(settings);
  return <Dashboard initial={workspace(state, user.role)} role={user.role} username={user.username}
    social={params.section === "social"} facebook={{
      available, settings: user.role === "owner" ? facebookAdminSettings(state) : null, webhookAvailable: available && !!facebookWebhookToken(), notice: typeof params.facebook === "string" ? params.facebook : "",
      connection: connection && { id: connection.connection_id, name: connection.page_name,
        status: connection.status, count: connection.posts.length, lastSuccess: connection.last_success.toISOString() },
    }} />;
}
