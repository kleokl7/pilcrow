import type { Appearance } from "../bridge";
import { h } from "./dom";

export function appearancePanel(settings: Appearance, change: () => void, close: () => void) {
  function group<K extends keyof Appearance>(name: string, key: K, choices: [string, Appearance[K], face?: HTMLElement][]) {
    const row = h("div", { class: "pc-segments", role: "group", "aria-label": name });
    for (const [label, value, face] of choices) {
      const button = h("button", { type: "button", "aria-label": label, "aria-pressed": String(value === settings[key]) }, face ?? label);
      button.addEventListener("click", () => {
        settings[key] = value;
        for (const child of row.children) child.setAttribute("aria-pressed", String(child === button));
        change();
      });
      row.append(button);
    }
    return h("div", {}, h("h3", {}, name), row);
  }
  /** The choice drawn as what it does: "Serif" in the serif, and an A in each size. */
  const face = (text: string, style: string) => h("span", { style }, text);
  const size = (label: string, px: number): [string, number, HTMLElement] => [label, px, face("A", `font-size:${px}px`)];
  const done = h("button", { type: "button", class: "pc-btn primary" }, "Done");
  done.addEventListener("click", close);
  return h("div", { class: "pc-appearance" },
    h("h2", {}, "Appearance"),
    group("Theme", "theme", [["System", "system"], ["Light", "light"], ["Dark", "dark"]]),
    group("Note typeface", "serif", [["Sans", false], ["Serif", true, face("Serif", "font-family:var(--serif)")]]),
    group("Text size", "textSize", [size("Small", 15), size("Medium", 17), size("Large", 19), size("Largest", 21)]),
    h("p", { class: "pc-preview" }, "The lake was still at sunrise."), done);
}
