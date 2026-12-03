"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { CheckoutStatus } from "@/components/checkout-status";
import { ProBadge } from "@/components/pro-badge";
import { SubscriptionAction } from "@/components/subscription-action";
import { api } from "@/lib/api";
import { getFriendlyErrorMessage } from "@/lib/error-messages";

export default function AccountPage() {
  const { user, ready, login, logout, deleteAccount } = useAuth();
  const router = useRouter();
  const [subscription, setSubscription] = useState<{ userId: string; isPro: boolean } | null>(null);
  const activatedUserId = useRef<string | null>(null);
  const [error, setError] = useState("");
  const [subscriptionError, setSubscriptionError] = useState<{ userId: string; message: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const userId = user?.id;
  const isPro = subscription && subscription.userId === userId ? subscription.isPro : null;

  const handleProActivated = useCallback(() => {
    if (!userId) return;
    activatedUserId.current = userId;
    setSubscription({ userId, isPro: true });
    setSubscriptionError(null);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    activatedUserId.current = null;
    api<{ entitlements: Record<string, { status: string }> }>("/api/v1/me/entitlements")
      .then(({ entitlements }) => {
        if (active && activatedUserId.current !== userId) {
          setSubscription({ userId, isPro: entitlements.pro?.status === "active" });
        }
      })
      .catch((e: unknown) => {
        if (active && activatedUserId.current !== userId) setSubscriptionError({ userId, message: e instanceof Error ? e.message : "Could not load subscription status." });
      });
    return () => { active = false; };
  }, [userId]);

  async function removeAccount() {
    setDeleting(true);
    setError("");
    try { await deleteAccount(); router.replace("/"); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not delete your account."); setDeleting(false); }
  }

  if (!ready) return <main className="page-shell">Loading account…</main>;
  if (!user) return <main className="page-shell empty-state"><h1>Sign in to your account.</h1><p>Manage your subscription and account settings here.</p><button className="button" onClick={() => void login().catch(() => setError("Could not start sign in."))}>Log in</button>{error && <p className="error" role="alert">{getFriendlyErrorMessage(error)}</p>}</main>;
  return <main className="page-shell">
    <h1 className="page-title">Hello, {user.name || user.email}.{isPro && <ProBadge />}</h1>
    <p className="muted">{user.email}</p>
    <CheckoutStatus onProActivated={handleProActivated} />
    {error && <p className="error" role="alert">{getFriendlyErrorMessage(error)}</p>}
    {subscriptionError && subscriptionError.userId === userId && <p className="error" role="alert">Could not load subscription status. {getFriendlyErrorMessage(subscriptionError.message)}</p>}
    <section className="account-actions"><h2 className="section-title">Account</h2><div className="chips"><SubscriptionAction isPro={isPro} /><button className="button button-secondary button-small" onClick={() => void logout().catch(() => setError("You were signed out locally, but the sign-out request failed."))}>Log out</button>{!confirming && <button className="button button-secondary button-small button-danger" onClick={() => setConfirming(true)}>Delete account</button>}</div>
      {confirming && <div className="delete-confirmation"><p className="muted">Permanently delete your account and saved recipes.</p><div className="chips"><button className="button button-small" disabled={deleting} onClick={removeAccount}>{deleting ? "Deleting…" : "Yes, delete my account"}</button><button className="button button-secondary button-small" disabled={deleting} onClick={() => setConfirming(false)}>Cancel</button></div></div>}
    </section>
  </main>;
}
