import { checkFamily, normalizeName, spouseWarning } from "./checks.ts";
import type { Person } from "./model.ts";
import type { Family } from "./ui.ts";

export function nameField(input: HTMLInputElement) {
  const read = () => (input.value = normalizeName(input.value));
  input.addEventListener("blur", read);
  return read;
}

export function showSpouseGap(input: HTMLInputElement, partners: Person[]) {
  if (!partners.length) return;
  const note = document.createElement("small");
  note.setAttribute("role", "alert");
  note.className = "age-warning";
  input.after(note);
  function refresh() {
    note.textContent = /^[1-9][0-9]{3}$/.test(input.value)
      ? partners
          .map((p) => spouseWarning(Number(input.value), p))
          .filter(Boolean)
          .join(" ")
      : "";
    note.hidden = !note.textContent;
  }
  input.addEventListener("input", refresh);
  refresh();
}

export function ageGuard(
  form: HTMLFormElement,
  message: HTMLElement,
  f: Family,
  open: (p: Person) => void,
) {
  let confirmed = "";
  form.addEventListener("input", () => {
    confirmed = "";
    message.replaceChildren();
    message.classList.remove("age-warning");
  });
  return (p: Person, parents = f.parents) => {
    const { blocks, warnings } = checkFamily(p, { parents, people: f.people });
    message.replaceChildren();
    message.classList.remove("age-warning");
    if (blocks.length) {
      const targets = new Set<string>();
      for (const { message: reason, parent } of blocks) {
        message.append(reason + " ");
        for (const r of f.parents) if (r.child_id === parent.id) targets.add(r.parent_id);
      }
      for (const id of targets) {
        const relative = f.people.get(id);
        if (!relative) continue;
        const back = document.createElement("button");
        back.type = "button";
        back.textContent = "Về phiếu " + relative.ho_ten;
        back.onclick = () => open(relative);
        message.append(back);
      }
      return false;
    }
    const warning = warnings.join(" ");
    if (warning && warning !== confirmed) {
      confirmed = warning;
      message.classList.add("age-warning");
      message.textContent = warning + " Nếu đúng, bấm lưu lần nữa để xác nhận.";
      return false;
    }
    return true;
  };
}
