import { chartTypeRegistry } from "./chart-types/registry";
import type { ChartOptions } from "./chart/options";
import { isTimeframe } from "./data/timeframe";
import { LAYOUT_IDS, parseLayoutState, type LayoutState } from "./layout/layout";
import { SCALE_MODES } from "./state/parse";
import { adoptStyles } from "./styles";
import { TOP_BAR_ITEMS, type WorkspaceOptions } from "./ui/types";
import type { Workspace } from "./ui/workspace";
import { mountWorkspace, type MountedWorkspace } from "./update";

const STYLES = `
:host { display: block; height: 400px; }
:host([hidden]) { display: none; }
.svechka-host { height: 100%; }
`;

const ATTRIBUTES = [
  "symbol",
  "timeframe",
  "chart-type",
  "scale-mode",
  "theme",
  "timezone",
  "locale",
  "layout",
  "top-bar",
  "drawing-bar",
  "legend",
] as const;

type Attribute = (typeof ATTRIBUTES)[number];

/** What does not fit into an attribute. */
interface Properties {
  feed?: ChartOptions["feed"];
  data?: ChartOptions["data"];
  markers?: ChartOptions["markers"];
  messages?: WorkspaceOptions["messages"];
  options?: WorkspaceOptions;
}

const invalid = (name: Attribute, value: string, hint: string) =>
  new Error(`<svechka-chart ${name}="${value}">: ${hint}`);

const oneOf = <T extends string>(name: Attribute, value: string, choices: readonly T[]): T => {
  if (!choices.includes(value as T)) throw invalid(name, value, `use one of ${choices.join(", ")}`);
  return value as T;
};

const parseTimeframe = (value: string) => {
  if (!isTimeframe(value))
    throw invalid("timeframe", value, "use a form like 5m, 4h, 1d, 1w or 1M");
  return value;
};

const parseTimezone = (value: string) => {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }) && value;
  } catch {
    throw invalid("timezone", value, "use an IANA name like Europe/Berlin");
  }
};

const parseLocale = (value: string) => {
  try {
    return Intl.getCanonicalLocales(value)[0];
  } catch {
    throw invalid("locale", value, "use a BCP 47 tag like en-US");
  }
};

const withoutEmpty = <T extends object>(values: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined && value !== null),
  ) as Partial<T>;

// There are no elements on a server, but a page that renders there may import this file.
const Base = globalThis.HTMLElement ?? (class {} as typeof HTMLElement);

/**
 * `<svechka-chart symbol="BTCUSDT" timeframe="1h">`: a `Workspace` in a shadow root, 400px high
 * unless the page says otherwise.
 *
 * Attributes: `symbol`, `timeframe`, `chart-type`, `scale-mode`, `theme`, `timezone`, `locale` and
 * `layout` mean the same as the options; `top-bar` lists the items to show, or is `none`;
 * `drawing-bar="none"` and `legend="none"` hide those.
 *
 * Changes to attributes and properties are collected and applied together in a microtask, and the
 * workspace is created in one too. So the script that imports the element can still set everything,
 * in any order.
 *
 * Events: `ready` when a workspace was created, `statechange` when `state` would return something
 * new.
 */
export class SvechkaChartElement extends Base {
  static readonly observedAttributes: readonly string[] = ATTRIBUTES;

  readonly #container: HTMLElement;
  #properties: Properties = {};
  /** For the next workspace: set by the host, or left by the last one. */
  #state: LayoutState | null = null;
  /** What the last workspace had. Changes since then win over the state it left. */
  #applied: WorkspaceOptions | null = null;
  #mounted: MountedWorkspace | null = null;
  #workspace: Workspace | null = null;
  #scheduled = false;

