# Contributing

You need pnpm, Google Chrome for the browser tests, and Node 22.22, 24.15, 26, or later.

```sh
pnpm install
pnpm dev
```

`pnpm dev` serves the pages in `examples` from the source in `src`, so a change shows at once. `pnpm site` does the same for the website in `site`, which is deployed to GitHub Pages from `main`.

## Checks

CI runs these for each pull request:

```sh
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
pnpm test:browser
```

- `pnpm test` runs the unit tests in `tests`.
- `pnpm test:browser` opens charts, the built package, the website, and all examples in your installed Chrome.
- `pnpm format` formats everything.

## Release

1. In a pull request, raise `version` in `package.json` and name the "Unreleased" section of `CHANGELOG.md` after it.
2. After the merge, when CI on `main` has passed, run `git fetch`, tag that commit with `git tag -a v0.2.0 -m "svechka 0.2.0" origin/main`, and run `git push origin v0.2.0`. `.github/workflows/publish.yml` builds the package and stages it on npm.
3. Check the files under **Staged Packages** on npmjs.com and approve the version. npm asks for your second factor. Before that, nobody can install it.

## Where things are

| Folder            | What it has                                                      |
| ----------------- | ---------------------------------------------------------------- |
| `src/chart`       | The `Chart` class, painting, and input from pointer and keyboard |
| `src/data`        | Bars, datafeeds, timeframes, and time zones                      |
| `src/view`        | Scales, axis labels, number formats, and the theme               |
| `src/paint`       | Shapes, markers, and plots                                       |
| `src/chart-types` | The chart types                                                  |
| `src/indicators`  | The indicators and their math                                    |
| `src/drawings`    | The drawing tools                                                |
| `src/state`       | Saved state and undo                                             |
| `src/layout`      | The grid of charts                                               |
| `src/ui`          | Toolbars, dialogs, the legend, and translations                  |

`src/react.tsx`, `src/vue.ts`, `src/svelte`, and `src/element.ts` are thin components over `Chart` and `Workspace`.

## Rules

- No runtime dependencies.
- No trading features and no requests for data. Svechka draws what the app gives it.
- Write indicators, drawing tools, and algorithms from scratch or from their published definition. Do not copy code from other charting libraries.
- A fix needs a test that fails without it. Test what a user would notice.
- `src/ui` uses only what `Chart` and `ChartLayout` offer in public.
- Every text of the interface is written as `t("...")` and has an entry in `src/ui/ru.ts`. A test checks that.
- When you change the public API, change `docs/api.md` too. `tests/docs.test.ts` compiles the TypeScript in the documentation and compares the reference with the exports.
- Add a line to `CHANGELOG.md` for changes that users notice.

## Add an indicator

1. Create a file in `src/indicators` with `defineIndicator`, like `src/indicators/sma.ts`.
2. Add it to the list in `src/indicators/builtin.ts`. The dialog shows them in this order.
3. Check its values in `tests/indicators.test.ts` against numbers from another source.
4. Translate its texts in `src/ui/ru.ts`.
5. Add a row to the table in `docs/indicators.md`.

A drawing tool goes the same way through `src/drawings`, and a chart type through `src/chart-types`.
