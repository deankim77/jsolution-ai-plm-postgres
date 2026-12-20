"use client";

import {useEffect, useRef, useState} from "react";
import {Maximize2, Minimize2} from "lucide-react";
import "./gantt-fullscreen.css";

export function GanttFullscreen({title="간트 전체화면"}:{title?:string}) {
  const [active, setActive] = useState(false);
  const owner = useRef<HTMLElement | null>(null);

  function leave() {
    const root = owner.current;
    owner.current = null;
    if (root && document.fullscreenElement === root) {
      void document.exitFullscreen().catch(() => {});
    }
  }

  useEffect(() => {
    const sync = () => {
      if (owner.current && document.fullscreenElement !== owner.current) {
        owner.current = null;
        setActive(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        leave();
        setActive(false);
      }
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("keydown", escape);
      leave();
    };
  }, []);

  const label = active ? "전체화면 종료" : "전체화면";
  return <button type="button" className="wv2-gantt-fullscreen" aria-pressed={active}
    data-v2-tip={active ? "전체화면 종료 (Esc)" : title}
    onClick={event => {
      if (active) {
        leave();
        setActive(false);
        return;
      }
      // Keep the expanded workspace available when the browser denies fullscreen.
      setActive(true);
      const root = event.currentTarget.closest<HTMLElement>(".wv2");
      if (!root || !document.fullscreenEnabled || document.fullscreenElement) return;
      owner.current = root;
      void root.requestFullscreen().then(() => {
        if (owner.current !== root && document.fullscreenElement === root)
          void document.exitFullscreen().catch(() => {});
      }).catch(() => { owner.current = null; });
    }}>
    {active ? <Minimize2 size={18}/> : <Maximize2 size={18}/>} {label}
  </button>;
}
