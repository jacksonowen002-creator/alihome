import { Verified } from "@/components/design/glyphs";
import { Ic } from "@/components/design/ic";
import { Photo } from "@/components/design/photo";
import { COMPANY } from "@/lib/company";

/** CAC registration strip under the home banner (web and mobile). Details come from lib/company.ts. */
export function RegisteredBusiness() {
  const { name, rc, certificate, cacLogo } = COMPANY;
  return (
    <section className="cac" aria-labelledby="cac-h">
      <div className="cac-a">
        <Verified s={40} />
        <div>
          <h2 id="cac-h">A registered and trusted business</h2>
          <p>Alihome is run by {name}, a company registered in Nigeria with the Corporate Affairs Commission (CAC).</p>
        </div>
      </div>
      <div className="cac-b">
        {cacLogo ? <Photo src={cacLogo} alt="Corporate Affairs Commission" style={{ width: 52, height: 52, flex: "none" }} sizes="52px" /> : <span className="ibox" style={{ width: 52, height: 52, borderRadius: "50%", background: "#fff" }}><Ic n="building" s={24} c="#00877A" /></span>}
        <div>
          <b>Corporate Affairs Commission (CAC)</b>
          <p>Registration No: <strong>{rc || "Coming soon"}</strong></p>
        </div>
      </div>
      {certificate ? (
        <a className="cac-c" href={certificate} target="_blank" rel="noopener noreferrer" aria-label="View certificate (opens in a new tab)">
          <Photo src={certificate} alt="" className="cac-doc" sizes="64px" />
          <span className="btn o" style={{ height: 42 }}>View certificate</span>
        </a>
      ) : (
        <div className="cac-c">
          <span className="cac-doc" style={{ display: "grid", placeItems: "center" }}><Ic n="file" s={24} c="#00A896" /></span>
          <button type="button" className="btn dis" style={{ height: 42 }} disabled>Certificate coming soon</button>
        </div>
      )}
    </section>
  );
}