  constructor() {
    super();
    this.#container = this.ownerDocument.createElement("div");
    this.#container.className = "svechka-host";
    this.attachShadow({ mode: "open" }).append(this.#container);
    adoptStyles(this.#container, STYLES);
    // Properties that were set before the element was defined hide the accessors of this class.
    const own = this as Record<string, unknown>;
    for (const name of ["feed", "data", "markers", "messages", "options", "state"]) {
      if (!Object.hasOwn(own, name)) continue;
      const value = own[name];
      delete own[name];
      try {
        own[name] = value;
      } catch (cause) {
        // A wrong state. An element whose constructor throws would stay empty for good.
        reportError(cause);
      }
    }
  }

  /** See `ChartOptions.feed`. */
  get feed(): Properties["feed"] {
    return this.#properties.feed;
  }
  set feed(feed) {
    this.#set({ feed });
  }

  /** See `ChartOptions.data`. New bars need a new array. */
  get data(): Properties["data"] {
    return this.#properties.data;
  }
  set data(data) {
    this.#set({ data });
  }

  /** See `Chart.setMarkers`. New markers need a new array. */
  get markers(): Properties["markers"] {
    return this.#properties.markers;
  }
  set markers(markers) {
    this.#set({ markers });
  }

  /** Translations of the interface, for example `ru`. */
  get messages(): Properties["messages"] {
    return this.#properties.messages;
  }
  set messages(messages) {
    this.#set({ messages });
  }

  /**
   * Everything else that a `Workspace` takes. Attributes and the other properties win over it. After
   * the start only `chart`, `layout`, `topBar`, `drawingBar`, `legend` and `messages` have an effect.
   */
  get options(): Properties["options"] {
    return this.#properties.options;
  }
  set options(options) {
    this.#set({ options });
  }

  /**
   * What the user set up. Setting it restores that, and wins over attributes and options. Null
   * changes nothing. Throws `StateError` when it is not valid.
   */
  get state(): LayoutState | null {
    return this.workspace?.layout.getState() ?? this.#state;
  }
  set state(state) {
    if (!state) return;
    // Without a workspace, asking for it would create one before the host has set the rest.
    const workspace = this.#mounted && this.workspace;
    if (!workspace) {
      this.#state = parseLayoutState(state);
      this.#applied = null;
    } else workspace.layout.setState(state);
  }

  /** Null while the element is not in a document. Applies waiting changes first. */
  get workspace(): Workspace | null {
    if (this.#scheduled) this.#apply();
    return this.#workspace;
  }

  connectedCallback(): void {
    this.#schedule();
  }

  disconnectedCallback(): void {
    this.#schedule();
  }

  /** In another document, as when it is moved to a picture-in-picture window. */
  adoptedCallback(): void {
    // The styles and observers stay behind.
    this.#close();
    adoptStyles(this.#container, STYLES);
  }

  attributeChangedCallback(): void {
    this.#schedule();
  }

  #set(properties: Properties): void {
    this.#properties = { ...this.#properties, ...properties };
    this.#schedule();
  }

  /** After a microtask, an element that was only moved in the document is connected again. */
  #schedule(): void {
    if (this.#scheduled) return;
    this.#scheduled = true;
    queueMicrotask(() => {
      if (this.#scheduled) this.#apply();
    });
  }

  #close(): void {
    if (this.#mounted) this.#state = this.#mounted.destroy();
    this.#mounted = this.#workspace = null;
  }

  #apply(): void {
    this.#scheduled = false;
    if (!this.isConnected) return this.#close();
    const options = this.#read();
    this.#mounted ??= mountWorkspace(
      this.#container,
      { ...(this.#applied ?? options), ...(this.#state && { state: this.#state }) },
      (workspace) => {
        this.#workspace = workspace;
        workspace.layout.on("stateChange", () =>
          this.dispatchEvent(new CustomEvent("statechange")),
        );
        queueMicrotask(() => this.dispatchEvent(new CustomEvent("ready")));
      },
    );
    this.#mounted.update(options);
    this.#applied = options;
  }

  /** Attributes and properties as options. */
  #read(): WorkspaceOptions {
    const read = <T>(name: Attribute, parse: (value: string) => T): T | undefined => {
      const value = this.getAttribute(name);
      return value === null ? undefined : parse(value);
    };
    const unlessNone = (value: string) => value !== "none";
    const { options, messages, ...properties } = this.#properties;
    return {
      ...options,
      ...withoutEmpty({
        messages,
        layout: read("layout", (value) => oneOf("layout", value, LAYOUT_IDS)),
        topBar: read(
          "top-bar",
          (value) =>
            unlessNone(value) &&
            (value.match(/\S+/g) ?? []).map((item) => oneOf("top-bar", item, TOP_BAR_ITEMS)),
        ),
        drawingBar: read("drawing-bar", unlessNone),
        legend: read("legend", unlessNone),
      }),
      chart: {
        ...options?.chart,
        ...withoutEmpty({
          ...properties,
          symbol: read("symbol", String),
          timeframe: read("timeframe", parseTimeframe),
          chartType: read("chart-type", (value) =>
            oneOf(
              "chart-type",
              value,
              chartTypeRegistry.list().map(({ type }) => type),
            ),
          ),
          scaleMode: read("scale-mode", (value) => oneOf("scale-mode", value, SCALE_MODES)),
          theme: read("theme", (value) => oneOf("theme", value, ["auto", "light", "dark"])),
          timezone: read("timezone", parseTimezone),
          locale: read("locale", parseLocale),
        }),
      },
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "svechka-chart": SvechkaChartElement;
  }
}

const elements = globalThis.customElements;
if (elements && !elements.get("svechka-chart"))
  elements.define("svechka-chart", SvechkaChartElement);
