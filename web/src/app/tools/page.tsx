import Link from "next/link";

export default function ToolsPage() {
  return <main className="page-shell">
    <div className="page-toolbar"><Link href="/" className="back-link">← Back to recipes</Link></div>
    <p className="tools-eyebrow">Companion tools</p>
    <h1 className="page-title">More ways to get to the good part.</h1>
    <p className="tools-description">Bring Cut The Crap wherever you find and cook recipes.</p>
    <div className="tools-grid">
      <article className="tool-card">
        <span className="tool-number">01</span>
        <h2>Mobile app</h2>
        <p>Save recipes and keep cooking mode close at hand.</p>
        <span className="tool-status">In development</span>
      </article>
      <article className="tool-card tool-card-clickable">
        <a className="tool-card-link" href="https://addons.mozilla.org/en-US/firefox/addon/cutthecrap/">
          <span className="tool-number">02</span>
          <h2>Firefox extension</h2>
          <p>Send a recipe page from your browser in one click.</p>
          <span className="tool-action">Get the Firefox extension <span aria-hidden="true">↗</span></span>
        </a>
      </article>
      <article className="tool-card">
        <span className="tool-number">03</span>
        <h2>Chrome extension</h2>
        <p>Send a recipe page from Chrome in one click.</p>
        <span className="tool-status">In development</span>
      </article>
      <article className="tool-card">
        <span className="tool-number">04</span>
        <h2>Edge extension</h2>
        <p>Send a recipe page from Microsoft Edge in one click.</p>
        <span className="tool-status">In development</span>
      </article>
      <article className="tool-card">
        <span className="tool-number">05</span>
        <h2>ChatGPT plugin</h2>
        <p>Get clean, cookable recipes right inside ChatGPT.</p>
        <span className="tool-status">In development</span>
      </article>
      <article className="tool-card">
        <span className="tool-number">06</span>
        <h2>Amazon Alexa</h2>
        <p>Bring Cut The Crap to Amazon Alexa.</p>
        <span className="tool-status">Planned</span>
      </article>
    </div>
  </main>;
}
