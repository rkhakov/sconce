import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { chartTypeRegistry } from "../src/chart-types/registry";
import { drawingRegistry } from "../src/drawings/manager";
import type { Fields } from "../src/fields";
import { indicatorRegistry } from "../src/indicators/manager";
import { inferPriceFormat } from "../src/view/format";
import { DARK, LIGHT, THEME_TOKENS } from "../src/view/theme";
import { makeBars } from "./helpers";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");
const pages = [
  "README.md",
  "CONTRIBUTING.md",
  "CHANGELOG.md",
  ...readdirSync(join(root, "docs")).flatMap((name) =>
    name.endsWith(".md") ? [`docs/${name}`] : [],
  ),
];

/** Values that the short examples use without saying where they come from. */
const GIVEN = `
declare const container: HTMLElement;
declare const feed: import("svechka").Datafeed;
declare const bars: import("svechka").BarInput[];
declare const chart: import("svechka").Chart;
declare const layout: import("svechka").ChartLayout;
`;

/** Where each entry of the package starts. Vue components have no members to compare. */
const ENTRIES = {
  svechka: "src/index.ts",
  "svechka/ui": "src/ui/index.ts",
  "svechka/react": "src/react.tsx",
  "svechka/svelte": "src/svelte/index.ts",
  "svechka/element": "src/element.ts",
};

/** The TypeScript blocks as files, by path. "```ts name.ts" lets another block import a block. */
const blocks = new Map(
  pages.flatMap((page) => {
    const text = read(page);
    return [...text.matchAll(/^```(tsx?)(?: (\S+))?\n(.*?)^```/gms)].map((match) => {
      const [, kind, name, code] = match;
      const line = text.slice(0, match.index).split("\n").length;
      // Starts on the line it has in the page, for the messages, and is always a module.
      const file = join(root, `${page}.blocks`, name ?? `line-${line}.${kind}`);
      return [file, `${"\n".repeat(line)}${code}\nexport {};`] as const;
    });
  }),
);

const compile = () => {
  const given = join(root, "docs/given.d.ts");
  const files = new Map([...blocks, [given, GIVEN]]);
  const { config } = ts.readConfigFile(join(root, "tsconfig.json"), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile, directoryExists } = host;
  host.fileExists = (path) => files.has(path) || fileExists(path);
  host.readFile = (path) => files.get(path) ?? readFile(path);
  host.directoryExists = (path) => path.endsWith(".blocks") || directoryExists!(path);
  host.getSourceFile = (path, ...rest) =>
    files.has(path)
      ? ts.createSourceFile(path, files.get(path)!, ts.ScriptTarget.ES2022, true)
      : getSourceFile(path, ...rest);
  return ts.createProgram({
    rootNames: [...files.keys(), ...Object.values(ENTRIES).map((path) => join(root, path))],
    options: { ...options, noUnusedLocals: false, noUnusedParameters: false },
    host,
  });
};

