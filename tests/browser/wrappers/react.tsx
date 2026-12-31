import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Chart, Workspace } from "svechka/react";
import { start } from "./page";

const App = () => {
  const [options, setOptions] = useState(start);
  window.change = (changes) => setOptions({ ...options, ...changes });
  return (
    <>
      <Chart {...options} className="chart" ref={(chart) => void (window.chart = chart)} />
      <Workspace
        chart={options}
        className="workspace"
        ref={(workspace) => void (window.workspace = workspace)}
      />
    </>
  );
};

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
