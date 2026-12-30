/** Insides of 24×24 stroke icons. Tools and chart types bring their own. */
export const ICONS = {
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  chevron: '<path d="m8 10 4 4 4-4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  indicators: '<path d="M3 15c3 0 3-8 6-8s3 10 6 10 3-6 6-6"/><path d="M3 20.5h18"/>',
  scale: '<path d="M7 4v16M4 7l3-3 3 3M4 17l3 3 3-3M14 6h6M14 12h4M14 18h6"/>',
  undo: '<path d="M8 5 4 9l4 4"/><path d="M4 9h10a5.5 5.5 0 0 1 0 11h-4"/>',
  redo: '<path d="m16 5 4 4-4 4"/><path d="M20 9H10a5.5 5.5 0 0 0 0 11h4"/>',
  file: '<path d="M6 3.5h8l4.5 4.5v12.5H6z"/><path d="M14 3.5V8h4.5M9 13h6M9 16.5h6"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 19.5h15"/>',
  camera:
    '<path d="M4 7.5h3.5L9 5h6l1.5 2.5H20a.5.5 0 0 1 .5.5v10.5H3.5V8a.5.5 0 0 1 .5-.5z"/><circle cx="12" cy="13" r="3.5"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  pointer: '<path d="m6 4 12 8.5-5.5 1L9.5 19z"/>',
  magnet: '<path d="M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4zM5 8h4M15 8h4"/>',
  keep: '<path d="m5 19 1-4L16 5l3 3L9 18z"/><path d="M14 20h1.5M18 20h1.5M14 7l3 3"/>',
  width:
    '<path stroke-width="1" d="M4 6h16"/><path stroke-width="2.5" d="M4 11h16"/><path stroke-width="4" d="M4 17.5h16"/>',
  lock: '<path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  unlock: '<path d="M6 11h12v9H6zM8.5 11V7a3.5 3.5 0 0 1 6.8-1.2"/>',
  eye: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/>',
  eyeOff:
    '<path d="M9.5 6.3A9 9 0 0 1 12 6c5.5 0 9 6 9 6a16 16 0 0 1-2.5 3.1M6.2 8A16 16 0 0 0 3 12s3.5 6 9 6a9 9 0 0 0 4-.9M4.5 4.5l15 15"/>',
  trash: '<path d="M4.5 6.5h15M9 6.5V4h6v2.5M6.5 6.5l1 13.5h9l1-13.5M10 10.5v5.5M14 10.5v5.5"/>',
  settings:
    '<path d="M4 7h8M16 7h4M4 17h4M12 17h8"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  duplicate: '<path d="M9 9h11v11H9z"/><path d="M15 9V4H4v11h5"/>',
  toFront: '<path fill="currentColor" d="M4 4h10v10H4z"/><path d="M17 10h3v10H10v-3"/>',
  toBack: '<path d="M14 9V4H4v10h5"/><path d="M10 10h10v10H10z"/><path d="m13 17 4-4M13 13v4h4"/>',
  retry: '<path d="M19 8a8 8 0 1 0 1 6"/><path d="M20 3.5V8.5h-5"/>',
} as const;
