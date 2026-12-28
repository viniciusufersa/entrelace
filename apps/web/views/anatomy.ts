// Faixa proporcional de segmentos. Cada um abre a própria explicação e, quando existem, os bytes.
import { tabs } from "../ui/choices.ts";
import { copier, el, group, number } from "../ui/dom.ts";
export type Segment = {
  name: string;
  bytes?: number;
  text: string;
  kind?: "teal" | "violet" | "plain" | "tint";
  data?: Uint8Array;
  // Campos legíveis são mostrados como texto.
  fields?: [string, string][];
};
const shown = 192;
function dump(data: Uint8Array) {
  const lines: string[] = [];
  for (let i = 0; i < Math.min(data.length, shown); i += 16)
    lines.push(
      `${i.toString(16).padStart(4, "0")}  ${Array.from(data.slice(i, i + 16), (x) => x.toString(16).padStart(2, "0")).join(" ")}`,
    );
  return lines.join("\n");
}
const whole = (data: Uint8Array) =>
  Array.from(data, (x) => x.toString(16).padStart(2, "0")).join("");
export function anatomy(title: string, segments: Segment[], note = "") {
  const total = segments.reduce((sum, x) => sum + (x.bytes ?? 0), 0);
  const strip = group("div", "strip");
  strip.setAttribute("aria-label", title);
  const detail = group("div", "segment");
  const buttons = segments.map(({ name, bytes, kind = "plain" }) => {
    const b = group("button", kind, el("span", name));
    if (bytes !== undefined) {
      b.append(el("small", `${number(bytes)} B`));
      // Partes minúsculas ganham largura mínima. O valor em bytes é sempre escrito.
      b.style.flexGrow = String(Math.max(bytes / total, 0.001));
    }
    return b;
  });
  strip.append(...buttons);
  const select = tabs(strip, (tab) => {
    const { name, bytes, text, data, fields } = segments[buttons.indexOf(tab as HTMLButtonElement)];
    detail.replaceChildren(el("h5", name), el("p", text));
    if (fields)
      detail.append(
        group("dl", "facts", ...fields.flatMap(([k, v]) => [el("dt", k), el("dd", v, "mono")])),
      );
    if (data?.length) {
      const rest = data.length - shown;
      detail.append(
        el("code", dump(data), "hex"),
        group(
          "div",
          "row",
          el(
            "small",
            rest > 0
              ? `Primeiros ${shown} de ${number(data.length)} bytes`
              : `${number(data.length)} bytes`,
          ),
          copier(() => whole(data), "Copiar bytes"),
        ),
      );
    } else if (bytes !== undefined && total)
      detail.append(el("small", `${number((bytes / total) * 100, 1)} % de ${number(total)} B`));
  });
  select(buttons[0]);
  const root = group("section", "anatomy", el("h4", title), strip, detail);
  root.setAttribute("aria-label", title);
  if (note) root.append(el("small", note));
  return root;
}
