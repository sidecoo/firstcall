import { VISIBILITY_DATA } from "../engine/data";

const ACTOR_LABELS: Record<string, string> = {
  public: "Public",
  subscriber: "Subscriber",
  other_subscribers: "Other Subs",
  creator: "Creator",
  keeper: "Keeper",
  authorized_viewer: "Viewer (ACL)",
  zama_kms_threshold: "Zama KMS",
  rpc_and_relayer: "RPC / Relayer",
};

export function VisibilityPanel() {
  const { actors, facts } = VISIBILITY_DATA;

  return (
    <div className="panel-stack">
      <section className="card" aria-labelledby="visibility-heading">
        <div className="card-header">
          <div>
            <h2 id="visibility-heading" className="card-title">
              Selective Visibility Matrix
            </h2>
            <p className="card-desc">
              Imported directly at build time from repository root <code>visibility.json</code> (zero drift between
              threat model and UI).
            </p>
          </div>
          <div className="proof-pill-row">
            <span className="badge badge-emerald">{facts.length} TRACKED FACTS</span>
            <span className="badge badge-neutral">{actors.length} ACTORS</span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "12px",
            alignItems: "center",
            marginBottom: "14px",
            fontSize: "0.82rem",
            color: "var(--ink-secondary)",
          }}
        >
          <span>
            <span className="vis-no">HIDDEN (FHE)</span> Encrypted FHE ciphertext (not visible without ACL)
          </span>
          <span>
            <span className="vis-no">NOT VISIBLE</span> Not observed by actor (transport layer, not FHE-encrypted)
          </span>
          <span>
            <span className="vis-grant">ACL GRANT</span> Visible only via explicit <code>disclose(viewer)</code> (&lt;= 3 viewers)
          </span>
          <span>
            <span className="vis-yes">VISIBLE</span> Observed directly by actor
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="visibility-table-caption"
          className="table-wrapper"
        >
          <table className="data-table">
            <caption id="visibility-table-caption">
              Fact-by-Actor Visibility &amp; Cryptographic Enforcement (visibility.json)
            </caption>
            <thead>
              <tr>
                <th scope="col" style={{ minWidth: "230px" }}>Fact</th>
                {actors.map((actor) => (
                  <th key={actor} scope="col">
                    {ACTOR_LABELS[actor] ?? actor}
                  </th>
                ))}
                <th scope="col" style={{ minWidth: "280px" }}>Protection Mechanism</th>
              </tr>
            </thead>
            <tbody>
              {facts.map((item) => {
                const fheProtected =
                  item.visible_to.includes("zama_kms_threshold") && !item.visible_to.includes("public");
                return (
                  <tr key={item.fact}>
                    <th scope="row">{item.fact}</th>
                    {actors.map((actor) => {
                      const direct = item.visible_to.includes(actor);
                      const granted = item.granted_to.includes(actor);
                      return (
                        <td key={actor}>
                          {direct ? (
                            <span className="vis-yes">VISIBLE</span>
                          ) : granted ? (
                            <span className="vis-grant">ACL GRANT</span>
                          ) : fheProtected ? (
                            <span className="vis-no">HIDDEN (FHE)</span>
                          ) : (
                            <span className="vis-no">NOT VISIBLE</span>
                          )}
                        </td>
                      );
                    })}
                    <td>{item.how}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="two-col-even" style={{ marginTop: "16px" }}>
          <div className="callout callout-emerald">
            <strong>Immutability Protects Historical Ciphertexts:</strong>{" "}
            <code>FirstcallLauncherFactory.upgradeVaultImplementation()</code> unconditionally reverts with{" "}
            <code>ImmutableLauncher()</code>. No admin or Guardian key can upgrade a clone after launch to inject new
            FHE ACL grants and decrypt historical bids.
          </div>

          <div className="callout callout-amber">
            <strong>Candid Disclosure — What Remains Public:</strong> Participant wallet addresses, submission
            timestamps, total order count, the fixed <code>0.0001 BNB</code> per-order keeper fee,{" "}
            <code>disclose()</code> viewer addresses, ERC-20 wrap/unwrap amounts, and the 5 aggregate clearing fields (
            <code>ok</code>, <code>k*</code>, <code>S</code>, <code>A_p</code>, <code>A_lvl</code>) remain public.
            Wrapping BNB into cWBNB during the open window leaks a wallet&apos;s budget ceiling — pre-wrap round amounts
            before the window opens. Client IP and RPC/relayer timing remain visible to network transport providers.
          </div>
        </div>
      </section>
    </div>
  );
}
