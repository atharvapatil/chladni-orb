import { BrandLockup } from "./Brand";
import { Button } from "./Button";

export interface SiteHeaderProps {
  theme: "dark" | "light";
  onToggleTheme(): void;
  active?: "home" | "demo" | "docs" | "agents";
}

const LINKS = [
  { id: "home", href: "#/docs/guide/quick-start", label: "Quick start" },
  { id: "demo", href: "#/demo", label: "Demo" },
  { id: "docs", href: "#/docs", label: "Docs" },
  { id: "agents", href: "#/agents", label: "Agents" },
] as const;

export function SiteHeader({ theme, onToggleTheme, active }: SiteHeaderProps) {
  return (
    <header className="nav">
      <a className="brand" href="#top" aria-label="Chladni Orb home">
        <BrandLockup />
      </a>
      <nav aria-label="Primary">
        {LINKS.map((link) => (
          <a
            key={link.id}
            href={link.href}
            className={active === link.id ? "is-active" : undefined}
            aria-current={active === link.id ? "page" : undefined}
          >
            {link.label}
          </a>
        ))}
      </nav>
      <div className="nav-right">
        <a href="https://github.com/atharvapatil/chladni-orb">GitHub</a>
        <Button
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          onClick={onToggleTheme}
        >
          {theme === "dark" ? "☀ Light" : "☾ Dark"}
        </Button>
      </div>
    </header>
  );
}
