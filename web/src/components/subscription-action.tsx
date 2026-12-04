import Link from "next/link";

export function SubscriptionAction({ isPro }: { isPro: boolean | null }) {
  if (isPro === null) return null;

  return isPro
    ? <Link className="button button-secondary button-small" href="/customer-center">Manage subscription</Link>
    : <Link className="button button-secondary button-small" href="/upgrade">Upgrade to Pro</Link>;
}
