"use client";

import { Photo } from "@/components/design/photo";
import { getListing, getProvider } from "@/lib/catalog";
import { useStore } from "@/lib/store";

/**
 * Before and after photos of jobs the provider has finished, on the service page. Client side, so photos added
 * after the page was built show up once the live catalog loads. Nothing is drawn for a service without any.
 */
export function PreviousWork({ slug, mobile = false }: { slug: string; mobile?: boolean }) {
  useStore();
  const l = getListing(slug);
  const work = l?.work ?? [];
  if (!l || !work.length) return null;
  const first = getProvider(l.providerId).name.split(" ")[0];
  return (
    <section className={mobile ? undefined : "wcard shadow"} style={mobile ? undefined : { padding: "20px 24px" }} aria-labelledby="work-h">
      <h2 id="work-h" style={mobile ? { font: "700 16px/22px Plus Jakarta Sans" } : { font: "600 18px/24px Plus Jakarta Sans", letterSpacing: "-.005em" }}>
        Previous work
      </h2>
      <p className="small" style={{ marginTop: 2, marginBottom: 12 }}>Before and after photos from jobs {first} has finished.</p>
      <ul className="work-grid">
        {work.map((w, i) => (
          <li key={w.before + w.after + i}>
            <figure>
              <div className="work-pair">
                <Photo src={w.before} alt={`Before${w.caption ? `: ${w.caption}` : `, job ${i + 1}`}`} className="ph" sizes="(max-width: 900px) 50vw, 240px">
                  <span className="work-tag">Before</span>
                </Photo>
                <Photo src={w.after} alt={`After${w.caption ? `: ${w.caption}` : `, job ${i + 1}`}`} className="ph" sizes="(max-width: 900px) 50vw, 240px">
                  <span className="work-tag a">After</span>
                </Photo>
              </div>
              {w.caption ? <figcaption className="small" style={{ marginTop: 6, color: "#3B4A60", overflowWrap: "anywhere" }}>{w.caption}</figcaption> : null}
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
