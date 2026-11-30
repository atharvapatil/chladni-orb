import { useEffect, useState } from "react";
import { AGENT_FACTS, AGENT_SETUP_PROMPT, AGENT_VERIFY_PROMPT } from "./agent";
import { copyToClipboard } from "./clipboard";
import { Button } from "./components/Button";
import { SiteHeader } from "./components/SiteHeader";
import { useTheme } from "./site";
import "./styles.css";

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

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
          <h1>Give your agent the whole integration brief.</h1>
          <p>
            Chladni Orb is designed to be installed by a coding agent, not merely read about by a
            person. These prompts state the goal, constraints, lifecycle, verification steps, and
            acceptance criteria so an agent can integrate the plate without guessing.
          </p>
        </section>

        <section className="agent-facts" aria-label="Integration facts">
          {AGENT_FACTS.map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </section>

        <div className="agents-grid">
          <CopyBlock
            title="Set up the plate"
            note="Paste this into Cursor, Claude Code, Devin, Windsurf, or another coding agent inside the target project."
            text={AGENT_SETUP_PROMPT}
          />
          <CopyBlock
            title="Review an existing integration"
            note="Use this as a second pass after implementation, especially before shipping."
            text={AGENT_VERIFY_PROMPT}
          />
        </div>

        <section className="machine-docs">
          <div>
            <p className="eyebrow">Machine-readable docs</p>
            <h2>Canonical context for agents and retrieval systems.</h2>
            <p>
              The site publishes plain-text and JSON entry points that agents can fetch without
              executing JavaScript. They cover installation, audio sources, state transitions,
              parameters, presets, fallback behavior, and verification.
            </p>
          </div>
          <div className="machine-links">
            <a href={asset("llms.txt")}>
              <b>llms.txt</b>
              <span>Short index and preferred reading order</span>
            </a>
            <a href={asset("llms-full.txt")}>
              <b>llms-full.txt</b>
              <span>Complete agent-oriented integration manual</span>
            </a>
            <a href={asset("agent.json")}>
              <b>agent.json</b>
              <span>Structured package, API, and workflow metadata</span>
            </a>
          </div>
        </section>

        <section className="agent-workflow">
          <p className="eyebrow">Recommended workflow</p>
          <h2>Start simulated, then connect real audio.</h2>
          <ol>
            <li>
              <b>Install with the setup prompt.</b> The agent chooses the React or core entry point
              from the host project instead of guessing.
            </li>
            <li>
              <b>Render with SimulatedVoice first.</b> It works without microphone permission, so
              layout and state transitions can be verified immediately.
            </li>
            <li>
              <b>Wire the real agent lifecycle.</b> Map dialing, user speech, agent speech, and call
              end to the four explicit states.
            </li>
            <li>
              <b>Swap in production audio.</b> Use an existing Web Audio analyser or the microphone
              and element helpers.
            </li>
            <li>
              <b>Run the review prompt.</b> It checks lifecycle cleanup, unsupported-browser
              behavior, types, and build health.
            </li>
          </ol>
        </section>
      </main>
    </div>
  );
}
