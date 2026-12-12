"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@acceleratorsdk/react/components";
import { send } from "../client";

export function OwnerSetup() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    setToken(/^[A-Za-z0-9_-]{43}$/.test(fragment) ? fragment : "");
    if (fragment) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    if (password !== form.get("confirm")) {
      setError("The passwords must match.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await send({ type: "setupOwner", token, password });
      window.location.assign("/admin/login");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not set the password.");
      setBusy(false);
    }
  }

  return <main className="acc-theme workspace-theme login-screen">
    <section className="login-card">
      <h1>Set Preview owner password</h1>
      <p>Choose a password of at least 16 characters for the <strong>owner</strong> account. Saving it signs out existing owner sessions.</p>
      {token ? <form className="admin-stack" onSubmit={submit}>
        <label className="admin-field">New password
          <input name="password" type="password" autoComplete="new-password" minLength={16} maxLength={256} required />
        </label>
        <label className="admin-field">Confirm password
          <input name="confirm" type="password" autoComplete="new-password" minLength={16} maxLength={256} required />
        </label>
        {error && <p role="alert" className="admin-error">{error}</p>}
        <Button type="submit" disabled={busy}>Save password</Button>
      </form> : <p>The original one-time setup link is required to continue.</p>}
      <a href="/admin/login">Back to sign in</a>
    </section>
  </main>;
}
