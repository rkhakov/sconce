import { color, defineDrawing } from "./define";

export const text = defineDrawing({
  type: "text",
  name: "Text",
  icon: '<path d="M5 8V5h14v3M12 5v14M9 19h6"/>',
  points: 1,
  style: {
    text: { kind: "text", label: "Text", default: "" },
    color: { ...color, default: "text" },
    size: { kind: "number", label: "Size", default: 14, min: 8, max: 72, step: 1 },
    bold: { kind: "boolean", label: "Bold", default: false },
    box: { kind: "boolean", label: "Background", default: false },
    boxColor: { kind: "color", label: "Background color", default: "border" },
  },
  shapes: ({ points, style }) => {
    const empty = style.text.trim() === "";
    return [
      {
        kind: "text",
        text: empty ? "Text" : style.text,
        at: points[0]!,
        color: empty ? "muted" : style.color,
        size: style.size,
        bold: style.bold,
        background: style.box ? style.boxColor : undefined,
        // The same with and without a box, so switching it does not move the text.
        padding: 6,
      },
    ];
  },
});
