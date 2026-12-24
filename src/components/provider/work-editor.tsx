"use client";

import { useRef } from "react";
import { Ic } from "@/components/design/ic";
import type { Work } from "@/lib/data/types";
import { readImages } from "@/lib/files";

export const MAX_WORK = 6;

/** A job with only one of its two photos can't be shown. */
export const workError = (work: Work[]) => (work.some((w) => !w.before || !w.after) ? "Add both photos to each job, or remove the job." : "");

function Slot({ label, job, src, onPick }: { label: "Before" | "After"; job: number; src: string; onPick: (src: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="work-slot">
      <input
        ref={file}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void readImages(e.target.files, 1).then(([u]) => u && onPick(u));
          e.target.value = "";
        }}
      />
      {src ? (
        <div className="thumb" style={{ backgroundImage: `url(${src})` }}>
          <button type="button" className="x2" aria-label={`Remove the ${label.toLowerCase()} photo of job ${job}`} onClick={() => onPick("")}>
            <Ic n="close" s={12} c="#FFFFFF" w={2.4} />
          </button>
        </div>
      ) : (
        <button type="button" className="upl" aria-label={`Add the ${label.toLowerCase()} photo of job ${job}`} onClick={() => file.current?.click()}>
          <Ic n="camera" s={20} c="#00A896" />
          Add photo
        </button>
      )}
      <span className="small" aria-hidden="true">{label}</span>
    </div>
  );
}

/** Finished jobs on a service: the place before and after, with a line about each. Used on both provider layouts. */
export function WorkEditor({ work, onChange, error, labelClass = "lbl" }: { work: Work[]; onChange: (w: Work[]) => void; error?: string; labelClass?: string }) {
  const set = (i: number, patch: Partial<Work>) => onChange(work.map((w, j) => (j === i ? { ...w, ...patch } : w)));
  return (
    <div>
      <span className={labelClass} id="work-h">
        Before and after <span style={{ color: "#98A4B5", fontWeight: 400 }}>(optional, up to {MAX_WORK} jobs)</span>
      </span>
      <p className="small" style={{ marginBottom: 10 }}>Show jobs you finished: the place before you started and after you were done. Use your own photos, with no faces, addresses or phone numbers in them.</p>
      {work.length ? (
        <ul aria-labelledby="work-h" style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 12, marginBottom: 12 }}>
          {work.map((w, i) => (
            <li key={i} className="work-row">
              <Slot label="Before" job={i + 1} src={w.before} onPick={(before) => set(i, { before })} />
              <Slot label="After" job={i + 1} src={w.after} onPick={(after) => set(i, { after })} />
              <div style={{ flex: 1, minWidth: 180, display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
                <label className="sr-only" htmlFor={`work-cap-${i}`}>What was job {i + 1}?</label>
                <div className="inp" style={{ width: "100%" }}>
                  <input id={`work-cap-${i}`} value={w.caption} onChange={(e) => set(i, { caption: e.target.value })} placeholder="Kitchen after a move-out clean" maxLength={80} />
                </div>
                <button type="button" className="btn g" style={{ height: 44, padding: "0 4px", color: "#D13438" }} onClick={() => onChange(work.filter((_, j) => j !== i))}>
                  Remove this job
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="err-text" role="alert" style={{ marginBottom: 10 }}>{error}</p> : null}
      {work.length < MAX_WORK ? (
        <button type="button" className="btn o" style={{ height: 40 }} onClick={() => onChange([...work, { before: "", after: "", caption: "" }])}>
          <Ic n="plus" s={16} c="#0B1F3A" />
          Add a finished job
        </button>
      ) : (
        <p className="small">You can show up to {MAX_WORK} jobs. Remove one to add another.</p>
      )}
    </div>
  );
}
