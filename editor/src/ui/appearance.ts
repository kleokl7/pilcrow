import type { Appearance } from "../bridge";
import { h } from "./dom";

export function appearancePanel(settings: Appearance, change: () => void, close: () => void) {
  function group<K extends keyof Appearance>(name: string, key: K, choices: [string, Appearance[K]][]) {
    const row = h("div", { class: "pc-segments", role: "group", "aria-label": name });
    for (const [label, value] of choices) {
      const button = h("button", { type: "button", "aria-pressed": String(value === settings[key]) }, label);
      button.addEventListener("click", () => {
        settings[key] = value;
        for (const child of row.children) child.setAttribute("aria-pressed", String(child === button));
        change();
      });
      row.append(button);
    }
    return h("div", {}, h("h3", {}, name), row);
  }
  const done = h("button", { type: "button", class: "pc-btn primary" }, "Done");
  done.addEventListener("click", close);
  return h("div", { class: "pc-appearance" },
    h("h2", {}, "Appearance"),
    group("Theme", "theme", [["System", "system"], ["Light", "light"], ["Dark", "dark"]]),
    group("Note typeface", "serif", [["Sans", false], ["Serif", true]]),
    group("Text size", "textSize", [["15", 15], ["17", 17], ["19", 19], ["21", 21]]),
    h("p", { class: "pc-preview" }, "The lake was still at sunrise."), done);
}
