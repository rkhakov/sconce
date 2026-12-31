import { localStorageStore, persist, StateError, type StateStore } from "svechka";
import { Workspace } from "svechka/ui";
import { demoFeed } from "../shared/demo-feed";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const container = byId("chart");
const json = byId<HTMLTextAreaElement>("json");
const log = (text: string) => (byId("log").textContent = text);

/** Stands in for your API. It forgets everything when the page is closed. */
let saved = "null";
const wait = () => new Promise((resolve) => setTimeout(resolve, 600));
/** The last save. A workspace that opens while another one still saves has to wait for it. */
let saving: Promise<unknown> = Promise.resolve();
const server: StateStore<unknown> = {
  async load() {
    await saving;
    log("GET /charts/42 …");
    await wait();
    log(saved === "null" ? "GET /charts/42: nothing saved yet" : "GET /charts/42: restored");
    return JSON.parse(saved);
  },
  async save(state) {
    log("PUT /charts/42 …");
    await (saving = wait());
    saved = JSON.stringify(state);
    log(`PUT /charts/42: ${saved.length} bytes saved`);
  },
};
const stores = { browser: localStorageStore("svechka-example"), server };

let workspace: Workspace;
const open = (name: keyof typeof stores) => {
  workspace = new Workspace(container, {
    chart: { feed: demoFeed, symbol: "ETHUSDT", timeframe: "4h", indicators: ["volume"] },
  });
  log("");
  // From here on every change is saved. Destroying the workspace saves what is pending.
  void persist(workspace.layout, stores[name]);
  for (const id of ["browser", "server"]) byId(id).ariaPressed = String(id === name);
};
for (const name of ["browser", "server"] as const)
  byId(name).onclick = () => {
    workspace.destroy();
    open(name);
  };
open("browser");

byId("export").onclick = () => {
  json.value = JSON.stringify(workspace.layout.getState(), null, 2);
};
byId("import").onclick = () => {
  try {
    workspace.layout.setState(JSON.parse(json.value));
    log("Imported");
  } catch (error) {
    if (!(error instanceof StateError || error instanceof SyntaxError)) throw error;
    log(error.message);
  }
};
