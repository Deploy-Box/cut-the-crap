"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { api, post } from "@/lib/api";
import { getFriendlyErrorMessage } from "@/lib/error-messages";

export default function CustomerCenter() {
  const { user, ready, login } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [subscription, setSubscription] = useState<{ userId: string; source: string | null } | null>(null);
  const userId = user?.id;
  const source = userId && subscription?.userId === userId ? subscription.source : null;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    api<{ entitlements: Record<string, { status: string; source?: string }> }>("/api/v1/me/entitlements")
      .then(({ entitlements }) => {
        if (active) {
          setSubscription({
            userId,
            source: entitlements.pro?.status === "active" ? entitlements.pro.source ?? null : null,
          });
        }
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : "Could not load subscription status.");
      });
    return () => { active = false; };
  }, [userId]);

  async function openPortal() {
    if (!user) { await login().catch(() => setError("Could not start sign in.")); return; }
    setBusy(true);
    setError("");
    try {
      if (source === "app_store") {
        window.location.assign("https://apps.apple.com/account/subscriptions");
        return;
      }
      if (source === "play_store") {
        window.location.assign("https://play.google.com/store/account/subscriptions");
        return;
      }
      if (source !== "stripe") throw new Error("No active subscription was found to manage.");
      const { url } = await post<{ url: string }>("/api/v1/billing/web/create-portal-session", {});
      if (!url) throw new Error("Subscription management did not return a URL.");
      window.location.assign(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open subscription management.");
      setBusy(false);
    }
  }

  return <main className="page-shell"><div className="page-toolbar"><Link href="/account" className="back-link">← Account</Link></div>
    <h1 className="page-title">Manage subscription.</h1><p className="lead">{source === "stripe" ? "View your billing details or make changes in the Stripe customer portal." : source === "app_store" ? "Manage or cancel your subscription in your Apple account settings." : source === "play_store" ? "Manage or cancel your subscription in Google Play." : "Manage or cancel your subscription with the store where you purchased it."}</p>
    {error && <p className="error" role="alert">{getFriendlyErrorMessage(error)}</p>}
    <button className="button" disabled={!ready || busy || (!!user && !source)} onClick={openPortal}>{busy ? "Opening…" : !user ? "Log in to continue" : source === "app_store" ? "Open Apple subscriptions" : source === "play_store" ? "Open Google Play subscriptions" : "Open Stripe portal"}</button>
  </main>;
}
