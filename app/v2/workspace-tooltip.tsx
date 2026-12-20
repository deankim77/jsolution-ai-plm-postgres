"use client";

import {useEffect, useLayoutEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import "./workspace-tooltip.css";

type Hint = {anchor: Element; text: string};
const targetOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest("[data-v2-tip]") : null;

function Bubble({anchor, text}: Hint) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, place] = useState<{left:number;top:number;arrow:number;below:boolean}>();
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const rect = anchor.getBoundingClientRect();
    const center = (rect.left + rect.right) / 2;
    const left = Math.max(8, Math.min(center - box.width / 2, document.documentElement.clientWidth - box.width - 8));
    const below = rect.top < box.height + 16;
    const top = below ? rect.bottom + 8 : rect.top - box.height - 8;
    place({left, top, below, arrow: Math.max(8, Math.min(center - left, box.width - 8))});
  }, [anchor, text]);
  return createPortal(
    <div ref={ref} role="tooltip" className="workspace-hint" data-below={position?.below}
      style={{visibility:position?"visible":"hidden",left:position?.left,top:position?.top}}>
      {text}<span style={{left:position?.arrow}}/>
    </div>, document.fullscreenElement ?? document.body);
}

export function WorkspaceTooltip() {
  const [hint, show] = useState<Hint | null>(null);
  useEffect(() => {
    let current: Element | null = null;
    let timer: number | undefined;
    let frame: number | undefined;
    function close() {
      if (!current) return;
      current = null;
      window.clearTimeout(timer);
      if (frame !== undefined) cancelAnimationFrame(frame);
      show(null);
    }
    function open(anchor: Element | null) {
      if (anchor === current) return;
      close();
      if (!anchor) return;
      current = anchor;
      timer = window.setTimeout(() => {
        const text = anchor.getAttribute("data-v2-tip");
        if (!text || !anchor.isConnected) return close();
        show({anchor, text});
        function check() {
          if (!anchor?.isConnected || anchor.getAttribute("data-v2-tip") !== text) return close();
          frame = requestAnimationFrame(check);
        }
        check();
      }, 300);
    }
    const hover = (e: PointerEvent) => {
      if (e.pointerType !== "touch" && !e.buttons) open(targetOf(e.target));
    };
    const leave = (e: PointerEvent) => {
      if (current && targetOf(e.relatedTarget) !== current) close();
    };
    const focus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(":focus-visible")) open(targetOf(e.target));
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const controller = new AbortController();
    const options = {capture:true, signal:controller.signal};
    document.addEventListener("pointerover", hover, options);
    document.addEventListener("pointerout", leave, options);
    document.addEventListener("focusin", focus, options);
    document.addEventListener("keydown", key, options);
    for (const event of ["pointerdown","pointercancel","dragstart","focusout","fullscreenchange","scroll"])
      document.addEventListener(event, close, options);
    window.addEventListener("resize", close, options);
    window.addEventListener("blur", close, options);
    return () => {controller.abort(); close();};
  }, []);
  return hint ? <Bubble {...hint}/> : null;
}
