import { SiteFooter } from "@/components/site/footer";
import { SiteNav } from "@/components/site/site-nav";

/**
 * Customer web frame: content stays on the 1440 design grid (scaled below 1440), while the nav
 * and footer backgrounds run edge to edge on wider screens.
 */
export function WebPage({ children, footer = false }: { children: React.ReactNode; footer?: boolean }) {
  return (
    <div className="web-page">
      <div className="bleed-nav">
        <div className="web web-bar">
          <SiteNav />
        </div>
      </div>
      <div className="web">
        <main id="main">{children}</main>
      </div>
      {footer ? (
        <div className="bleed-foot">
          <div className="web web-bar">
            <SiteFooter />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
