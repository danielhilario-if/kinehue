import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

/** Confirmação dentro da página, no lugar de window.confirm: alguns navegadores (e janelas embutidas)
 *  bloqueiam os diálogos do sistema e o confirm devolve "não" sem mostrar nada, o que fazia o Excluir
 *  parecer não funcionar. Devolve true se o usuário confirmar. */
export function confirmDialog(message: string, labels: { ok: string; cancel: string }, danger = true): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (v: boolean) => {
      root.unmount();
      host.remove();
      resolve(v);
    };
    root.render(<Confirm message={message} labels={labels} danger={danger} onDone={done} />);
  });
}

/** Aviso simples (só um botão). */
export function alertDialog(message: string, ok: string): Promise<boolean> {
  return confirmDialog(message, { ok, cancel: "" }, false);
}

function Confirm({ message, labels, danger, onDone }: {
  message: string; labels: { ok: string; cancel: string }; danger: boolean; onDone: (v: boolean) => void;
}) {
  const okBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okBtn.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onDone(false); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onDone]);
  return (
    <div className="modal-back confirm-back" onMouseDown={(e) => e.target === e.currentTarget && onDone(false)}>
      <div className="confirm-box" role="alertdialog" aria-modal="true" aria-describedby="confirm-msg">
        <p id="confirm-msg">{message}</p>
        <div className="row confirm-actions">
          {labels.cancel && <button className="ghost" onClick={() => onDone(false)}>{labels.cancel}</button>}
          <button ref={okBtn} className={danger ? "danger-solid" : "primary"} onClick={() => onDone(true)}>{labels.ok}</button>
        </div>
      </div>
    </div>
  );
}
