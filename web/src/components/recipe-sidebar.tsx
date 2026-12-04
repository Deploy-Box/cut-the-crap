"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ProBadge } from "@/components/pro-badge";
import { api } from "@/lib/api";
import { getFriendlyErrorMessage } from "@/lib/error-messages";
import type { SavedRecipe, User } from "@/lib/types";

type RecipeKind = "saved" | "history";
const PAGE_SIZE = 5;

export function SidebarRecipeList({ recipes, kind, onNavigate }: { recipes: SavedRecipe[]; kind: RecipeKind; onNavigate: () => void }) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  if (recipes.length === 0) return <p className="sidebar-empty">{kind === "saved" ? "No saved recipes yet." : "No recent recipes yet."}</p>;

  return <>
    <ul className="sidebar-recipe-list">
      {recipes.slice(0, visibleCount).map((recipe) => <li key={recipe.id}>
        <Link href={`/result?${kind === "saved" ? "savedRecipeId" : "historyRecipeId"}=${encodeURIComponent(recipe.id)}`} onClick={onNavigate}>{recipe.title}</Link>
      </li>)}
    </ul>
    {visibleCount < recipes.length && <button className="sidebar-more" type="button" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>Show more</button>}
  </>;
}

function RecipeSection({ kind, onNavigate }: { kind: RecipeKind; onNavigate: () => void }) {
  const [state, setState] = useState<{ status: "loading" } | { status: "loaded"; recipes: SavedRecipe[] } | { status: "error"; message: string }>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const path = kind === "saved" ? "/api/v1/recipes" : "/api/v1/recipes/history";
    api<{ recipes: SavedRecipe[] }>(path).then(({ recipes }) => {
      if (active) setState({ status: "loaded", recipes });
    }).catch((error: unknown) => {
      if (active) setState({ status: "error", message: getFriendlyErrorMessage(error) });
    });
    return () => { active = false; };
  }, [kind, attempt]);

  return <details className="sidebar-section" open>
    <summary><span>{kind === "saved" ? "Saved recipes" : "History"}</span><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m5 7 5 5 5-5" /></svg></summary>
    {state.status === "loading" && <p className="sidebar-empty" role="status">Loading recipes…</p>}
    {state.status === "loaded" && <SidebarRecipeList recipes={state.recipes} kind={kind} onNavigate={onNavigate} />}
    {state.status === "error" && <div className="sidebar-error" role="alert"><p>Could not load {kind === "saved" ? "saved recipes" : "history"}. {state.message}</p><button className="sidebar-more" type="button" onClick={() => { setState({ status: "loading" }); setAttempt((value) => value + 1); }}>Try again</button></div>}
  </details>;
}

export function SidebarProfile({ user, isPro, onNavigate }: { user: User; isPro: boolean | null; onNavigate: () => void }) {
  return <Link href="/account" className="sidebar-profile" aria-label={`Account settings for ${user.name || user.email}${isPro ? ", Pro subscriber" : ""}`} onClick={onNavigate}>
    <span className="sidebar-avatar" aria-hidden="true">{(user.name || user.email).trim().charAt(0).toUpperCase()}</span>
    <span className="sidebar-profile-name"><strong>{user.name || user.email}</strong>{isPro && <ProBadge compact />}</span>
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m7 4 6 6-6 6" /></svg>
  </Link>;
}

export function RecipeSidebar({ user, onClose }: { user: User; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isPro, setIsPro] = useState<boolean | null>(null);
  const [subscriptionError, setSubscriptionError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    api<{ entitlements: Record<string, { status: string }> }>("/api/v1/me/entitlements")
      .then(({ entitlements }) => {
        if (active) setIsPro(entitlements.pro?.status === "active");
      }).catch((error: unknown) => {
        if (active) setSubscriptionError(getFriendlyErrorMessage(error));
      });
    return () => { active = false; };
  }, [user.id]);

  function close() {
    dialogRef.current?.close();
  }

  return <dialog
    ref={dialogRef}
    id="recipe-sidebar"
    className="recipe-sidebar"
    aria-labelledby="sidebar-title"
    onClose={onClose}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
    }}
  >
    <div className="sidebar-heading">
      <div><span className="sidebar-eyebrow">Your kitchen</span><h2 id="sidebar-title">Recipes.</h2></div>
      <button className="sidebar-close" type="button" aria-label="Close menu" onClick={close} autoFocus>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
      </button>
    </div>
    <nav className="sidebar-content" aria-label="Recipe navigation">
      <RecipeSection kind="saved" onNavigate={close} />
      <RecipeSection kind="history" onNavigate={close} />
    </nav>
    <div className="sidebar-footer">
      <Link href="/tools" className="sidebar-tools-link" onClick={close}>More ways to use Cut The Crap <span aria-hidden="true">→</span></Link>
      {subscriptionError && <p className="sidebar-error" role="alert">Could not load subscription status. {subscriptionError}</p>}
      <SidebarProfile user={user} isPro={isPro} onNavigate={close} />
    </div>
  </dialog>;
}
