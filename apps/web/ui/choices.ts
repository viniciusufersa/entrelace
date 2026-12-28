import { el, group } from "./dom.ts";
export type Option = { value: string; label: string; note?: string };
let serial = 0;
// Opções curtas ficam visíveis, com radios nativos por baixo: setas, foco e leitura vêm prontos.
export function choices(
  legend: string,
  options: readonly Option[],
  change: (value: string) => void,
  kind = "inline",
) {
  const name = `escolha-${serial++}`;
  const inputs = options.map(({ value }) => {
    const input = el("input");
    input.type = "radio";
    input.name = name;
    input.value = value;
    input.onchange = () => change(value);
    return input;
  });
  const root = group(
    "fieldset",
    `choices ${kind}`,
    el("legend", legend),
    group(
      "div",
      "",
      ...options.map(({ label, note }, i) => {
        const text = group("span", "", el("b", label));
        if (note) text.append(el("small", note));
        return group("label", "", inputs[i], text);
      }),
    ),
  );
  return {
    root,
    get value() {
      return inputs.find((x) => x.checked)?.value ?? "";
    },
    set value(next: string) {
      for (const x of inputs) x.checked = x.value === next;
    },
    set disabled(off: boolean) {
      root.disabled = off;
    },
  };
}
// Abas com uma parada de Tab e navegação por setas, Home e End.
export function tabs(list: HTMLElement, choose: (tab: HTMLElement) => void) {
  const items = [...list.querySelectorAll<HTMLButtonElement>("button")];
  list.setAttribute("role", "tablist");
  const select = (tab: HTMLElement) => {
    for (const x of items) {
      x.setAttribute("aria-selected", String(x === tab));
      x.tabIndex = x === tab ? 0 : -1;
    }
    choose(tab);
  };
  for (const [i, tab] of items.entries()) {
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.onclick = () => select(tab);
    tab.onkeydown = (event) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const next = items[(to + items.length) % items.length];
      if (next.disabled) return;
      next.focus();
      select(next);
    };
  }
  return select;
}
// Sequência com seleção direta, anterior, próxima e reprodução automática opcional.
export function sequence(
  names: readonly string[],
  show: (index: number) => void | Promise<void>,
  labels: { first?: string; again?: string } = {},
) {
  let current = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const make = (text: string, kind: string, click: () => void) => {
    const b = el("button", text, kind);
    b.type = "button";
    b.onclick = click;
    return b;
  };
  const marks = names.map((name, i) => make(name, "", () => go(i)));
  const back = make("Anterior", "outline", () => go(current - 1));
  const next = make("Próxima etapa", "primary", () => go(current + 1));
  const restart = make(labels.again ?? "Recomeçar", "outline", () => go(0));
  const play = make("Reproduzir", "quiet", () => (timer ? stop() : start()));
  const controls = group("div", "row controls", back, next, restart, play);
  const steps = group("ol", "stages", ...marks.map((b) => group("li", "", b)));
  steps.setAttribute("aria-label", "Etapas");
  function stop() {
    clearTimeout(timer);
    timer = undefined;
    play.textContent = "Reproduzir";
  }
  async function start() {
    play.textContent = "Pausar";
    if (current === names.length - 1) await move(0);
    const tick = () => {
      timer = setTimeout(async () => {
        await move(current + 1);
        if (current < names.length - 1) tick();
        else stop();
      }, 2200);
    };
    tick();
  }
  async function move(to: number) {
    if (to < 0 || to >= names.length) return;
    const held = controls.contains(document.activeElement);
    next.disabled = true;
    try {
      await show(to);
    } finally {
      next.disabled = false;
    }
    current = to;
    for (const [i, b] of marks.entries()) {
      b.parentElement?.classList.toggle("done", i < to);
      if (i === to) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    }
    back.hidden = restart.hidden = !to;
    next.hidden = to === names.length - 1;
    next.textContent = (to ? names[to + 1] : (labels.first ?? names[1])) ?? "";
    // O botão em uso pode ter sumido. O foco passa ao que sobrou, para quem usa teclado.
    if (held && document.activeElement !== play && !controls.contains(document.activeElement))
      (next.hidden ? restart : next).focus();
  }
  function go(to: number) {
    stop();
    return move(to);
  }
  return { steps, controls, go };
}
