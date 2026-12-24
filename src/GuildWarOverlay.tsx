import {createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from "react";
import "./GuildWarOverlay.css";

type NoticeKind = "success" | "error" | "info";
type ConfirmOptions = {title:string; message:string; confirmLabel:string; cancelLabel:string; danger?:boolean};
type ToastKind = NoticeKind | "warning";
type Toast = { id: number; message: string; kind: ToastKind };
type Overlay = {toast:(message:string, kind?:ToastKind)=>void; notify:(message:string, kind?:NoticeKind)=>void; confirm:(options:ConfirmOptions)=>Promise<boolean>};
const OverlayContext = createContext<Overlay|null>(null);

function OrganizerToast({ item, dismiss }: { item: Toast; dismiss: (id: number) => void }) {
  const remaining = useRef(3000);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useLayoutEffect(() => {
    if (hovered || focused) return;
    const start = performance.now();
    const timer = window.setTimeout(() => dismiss(item.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current -= performance.now() - start;
    };
  }, [hovered, focused, item.id, dismiss]);

  return (
    <section className={`gw-notice gw-notice-${item.kind}`}
      role={item.kind === "error" ? "alert" : "status"}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      <span aria-hidden="true">{item.kind === "success" ? "✓" : item.kind === "info" ? "i" : "!"}</span>
      <p>{item.message}</p>
      <button type="button" aria-label="Close" onClick={() => dismiss(item.id)}>×</button>
    </section>
  );
}

export function GuildWarOverlayProvider({children}:{children:ReactNode}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const sequence = useRef(0);
  const toast = useCallback((message: string, kind: ToastKind = "info") => {
    if (!message) return;
    const item = { id: ++sequence.current, message, kind };
    setToasts(items => [item, ...items]);
  }, []);
  const dismiss = useCallback((id: number) => {
    setToasts(items => items.filter(item => item.id !== id));
  }, []);

  // Keep member registration notices separate from organizer feedback.
  const [notice,setNotice] = useState<{message:string;kind:NoticeKind}|null>(null);
  const [confirmation,setConfirmation] = useState<ConfirmOptions|null>(null);
  const resolver = useRef<((accepted:boolean)=>void)|null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), notice.kind === "error" ? 6000 : 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const notify = useCallback((message:string, kind:NoticeKind="info") => {if (message) setNotice({message,kind});}, []);
  const confirm = useCallback((options:ConfirmOptions) => new Promise<boolean>((resolve) => {resolver.current=resolve;setConfirmation(options);}), []);
  const value:Overlay = useMemo(() => ({toast,notify,confirm}), [toast,notify,confirm]);
  function finish(accepted:boolean) {resolver.current?.(accepted);resolver.current=null;setConfirmation(null);}
  return <OverlayContext.Provider value={value}>{children}
    <div className="gw-toast-stack">
      {toasts.map(item => <OrganizerToast key={item.id} item={item} dismiss={dismiss} />)}
    </div>
    {notice&&<div className="gw-notice-backdrop" role="presentation"><section className={'gw-notice gw-notice-'+notice.kind} role={notice.kind==='error'?'alert':'status'} aria-live="polite"><span>{notice.kind==='success'?'✓':notice.kind==='error'?'!':'i'}</span><p>{notice.message}</p><button type="button" aria-label="Close" onClick={() => setNotice(null)}>×</button></section></div>}{confirmation&&<div className="gw-confirm-backdrop" role="presentation"><section className={'gw-confirm '+(confirmation.danger?'is-danger':'')} role="dialog" aria-modal="true" aria-labelledby="gw-confirm-title"><h2 id="gw-confirm-title">{confirmation.title}</h2><p>{confirmation.message}</p><footer><button type="button" onClick={() => finish(false)}>{confirmation.cancelLabel}</button><button type="button" className="gw-confirm-accept" onClick={() => finish(true)}>{confirmation.confirmLabel}</button></footer></section></div>}</OverlayContext.Provider>;
}

export function useGuildWarOverlay() {
  const overlay = useContext(OverlayContext);
  if (!overlay) throw new Error("Guild War overlay is unavailable");
  return overlay;
}
