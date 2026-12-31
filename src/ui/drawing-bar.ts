import { drawingRegistry, type DrawingManager } from "../drawings/manager";
import type { DrawingDefinition } from "../drawings/types";
import type { ChartLayout } from "../layout/layout";
import type { MagnetMode } from "../types";
import { button, el, setDisabled, setIcon, setLabel, setPressed } from "./dom";
import { ICONS } from "./icons";
import type { Translate } from "./messages";
import { attachMenu } from "./panel";

/** The drawing tools. They work in whichever chart is clicked next. */
export const createDrawingBar = (layout: ChartLayout, t: Translate) => {
  const setModes = (modes: Partial<Pick<DrawingManager, "magnet" | "keepTool">>) => {
    for (const { drawings } of layout.charts) Object.assign(drawings, modes);
    refresh();
  };
  const pickTool = (type: string | null) => {
    for (const { drawings } of layout.charts) drawings.setTool(type);
    refresh();
  };

  const pointer = button({
    label: t("Pointer"),
    icon: ICONS.pointer,
    click: () => pickTool(null),
  });
  const toolButton = ({ type, name, icon }: DrawingDefinition) =>
    button({
      label: t(name),
      icon,
      click: () => pickTool(layout.active.drawings.tool === type ? null : type),
    });
  const toolbox = el("div", { class: "svechka-tools" });
  let tools = new Map<DrawingDefinition, HTMLElement>();

  const magnetNames = (): Record<MagnetMode, string> => ({
    off: t("Off"),
    weak: t("Weak"),
    strong: t("Strong"),
  });
  const magnetButton = button({ label: t("Magnet"), icon: ICONS.magnet });
  attachMenu(magnetButton, () => [
    {
      kind: "choices",
      heading: t("Snap to bar prices"),
      items: (["off", "weak", "strong"] as const).map((mode) => ({
        label: magnetNames()[mode],
        checked: layout.active.drawings.magnet === mode,
        run: () => setModes({ magnet: mode }),
      })),
    },
  ]);
  const keepButton = button({
    label: t("Keep drawing"),
    icon: ICONS.keep,
    click: () => setModes({ keepTool: !layout.active.drawings.keepTool }),
  });
  const lock = button({
    label: t("Lock all drawings"),
    icon: ICONS.unlock,
    click: () => {
      const { drawings } = layout.active;
      drawings.updateAll({ locked: !drawings.list.every((drawing) => drawing.locked) });
    },
  });
  const hide = button({
    label: t("Hide all drawings"),
    icon: ICONS.eye,
    click: () => {
      const { drawings } = layout.active;
      const hidden = !drawings.list.some((drawing) => drawing.hidden);
      if (hidden) drawings.select(null);
      drawings.updateAll({ hidden });
    },
  });
  const remove = button({
    label: t("Delete all drawings"),
    icon: ICONS.trash,
    click: () => layout.active.drawings.removeAll(),
  });

  const separator = () => el("span", { class: "svechka-separator" });
  const element = el(
    "div",
    { class: "svechka-drawing-bar", role: "group", "aria-label": t("Drawing tools") },
    pointer,
    toolbox,
    separator(),
    magnetButton,
    keepButton,
    separator(),
    lock,
    hide,
    remove,
  );

  const refresh = () => {
    const definitions = drawingRegistry.list();
    // Plugins may arrive after the bar was made.
    if (definitions.some((definition) => !tools.has(definition))) {
      tools = new Map(definitions.map((definition) => [definition, toolButton(definition)]));
      toolbox.replaceChildren(...tools.values());
    }
    const { list, tool, magnet, keepTool } = layout.active.drawings;
    setPressed(pointer, tool === null);
    for (const [{ type }, item] of tools) setPressed(item, type === tool);
    magnetButton.toggleAttribute("data-on", magnet !== "off");
    setLabel(magnetButton, t("Magnet: {mode}", { mode: magnetNames()[magnet] }));
    setPressed(keepButton, keepTool);
    const locked = list.length > 0 && list.every((drawing) => drawing.locked);
    const hidden = list.some((drawing) => drawing.hidden);
    setPressed(lock, locked);
    setLabel(lock, locked ? t("Unlock all drawings") : t("Lock all drawings"));
    setIcon(lock, locked ? ICONS.lock : ICONS.unlock);
    setPressed(hide, hidden);
    setLabel(hide, hidden ? t("Show all drawings") : t("Hide all drawings"));
    setIcon(hide, hidden ? ICONS.eyeOff : ICONS.eye);
    for (const item of [lock, hide, remove]) setDisabled(item, !list.length, layout.active);
  };
  layout.on("chartsChange", ([first]) => {
    // The first chart was there before the grid changed. The active one may be new.
    const { magnet, keepTool } = first!.drawings;
    setModes({ magnet, keepTool });
    pickTool(layout.active.drawings.tool);
  });
  // Registering a tool tells nobody.
  element.addEventListener("pointerenter", refresh);
  return { element, refresh };
};