describe("The documentation", () => {
  const program = compile();
  const checker = program.getTypeChecker();

  it("has only TypeScript examples that compile", () => {
    expect(blocks.size).toBeGreaterThan(20);
    const problems = [...blocks.keys()].flatMap((path) => {
      const file = program.getSourceFile(path)!;
      return [
        ...program.getSyntacticDiagnostics(file),
        ...program.getSemanticDiagnostics(file),
      ].map(({ start = 0, messageText }) => {
        const page = path.slice(root.length, path.indexOf(".blocks"));
        const line = file.getLineAndCharacterOfPosition(start).line + 1;
        return `${page}:${line} ${ts.flattenDiagnosticMessageText(messageText, "\n")}`;
      });
    });
    expect(problems).toEqual([]);
  });

  /** Every name in code font, by section of the API reference and by the part it is in. */
  const sections = read("docs/api.md")
    .split(/^(?=## )/m)
    .flatMap((part) => {
      const [first = "", ...rest] = part.split(/^(?=### )/m);
      const entry = /^## `([^`]+)`/.exec(first)?.[1];
      return rest.map((text) => ({
        entry,
        heading: [...(/.*/.exec(text)![0].match(/\w+/g) ?? [])],
        names: new Set((text.match(/`[^`]+`/g) ?? []).join(" ").match(/\w+/g)),
      }));
    });

  it.each(Object.entries(ENTRIES))(
    "describes every export of %s with all its members",
    (entry, path) => {
      const own = sections.filter((section) => section.entry === entry);
      const module = checker.getSymbolAtLocation(program.getSourceFile(join(root, path))!)!;
      const missing = checker.getExportsOfModule(module).flatMap((symbol) => {
        const { name } = symbol;
        const target =
          symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
        // What a wrapper only passes on is described where it comes from.
        const home = own.some(({ names }) => names.has(name)) ? own : sections;
        const section = home.find(({ heading }) => heading.includes(name));
        if (!section) return home.some(({ names }) => names.has(name)) ? [] : [name];
        const isPublic = (member: ts.Symbol) =>
          /^[a-z]\w*$/i.test(member.name) &&
          !(member.flags & ts.SymbolFlags.TypeParameter) &&
          // Left out of the published types.
          !member.getJsDocTags().some(({ name }) => name === "internal");
        const hooks = [
          "connectedCallback",
          "disconnectedCallback",
          "attributeChangedCallback",
          "adoptedCallback",
        ];
        return [...(target.members?.values() ?? [])]
          .filter((member) => isPublic(member) && !hooks.includes(member.name))
          .filter((member) => !section.names.has(member.name))
          .map((member) => `${name}.${member.name}`);
      });
      expect(missing).toEqual([]);
    },
  );

  it("lists every built-in indicator, tool and chart type with its settings and defaults", () => {
    const rows = (page: string) => read(page).replaceAll(/ +/g, " ");
    const expectRow = (page: string, type: string, fields: Fields) => {
      const row = rows(page)
        .split("\n")
        .find((line) => line.startsWith(`| \`${type}\` |`));
      for (const [name, field] of Object.entries(fields))
        expect(row, `${type} in ${page}`).toContain(`\`${name}\` ${JSON.stringify(field.default)}`);
      expect(row, `${type} in ${page}`).toBeDefined();
    };
    for (const { type, params } of indicatorRegistry.list())
      expectRow("docs/indicators.md", type, params);
    for (const { type, style } of drawingRegistry.list())
      expectRow("docs/drawings.md", type, style);
    for (const { type, options } of chartTypeRegistry.list())
      expectRow("docs/chart-types.md", type, options);
  });

  it("lists every color with its light and dark value", () => {
    const text = read("docs/theming.md").replaceAll(/ +/g, " ");
    for (const token of THEME_TOKENS)
      expect(text).toContain(
        `| \`--svechka-${token}\` | \`${LIGHT[token]}\` | \`${DARK[token]}\` |`,
      );
  });

  it("shows a calculated price with the decimals that the chart gives it", () => {
    const example = /`([\d.]+)` shows as `([\d.]+)`/.exec(read("docs/datafeed.md"))!;
    const close = Number(example[1]);
    const [bar] = makeBars(1);
    const { precision } = inferPriceFormat([{ ...bar!, open: 1, high: 2, low: 1, close }]);
    expect(close.toFixed(precision)).toBe(example[2]);
  });

  it("has no broken links between its pages", () => {
    const anchorsOf = (path: string) =>
      [...readFileSync(path, "utf8").matchAll(/^#+ (.*)$/gm)].map(([, title]) =>
        title!
          .toLowerCase()
          .replaceAll(/[^\p{L}\p{N} _-]/gu, "")
          .replaceAll(" ", "-"),
      );
    const broken = pages.flatMap((page) =>
      [...read(page).matchAll(/\]\((?!https?:)([^)#]*)(?:#([^)]*))?\)|(?:src|srcset)="([^"]+)"/g)]
        .filter(([, target, anchor, image]) => {
          const file = resolve(root, dirname(page), image ?? (target || join(root, page)));
          return !existsSync(file) || (anchor && !anchorsOf(file).includes(anchor));
        })
        .map(([link]) => `${page} ${link}`),
    );
    expect(broken).toEqual([]);
  });
});
