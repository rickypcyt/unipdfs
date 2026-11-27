"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

interface ModalState {
  title: string;
  message?: string;
  body?: ReactNode;
  input?: boolean;
  value?: string;
  okText: string;
  cancelText: string;
  cancel: boolean;
  danger: boolean;
  wide?: boolean;
  resolve: (v: unknown) => void;
}

interface Toast {
  id: number;
  text: string;
}

interface DialogApi {
  alert: (message: string, title?: string) => Promise<void>;
  confirm: (message: string, opts?: { title?: string; okText?: string; danger?: boolean }) => Promise<boolean>;
  prompt: (title: string, value?: string, message?: string) => Promise<string | null>;
  show: (title: string, body: ReactNode, okText?: string) => Promise<void>;
  toast: (text: string) => void;
}

const Ctx = createContext<DialogApi | null>(null);

export function useDialogs(): DialogApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDialogs fuera de DialogProvider");
  return ctx;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ModalState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const open = useCallback(
    (partial: Partial<ModalState> & { title: string }) =>
      new Promise<unknown>((resolve) => {
        setModal({
          okText: "Aceptar",
          cancelText: "Cancelar",
          cancel: true,
          danger: false,
          ...partial,
          resolve,
        });
      }),
    [],
  );

  const api = useMemo<DialogApi>(
    () => ({
      alert: async (message, title = "Aviso") => {
        await open({ title, message, cancel: false });
      },
      confirm: async (message, opts = {}) =>
        (await open({
          title: opts.title ?? "Confirmar",
          message,
          okText: opts.okText ?? "Aceptar",
          danger: opts.danger,
        })) === true,
      prompt: async (title, value = "", message = "") =>
        (await open({ title, message, input: true, value, okText: "Guardar" })) as string | null,
      show: async (title, body, okText = "Cerrar") => {
        await open({ title, body, okText, cancel: false, wide: true });
      },
      toast: (text) => {
        const id = ++seq.current;
        setToasts((t) => [...t, { id, text }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
      },
    }),
    [open],
  );

  const close = (result: unknown) => {
    modal?.resolve(result);
    setModal(null);
  };

  return (
    <Ctx.Provider value={api}>
      {children}
      {modal && <ModalView key={modal.title + modal.message} modal={modal} onClose={close} />}
      <div className="pointer-events-none fixed right-5 bottom-5 z-[1100] flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="max-w-sm animate-[rise_.25s_var(--ease-out)] rounded-xl bg-slate-900 px-4 py-3 text-sm leading-snug text-white shadow-[var(--shadow-lift)] dark:bg-slate-100 dark:text-slate-900"
          >
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

function ModalView({ modal, onClose }: { modal: ModalState; onClose: (r: unknown) => void }) {
  const [value, setValue] = useState(modal.value ?? "");
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelResult = modal.input ? null : false;
  const okResult = () => (modal.input ? value : true);

  useEffect(() => {
    if (modal.input) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else {
      okRef.current?.focus();
    }
  }, [modal.input]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (modal.cancel || modal.wide)) {
        e.stopPropagation();
        onClose(modal.wide ? undefined : cancelResult);
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  });

  return (
    <div
      className="fixed inset-0 z-[1000] grid animate-[fade-in_.15s_ease-out] place-items-center bg-slate-950/50 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && (modal.cancel || modal.wide)) onClose(modal.wide ? undefined : cancelResult);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`animate-[rise_.2s_var(--ease-out)] rounded-2xl border border-line bg-panel p-6 shadow-[var(--shadow-lift)] ${
          modal.wide ? "w-[min(720px,94vw)]" : "w-[min(440px,92vw)]"
        }`}
      >
        <h3 className="mb-2 text-lg font-bold tracking-tight">{modal.title}</h3>
        {modal.message && <p className="mb-4 text-sm leading-relaxed whitespace-pre-wrap text-muted">{modal.message}</p>}
        {modal.body && <div className="mb-4 max-h-[60vh] overflow-auto">{modal.body}</div>}
        {modal.input && (
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onClose(okResult());
              }
            }}
            className="mb-4 w-full rounded-lg border border-line bg-surface2 px-3 py-2.5 text-sm transition focus:border-accent focus:bg-panel focus:ring-4 focus:ring-accent/20 focus:outline-none"
          />
        )}
        <div className="flex justify-end gap-2">
          {modal.cancel && (
            <button
              type="button"
              onClick={() => onClose(cancelResult)}
              className="rounded-lg border border-line bg-panel px-4 py-2 text-sm font-semibold transition hover:bg-surface2"
            >
              {modal.cancelText}
            </button>
          )}
          <button
            ref={okRef}
            type="button"
            onClick={() => onClose(modal.wide ? undefined : okResult())}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition ${
              modal.danger ? "bg-rose-600 hover:bg-rose-700" : "bg-accent hover:bg-accent-hover dark:text-slate-900"
            }`}
          >
            {modal.okText}
          </button>
        </div>
      </div>
    </div>
  );
}
