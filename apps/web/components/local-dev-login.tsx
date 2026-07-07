"use client";

import { useState } from "react";

export function LocalDevLogin() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function enterWorkspace() {
    setLoading(true);
    setError(null);
    const response = await fetch("/api/dev-session", { method: "POST" });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(payload.error ?? "Could not open the workspace.");
      setLoading(false);
      return;
    }
    window.location.reload();
  }

  return (
    <main className="live-entry">
      <section className="live-entry-card">
        <span className="live-kicker">Secure workspace access</span>
        <h1>Open your Note Tool workspace</h1>
        <p>
          Continue into a private workspace for lectures, uploads, transcripts,
          and linked handwriting notes.
        </p>
        <button type="button" onClick={() => void enterWorkspace()} disabled={loading}>
          {loading ? "Connecting..." : "Enter workspace"}
        </button>
        {error ? <small>{error}</small> : null}
      </section>
    </main>
  );
}
