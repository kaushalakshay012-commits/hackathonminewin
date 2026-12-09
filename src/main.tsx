import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { run } from "./workers/client";
import { defaultParams } from "./engine/types";
import { localDate } from "./utils/formatters";
import "./style.css";
const root = document.getElementById("root")!;
run({ op: "demo", params: defaultParams(localDate()) })
  .then((initial) => {
    createRoot(root).render(<App initial={initial} />);
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
  })
  .catch(() => {
    root.replaceChildren();
    const heading = document.createElement("h1");
    heading.textContent = "The planning workspace could not start.";
    const retry = document.createElement("button");
    retry.textContent = "Reload workspace";
    retry.onclick = () => location.reload();
    root.append(heading, retry);
  });
