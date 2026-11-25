import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { DemoPage } from "./demo/DemoPage";
import { DocsPage } from "./docs/DocsPage";
import { useRoute } from "./site";

function Root() {
  const hash = useRoute();
  if (hash.startsWith("#/docs")) return <DocsPage hash={hash} />;
  if (hash.startsWith("#/demo")) return <DemoPage />;
  return <App />;
}

const el = document.getElementById("root");
if (!el) throw new Error("missing #root");

createRoot(el).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
