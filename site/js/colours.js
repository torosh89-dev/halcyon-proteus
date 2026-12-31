// Every colour a device can come in. Switch them on and off in settings.js, not here.
// chip: the round button. b: casing. a: START, crest, knobs and straps. k: LAP and TALK. s: rubber skin and clamp.
// Cream is the CAD's own colours, so it changes nothing. tools/site-renders.py reads this list too, so keep it as plain JSON.
export const COLOURS = [
  { "id": "cream", "name": "Cream", "chip": "#ebe1d6" },
  { "id": "charcoal", "name": "Charcoal", "chip": "#3a3c3f", "b": "#3a3c3f", "a": "#8a2414", "k": "#5e6166", "s": "#1b1c1e" },
  { "id": "cedar", "name": "Cedar", "chip": "#8f2d12", "b": "#8f2d12", "a": "#241a17", "k": "#241a17", "s": "#1f1613" },
  { "id": "marigold", "name": "Marigold", "chip": "#dc9a22", "b": "#dc9a22", "a": "#96300f", "k": "#33241d", "s": "#2a1e18" },
  { "id": "green", "name": "Racing green", "chip": "#1f4c39", "b": "#1f4c39", "a": "#a83a14", "k": "#4d6a5c", "s": "#141d19" },
  { "id": "kingfisher", "name": "Kingfisher", "chip": "#14748e", "b": "#14748e", "a": "#b0400f", "k": "#0f2f3d", "s": "#132229" },
  { "id": "navy", "name": "Navy", "chip": "#1f2f57", "b": "#1f2f57", "a": "#a83a14", "k": "#56648a", "s": "#141826" },
  { "id": "mist", "name": "Mist", "chip": "#a9bccb", "b": "#a9bccb", "a": "#96300f", "k": "#2b333b", "s": "#232a30" }
];
