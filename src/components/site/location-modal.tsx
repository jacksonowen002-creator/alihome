"use client";

import { useEffect, useRef, useState } from "react";
import { Ic } from "@/components/design/ic";
import { useStates } from "@/lib/live";
import { useActions, useStore } from "@/lib/store";

/** "Where do you need help?" (design frame 03), shown over the page on a blurred scrim. */
export function LocationModal({ onClose }: { onClose: () => void }) {
  const { state } = useStore();
  const { setLocation, toast } = useActions();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(state.location);
  const [area, setArea] = useState(state.area);
  const dialog = useRef<HTMLDivElement>(null);
  const states = useStates();
  const pickedState = states.find((s) => s.name === picked) ?? states.find((s) => s.live)!;
  const areas = pickedState.areas;
  const live = states.filter((s) => s.live).map((s) => s.name);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shown = states.filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <div
        className="fade-in"
        style={{ position: "fixed", inset: 0, background: "rgba(11,31,58,.55)", backdropFilter: "blur(4px)", zIndex: 40 }}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="loc-title"
        className="wcard fade-in"
        style={{ position: "fixed", left: "50%", top: 112, transform: "translateX(-50%)", width: 500, zIndex: 41, padding: 32, display: "flex", flexDirection: "column", gap: 18, boxShadow: "0 30px 80px rgba(11,31,58,.3)" }}
      >
        <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
          <div className="ibox" style={{ width: 52, height: 52, borderRadius: 16 }}>
            <Ic n="map" s={24} c="#00A896" />
          </div>
          <div style={{ flex: 1 }}>
            <h2 id="loc-title" className="h2" style={{ fontSize: 22 }}>
              Where do you need help?
            </h2>
            <p className="p" style={{ fontSize: 13, marginTop: 4 }}>
              Alihome is live in {live.join(", ")}. More states are coming soon. You can change this anytime.
            </p>
          </div>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            <Ic n="close" s={18} c="#0B1F3A" />
          </button>
        </div>
        <label className="sf">
          <Ic n="search" s={18} c="#6B7A90" />
          <span className="sr-only">Search state</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search state" />
        </label>
        <div className="list" role="radiogroup" aria-label="State">
          {shown.map((s) => {
            const sel = picked === s.name;
            return (
              <button
                key={s.name}
                type="button"
                role="radio"
                aria-checked={sel}
                className={`row${sel ? " sel" : ""}`}
                onClick={() => (s.live ? (setPicked(s.name), setArea((a) => (s.areas.includes(a) ? a : s.areas[0] ?? a))) : toast(`${s.name} is coming soon. We'll let you know.`))}
              >
                <div className="rp">
                  <Ic n="pin" s={18} c={s.live ? "#00A896" : "#98A4B5"} />
                </div>
                <div className="rt">
                  <b style={s.live ? undefined : { color: "#6B7A90" }}>{s.name}</b>
                  <span>{s.live ? "Live now" : "Coming soon"}</span>
                </div>
                <div className="radio">{sel ? <Ic n="check" s={14} c="#FFFFFF" w={2.2} /> : null}</div>
              </button>
            );
          })}
          {shown.length === 0 ? (
            <p className="small" style={{ padding: "8px 4px" }}>
              No state matches &ldquo;{query}&rdquo;.
            </p>
          ) : null}
        </div>
        <div>
          <span className="lbl">Your area in {pickedState.name}</span>
          <div className="chips">
            {areas.map((a) => (
              <button key={a} type="button" className={`fchip${a === area ? " t" : ""}`} aria-pressed={a === area} onClick={() => setArea(a)}>
                {a === area ? <Ic n="check" s={14} c="#00877A" w={2.2} /> : null}
                {a}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="btn p l pbtn"
          onClick={() => {
            setLocation(pickedState.name, areas.includes(area) ? area : areas[0]);
            toast(`Showing services in ${areas.includes(area) ? area : areas[0]}, ${pickedState.name}`);
            onClose();
          }}
        >
          Confirm
        </button>
      </div>
    </>
  );
}
