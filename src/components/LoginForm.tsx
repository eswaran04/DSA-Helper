"use client";

import { useActionState } from "react";
import { login } from "@/app/actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="card mt-6">
      <label htmlFor="passphrase" className="label">Passphrase</label>
      <input id="passphrase" name="passphrase" type="password" autoComplete="current-password" required autoFocus className="field" aria-describedby={error ? "login-error" : undefined} />
      {error && <p id="login-error" role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <button className="btn btn-main mt-4 w-full" disabled={pending}>Log in</button>
    </form>
  );
}
