"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@acceleratorsdk/react/components";
import { send } from "../client";

export function Login({ localFixture }: { localFixture: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await send({ type: "login", username: data.get("username"), password: data.get("password") });
      window.location.assign("/admin");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not sign in.");
      setBusy(false);
    }
  }
  return <main className="acc-theme workspace-theme login-screen">
    <section className="login-card">
      <a href="/" className="admin-link">← Public website</a>
      <h1>Campaign Promotion</h1>
      <form onSubmit={submit} className="admin-stack">
        <label className="admin-field">Username<input autoComplete="username" name="username" required autoFocus /></label>
        <label className="admin-field">Password<input autoComplete="current-password" name="password" type="password" required /></label>
        {error && <p role="alert" className="admin-error">{error}</p>}
        <Button type="submit" disabled={busy}>Sign in</Button>
      </form>
      {localFixture && <p className="admin-hint">Local demo credentials are <code>owner</code> and <code>local-demo-owner</code>.</p>}
    </section>
  </main>;
}
