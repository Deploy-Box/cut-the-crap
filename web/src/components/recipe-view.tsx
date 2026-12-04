"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { getFriendlyErrorMessage } from "@/lib/error-messages";
import { post } from "@/lib/api";
import type { Recipe } from "@/lib/types";

const reportCategories = [
  "Incorrect ingredients",
  "Incorrect instructions",
  "Missing or unclear information",
  "This page is not a recipe",
  "Other",
];

function getSafeSource(sourceUrl?: string): string | null {
  try {
    const url = new URL(sourceUrl ?? "");
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch { /* No valid source link. */ }
  return null;
}

export function RecipeView({ recipe, sourceUrl }: { recipe: Recipe; sourceUrl?: string }) {
  const [showIngredients, setShowIngredients] = useState(false);

  const metadata = [
    ["Prep", recipe.prep_time], ["Cook", recipe.cook_time], ["Cool", recipe.cool_time],
    ["Chill", recipe.chill_time], ["Rest", recipe.rest_time], ["Marinate", recipe.marinate_time],
    ["Soak", recipe.soak_time], ["Total", recipe.total_time], ["Servings", recipe.servings],
  ].filter(([, value]) => value);
  const safeSource = getSafeSource(sourceUrl);

  return <article className="recipe">
    <h1>{recipe.title}</h1>
    {recipe.description && <p className="lead">{recipe.description}</p>}
    {safeSource && <a className="source-link" href={safeSource} target="_blank" rel="noopener noreferrer">View original recipe ↗</a>}
    {metadata.length > 0 && <dl className="recipe-meta">{metadata.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {recipe.ingredients.length > 0 && <section className="recipe-section"><h2>Ingredients</h2>
      <ul className="ingredient-list">{recipe.ingredients.map((item, i) => <li key={i}><label><input type="checkbox" /><span>{item}</span></label></li>)}</ul>
    </section>}
    {recipe.steps.length > 0 && <section className="recipe-section"><div className="section-heading"><h2>Instructions</h2><label className="toggle"><input type="checkbox" checked={showIngredients} onChange={(e) => setShowIngredients(e.target.checked)} /> Show step ingredients</label></div>
      <ol className="steps">{recipe.steps.map((step, i) => <li key={i}><span className="step-number">{String(i + 1).padStart(2, "0")}</span><div>{typeof step === "string" ? step : step.instruction}{showIngredients && typeof step !== "string" && step.ingredients && <ul>{step.ingredients.map((ingredient, j) => <li key={j}>{ingredient}</li>)}</ul>}</div></li>)}</ol>
    </section>}
    {recipe.notes && recipe.notes.length > 0 && <section className="recipe-section"><h2>Notes</h2><ul>{recipe.notes.map((note, i) => <li key={i}>{note}</li>)}</ul></section>}
  </article>;
}

export function RecipeReport({ recipe, sourceUrl }: { recipe: Recipe; sourceUrl?: string }) {
  const [reportCategory, setReportCategory] = useState("");
  const [reportDetails, setReportDetails] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [reportError, setReportError] = useState("");
  const reportDialog = useRef<HTMLDialogElement>(null);
  const safeSource = getSafeSource(sourceUrl);

  function openReport() {
    setReportCategory("");
    setReportDetails("");
    setReportSent(false);
    setReportError("");
    reportDialog.current?.showModal();
  }

  function closeReport() {
    reportDialog.current?.close();
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportCategory || reporting) return;

    setReporting(true);
    setReportError("");
    const message = [
      "Recipe report",
      `Category: ${reportCategory}`,
      `Recipe: ${recipe.title}`,
      `Source: ${safeSource ?? "Unavailable"}`,
      reportDetails.trim() ? `More information: ${reportDetails.trim()}` : "",
    ].filter(Boolean).join("\n");

    try {
      await post("/api/v1/feedback/send", { message });
      setReportSent(true);
    } catch (error) {
      setReportError(getFriendlyErrorMessage(error instanceof Error ? error.message : "Could not send this report."));
    } finally {
      setReporting(false);
    }
  }

  return <>
    <button className="report-button" type="button" aria-label="Report a problem with this recipe" title="Report a problem" onClick={openReport}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
        <path d="M10.27 4.82a2 2 0 0 1 3.46 0l7.06 12.22a2 2 0 0 1-1.73 3H4.94a2 2 0 0 1-1.73-3L10.27 4.82Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M12 9v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="12" cy="16.5" r=".9" fill="currentColor" />
      </svg>
    </button>
    <dialog className="report-dialog" ref={reportDialog} aria-labelledby="report-dialog-title">
      <div className="report-dialog-header">
        <h2 id="report-dialog-title">{reportSent ? "Report received" : "Report a recipe problem"}</h2>
        <button className="report-dialog-close" type="button" aria-label="Close report dialog" onClick={closeReport}>×</button>
      </div>
      {reportSent ? <>
        <p className="report-description" role="status">Thanks for helping us improve this recipe.</p>
        <div className="report-actions">
          <button className="button" type="button" onClick={closeReport}>Done</button>
        </div>
      </> : <>
        <p className="report-description">Tell us what went wrong with this recipe.</p>
        <form className="report-form" onSubmit={submitReport}>
          <div>
            <label className="field-label" htmlFor="report-category">Category</label>
            <select className="form-control" id="report-category" required value={reportCategory} onChange={(event) => setReportCategory(event.target.value)}>
              <option value="">Select a category</option>
              {reportCategories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="report-details">More information <span className="muted">(optional)</span></label>
            <textarea className="form-control" id="report-details" rows={4} maxLength={2000} value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} />
          </div>
          {reportError && <p className="error" role="alert">{reportError}</p>}
          <div className="report-actions">
            <button className="button button-secondary" type="button" onClick={closeReport}>Cancel</button>
            <button className="button" type="submit" disabled={reporting || !reportCategory}>{reporting ? "Sending…" : "Send report"}</button>
          </div>
        </form>
      </>}
    </dialog>
  </>;
}
