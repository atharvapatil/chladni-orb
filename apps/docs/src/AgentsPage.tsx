import { useEffect, useState } from "react";
import { AGENT_SETUP_PROMPT } from "./agent";
import { copyToClipboard } from "./clipboard";
import { Button } from "./components/Button";
import { SiteHeader } from "./components/SiteHeader";
import { useTheme } from "./site";
import "./styles.css";

function CopyBlock({ title, text, note }: { title: string; text: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!(await copyToClipboard(text))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <section className="agent-copy-card">
      <div className="agent-copy-head">
        <h2>{title}</h2>
        <Button onClick={() => void copy()}>{copied ? "Copied" : "Copy prompt"}</Button>
      </div>
      {note && <p>{note}</p>}
      <pre>
        <code>{text}</code>
      </pre>
    </section>
  );
}

export function AgentsPage() {
  const [theme, toggleTheme] = useTheme();

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  return (
    <div className="agents-page">
      <SiteHeader theme={theme} onToggleTheme={toggleTheme} active="agents" />
      <main className="agents-main">
        <section className="agents-hero">
          <p className="eyebrow">For coding agents</p>
          <h1>Install with your coding agent.</h1>
          <p>
            Paste the prompt into your coding agent. It installs Chladni Orb, connects audio, and
            verifies the integration.
          </p>
        </section>

        <div className="agents-grid">
          <CopyBlock
            title="Set up the plate"
            note="Paste this into Cursor, Claude Code, Devin, Windsurf, or another coding agent inside the target project."
            text={AGENT_SETUP_PROMPT}
          />
        </div>
      </main>
    </div>
  );
}
