import { redirect } from "next/navigation";
import { currentAccount } from "../../../lib/auth";
import { configuration } from "../../../lib/config";
import { Login } from "./login";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentAccount()) redirect("/admin");
  const localFixture = configuration().local && !process.env.CONTENT_OWNER_PASSWORD;
  return <Login localFixture={localFixture} />;
}
