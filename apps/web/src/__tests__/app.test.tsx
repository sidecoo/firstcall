import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { Launcher } from "@repo/widget/Component";
import { EVIDENCE_DATA, LIVE_DEPLOYMENT, VISIBILITY_DATA, WIDGET_I18N } from "../engine/data";
import { HCU_MEASUREMENTS } from "../engine/presets";

describe("Firstcall Launch Auction Desk UI", () => {
  it("loads Live Chain-97 Desk by default and switches to Chain-97 Fork Proof simulator cleanly", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByTestId("live-portal-proof-badge")).toHaveTextContent("LIVE PORTAL SETTLED");
    expect(screen.getAllByText("0x8807...7777").length).toBeGreaterThanOrEqual(1);
    const poolLinks = screen.getAllByRole("link", { name: "0x28a4...C0B6" });
    expect(poolLinks.length).toBeGreaterThanOrEqual(1);
    for (const poolLink of poolLinks) {
      expect(poolLink).toHaveAttribute(
        "href",
        "https://testnet.bscscan.com/address/0x28a488AB859BaAF18C18bD38A2677F247782C0B6"
      );
    }
    await user.click(screen.getByRole("tab", { name: /Auction & Parity Desk/i }));

    expect(screen.getByTestId("simulator-source-badge")).toHaveTextContent("CHAIN-97 FORK PROOF");
    expect(screen.getByTestId("clearing-price-out")).toHaveTextContent("k* = 5 · 60 raw");
    expect(screen.getByTestId("raised-bnb-out")).toHaveTextContent("3 BNB");
    expect(screen.getByTestId("pool-parity-out")).toHaveTextContent("0 wei spread");

    // Switch to Undersubscribed preset
    await user.click(screen.getByRole("button", { name: "Undersubscribed (< S)" }));
    expect(screen.getByTestId("simulator-source-badge")).toHaveTextContent("LOCAL SIMULATOR");
    expect(screen.getByTestId("clearing-price-out")).toHaveTextContent("Masked (0)");

    // Switch back to Fork Proof and add a new bid -> flips disclosure badge to LOCAL SIMULATOR
    await user.click(screen.getByRole("button", { name: "Chain-97 Fork Proof" }));
    expect(screen.getByTestId("simulator-source-badge")).toHaveTextContent("CHAIN-97 FORK PROOF");
    await user.click(screen.getByRole("button", { name: "Add Bid" }));
    expect(screen.getByTestId("simulator-source-badge")).toHaveTextContent("LOCAL SIMULATOR");
  });

  it("renders live Flap launcher-detail/v1 widget with EN/ZH/KO switching and all 6 phase presets", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: /Flap Widget Workbench/i }));
    const stage = screen.getByTestId("widget-live-stage");

    // Default SETTLED EN
    expect(within(stage).getByText("Firstcall Pool Launch")).toBeInTheDocument();
    expect(within(stage).getByText("Settled (Pool Live & Claimable)")).toBeInTheDocument();

    // Switch to ZH
    await user.click(screen.getByRole("button", { name: "ZH (繁體中文)" }));
    expect(within(stage).getByText("Firstcall 池子發射")).toBeInTheDocument();
    expect(within(stage).getByText("已結算（池子已開、可加密領取）")).toBeInTheDocument();

    // Switch to KO
    await user.click(screen.getByRole("button", { name: "KO (한국어)" }));
    expect(within(stage).getByText("Firstcall 풀 런치")).toBeInTheDocument();
    expect(within(stage).getByText("정산 완료 (풀 오픈 및 수령 가능)")).toBeInTheDocument();

    // Cycle PREP and REFUNDING
    await user.click(screen.getByRole("button", { name: "EN (English)" }));
    await user.click(screen.getByRole("button", { name: "PREP" }));
    expect(within(stage).getByText(/Connect a deployed Firstcall Launcher/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "REFUNDING" }));
    expect(within(stage).getByText("Refunding (Full Escrow Return)")).toBeInTheDocument();
  });

  it("renders every fact from root visibility.json with zero drift and distinguishes NOT VISIBLE vs HIDDEN (FHE)", async () => {
    const user = userEvent.setup();
    render(<App />);

    // Verify GitHub repository link is rendered on the page
    const repoLinks = screen.getAllByRole("link", { name: /GitHub/i });
    expect(repoLinks.length).toBeGreaterThanOrEqual(1);
    expect(repoLinks[0]).toHaveAttribute("href", "https://github.com/sidecoo/firstcall");

    await user.click(screen.getByRole("tab", { name: /Selective Visibility/i }));
    expect(screen.getByText(`${VISIBILITY_DATA.facts.length} TRACKED FACTS`)).toBeInTheDocument();
    for (const item of VISIBILITY_DATA.facts) {
      expect(screen.getByText(item.fact)).toBeInTheDocument();
    }
    // Client IP row must display NOT VISIBLE (not HIDDEN (FHE)) for non-RPC actors
    const ipRow = screen.getByText("Client IP address and RPC/relayer request metadata").closest("tr");
    expect(ipRow).not.toBeNull();
    expect(within(ipRow!).getAllByText("NOT VISIBLE").length).toBe(7);
    expect(within(ipRow!).queryByText("HIDDEN (FHE)")).toBeNull();
    expect(screen.getByText(/Candid Disclosure — What Remains Public/i)).toBeInTheDocument();
  });

  it("renders root evidence.json records, live Chain-97 deployment addresses, fork addresses, and all 23 HCU rows", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: /Evidence & Security/i }));
    for (const deployed of LIVE_DEPLOYMENT.contracts) {
      expect(screen.getAllByText(deployed.address).length).toBeGreaterThanOrEqual(1);
    }
    expect(screen.getByText("0x16f1Dd413FeF8Ea512A982a9A5900B594B8B7777")).toBeInTheDocument();
    expect(screen.getByText("0xa3509131245d954D7A1A65aF466AFE2c6Bf79556")).toBeInTheDocument();

    const evidenceTable = screen.getByRole("region", { name: /Machine-Readable Verification Records/i });
    for (const entry of EVIDENCE_DATA) {
      expect(within(evidenceTable).getAllByText(entry.ref).length).toBeGreaterThanOrEqual(1);
    }
    for (const row of HCU_MEASUREMENTS) {
      expect(screen.getByText(row.operation)).toBeInTheDocument();
    }
  });

  it("binds live Chain-97 factoryAddress in widget manifest and guards formatUtc against invalid locale/timestamp", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: /Flap Widget Workbench/i }));
    expect(screen.getByTestId("widget-factory-status")).toHaveTextContent("BOUND LIVE FACTORY");
    expect(screen.getByTestId("widget-manifest-compliance-badge")).toHaveTextContent("PASS");
    expect(screen.getAllByText(/0xBE2A2bD902788b366250E962497a046158e6199d/).length).toBeGreaterThanOrEqual(1);

    // Gate-4 regression for F-07: malformed locale & out-of-range JS Date timestamp must not throw RangeError
    const { container } = render(
      <Launcher
        context={{
          launcherAddress: "0x7c8E4b90F2a1d35C64B8e9012fA34B56C7890dEf",
          locale: "zh_TW_INVALID!!",
          snapshot: {
            batchState: "1",
            orderCount: "3",
            closeAt: "999999999999999",
            clearingPriceWei: "0",
            raisedWei: "0",
          },
        }}
        messages={WIDGET_I18N.en}
        host={{ available: false }}
      />
    );
    expect(within(container).getByText("Firstcall Pool Launch")).toBeInTheDocument();
    expect(within(container).getAllByText("Pending settlement").length).toBeGreaterThanOrEqual(1);
  });

  it("renders v3 live TaxProcessor proof, sub-quorum 0-leakage proof, 1-Click Guided Bid, and academic comparison", () => {
    render(<App />);

    // F2: Post-launch TaxProcessor.dispatch() & Sub-quorum <3 0-leakage proofs
    expect(screen.getByText(/TaxProcessor\.dispatch\(\) Creator Revenue/i)).toBeInTheDocument();
    expect(screen.getByTestId("sub-quorum-zero-leakage-proof")).toHaveTextContent("KMS OUTPUT: ALL ZEROS (0-LEAKAGE)");
    expect(screen.getByTestId("sub-quorum-zero-leakage-proof")).toHaveTextContent("0x0ccF...937F");

    // F3: Uniform-price coupling comparison, academic citations (no retracted papers), and 1-Click Guided Bid
    expect(screen.getByText(/Why Firstcall Beats Fixed-Raise, Commit-Reveal, Fixed-ZK, and Plaintext CCA/i)).toBeInTheDocument();
    expect(screen.getByText(/arXiv:2609\.10246/)).toBeInTheDocument();
    expect(screen.getByText(/arXiv:2610\.39458/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /1-Click Guided Testnet Bid/i })).toBeInTheDocument();
  });

  it("renders the above-the-fold 60-second zero-wallet judge tour across all 3 steps with zero v1 factory leftovers", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    // Confirm zero legacy v1 Factory 0x0b61 references anywhere in the rendered app
    expect(container.textContent).not.toMatch(/0x0b61/i);

    const tour = screen.getByTestId("judge-tour");
    expect(within(tour).getByTestId("tour-step-counter")).toHaveTextContent("STEP 1 / 3");
    expect(within(tour).getByTestId("tour-panel-pool")).toBeInTheDocument();
    expect(within(tour).getByTestId("tour-spread-table")).toHaveTextContent("0 wei");
    expect(within(tour).getByRole("link", { name: /Open Live Pool on Flap/i })).toHaveAttribute(
      "href",
      "https://abc.flap.sh/launcher/0xc0Df8A16E33711C6443CD0557224C721eb821E9E?chain=bnb-testnet"
    );

    // Advance to Step 2: Live Swap & TaxProcessor.dispatch()
    await user.click(within(tour).getByRole("button", { name: /Next: Swap & TaxProcessor Flow/i }));
    expect(within(tour).getByTestId("tour-step-counter")).toHaveTextContent("STEP 2 / 3");
    expect(within(tour).getByTestId("tour-panel-tax")).toHaveTextContent("24.322697 USD");
    expect(within(tour).getByTestId("tour-panel-tax")).toHaveTextContent("1,233,721.66 FCLV");

    // Advance to Step 3: <3 Quorum Zero-Leakage Refund & Format-6 Package Evidence
    await user.click(within(tour).getByRole("button", { name: /Next: <3 Quorum Refund & Format-6 ZIP/i }));
    expect(within(tour).getByTestId("tour-step-counter")).toHaveTextContent("STEP 3 / 3");
    expect(within(tour).getByTestId("tour-quorum-receipt")).toHaveTextContent("160 bytes of all zeros");
    expect(within(tour).getByTestId("tour-quorum-receipt")).toHaveTextContent("0x0ccF...937F");
    expect(within(tour).getByTestId("tour-format6-evidence")).toHaveTextContent("eb2025b987d6...fa7ffeb14d");
    expect(within(tour).getByTestId("tour-format6-evidence")).toHaveTextContent("not yet approved by Flap");

    // Jump straight to Flap Widget Workbench from Step 3 and verify Format-6 card
    await user.click(within(tour).getByRole("button", { name: /Inspect Flap Widget Workbench/i }));
    expect(screen.getByTestId("format6-package-card")).toHaveTextContent("FORMAT-VERSION 6");
    expect(screen.getByTestId("format6-package-card")).toHaveTextContent("12/12 E2E PASS");
  });
});
