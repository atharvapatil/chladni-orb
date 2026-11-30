import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { AgentsPage } from "./AgentsPage";
import { App } from "./App";
import { DocsPage } from "./docs/DocsPage";
import { useRoute } from "./site";

const DemoPage = lazy(() => import("./demo/DemoPage").then((m) => ({ default: m.DemoPage })));

function Root() {
  const hash = useRoute();
  if (hash.startsWith("#/docs")) return <DocsPage hash={hash} />;
  if (hash.startsWith("#/demo")) {
    return (
      <Suspense
        fallback={
          <div className="route-loading" role="status">
            Loading the 3D demo…
          </div>
        }
      >
        <DemoPage />
      </Suspense>
    );
  }
  if (hash.startsWith("#/agents")) return <AgentsPage />;
  return <App />;
}

const el = document.getElementById("root");
if (!el) throw new Error("missing #root");

createRoot(el).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
