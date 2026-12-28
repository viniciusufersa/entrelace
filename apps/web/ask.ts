type Question = { title: string; text: string; action: string; danger?: boolean };
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
// Confirmação própria. Fechar com Escape equivale a cancelar.
export function ask({ title, text, action, danger = false }: Question) {
  const box = get<HTMLDialogElement>("ask");
  const yes = get<HTMLButtonElement>("askYes");
  get("askTitle").textContent = title;
  get("askText").textContent = text;
  yes.textContent = action;
  yes.classList.toggle("destroy", danger);
  box.returnValue = "";
  yes.onclick = () => box.close("yes");
  get("askNo").onclick = () => box.close();
  return new Promise<boolean>((resolve) => {
    box.addEventListener("close", () => resolve(box.returnValue === "yes"), { once: true });
    box.showModal();
    get(danger ? "askNo" : "askYes").focus();
  });
}
