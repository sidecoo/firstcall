import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { FairLaunchHero } from "../components/FairLaunchHero";
import { Launcher } from "@repo/widget/launcher-ui/Component";
import launcherI18n from "@repo/widget/launcher-ui/i18n.json";
import { EVIDENCE_DATA, LIVE_DEPLOYMENT, VISIBILITY_DATA } from "../engine/data";
import { HCU_MEASUREMENTS } from "../engine/presets";

describe("Firstcall v6 Fair-Launch Console UI", () => {
  it("renders the 15-second Hero, interactive comparison, Fair-Launch Receipt (Recorded until RPC verified), and Case for Flap", async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    // Zero legacy v1 factory leftovers & zero Preview link pending in hero
    expect(container.textContent).not.toMatch(/0x0b61/i);
    const hero = screen.getByTestId("fair-launch-hero");
    expect(hero).toHaveTextContent("Nobody sees your bid before the market opens.");
    expect(hero.textContent).not.toMatch(/preview link pending/i);

    // Interactive comparison preserves uniform p* when Fast Buyer jumps to Block 0
    const beforeUniform = within(hero).getByTestId("hero-compare-uniform-price").textContent;
    await user.click(within(hero).getByRole("button", { name: /Let Fast Buyer Jump to Block 0/i }));
    expect(within(hero).getByTestId("hero-compare-uniform-price").textContent).toBe(beforeUniform);

    // Fair-Launch Receipt honestly labels static data as RECORDED ON-CHAIN before RPC check
    const receipt = screen.getByTestId("fair-launch-receipt");
    expect(within(receipt).getByTestId("receipt-verification-badge")).toHaveTextContent("RECORDED ON-CHAIN");
    expect(within(receipt).getByText("0x8807...7777 ↗")).toBeInTheDocument();

    // 3-Column Commercial Case for Flap + 4-Pillar Differentiators Matrix + Hero Clearing Visual
    const flapCase = screen.getByTestId("flap-commercial-case");
    expect(flapCase).toHaveTextContent("FOR CREATORS");
    expect(flapCase).toHaveTextContent("FOR COMMUNITY BUYERS");
    expect(flapCase).toHaveTextContent("FOR FLAP PROTOCOL");
    expect(hero).toHaveTextContent("64 sealed bids → 1 clearing price → 0 wei spread");
    const capMatrix = screen.getByTestId("capability-matrix-card");
    expect(capMatrix).toHaveTextContent("Dual USD + BNB Factories Live");
    expect(capMatrix).toHaveTextContent("Launcher Preview + Mini App v3");

    // 6-Bidder Perspective Switcher toggles between Public masked view and Bidder #2 50% pro-rata fill
    const switcher = screen.getByTestId("bidder-perspective-switcher");
    expect(within(switcher).getByTestId("perspective-active-panel")).toHaveTextContent("ACL DENIED TO PUBLIC");
    await user.click(within(switcher).getByRole("tab", { name: /Bidder #2/i }));
    expect(within(switcher).getByTestId("perspective-active-panel")).toHaveTextContent("600 lots");
    expect(within(switcher).getByTestId("perspective-active-panel")).toHaveTextContent("ACL AUTHORIZED");

    // Zero-wallet Guest FHE Bid Card, 60s Mini-Auction Panel, Lifecycle Playback & Salt Validator
    expect(screen.getByTestId("guest-fhe-bid-card")).toBeInTheDocument();
    expect(screen.getByTestId("mini-auction-60s-panel")).toBeInTheDocument();
    const playback = screen.getByTestId("lifecycle-playback");
    expect(playback).toBeInTheDocument();
    expect(within(playback).getByTestId("dual-factory-counts")).toHaveTextContent("USD FACTORY: 4 LAUNCHERS");
    expect(within(playback).getByTestId("dual-factory-counts")).toHaveTextContent("BNB FACTORY: 1 LAUNCHER");
    expect(within(playback).getByTestId("marginal-rationing-table-section")).toHaveTextContent("600 lots");
    await user.click(within(playback).getByRole("tab", { name: /FCBN · Native BNB Factory/i }));
    expect(within(playback).getByTestId("bnb-factory-proof-section")).toHaveTextContent("100%");
    expect(screen.getByTestId("playback-stage-detail")).toBeInTheDocument();
    expect(screen.getByTestId("salt-lock-validator")).toBeInTheDocument();
    expect(screen.getByTestId("live-disclose-acl-proof")).toBeInTheDocument();

    // Topbar /seal link opens Sealed Bid Ticket Generator page and navigates back
    await user.click(screen.getByTestId("topbar-seal-link"));
    expect(screen.getByTestId("seal-ticket-page")).toHaveTextContent("Seal an FHE Bid Ticket for Flap Mini App");
    await user.click(screen.getByRole("button", { name: /Back to Full Console/i }));
    expect(screen.getByTestId("fair-launch-hero")).toBeInTheDocument();
  });

  it("switches to K=32 Simulator and executes all 3 'Try to Snipe / Break It' adversarial challenges", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: /K=32 Simulator & Snipe Lab/i }));
    expect(screen.getByTestId("simulator-source-badge")).toHaveTextContent("CHAIN-97 FORK PROOF");
    expect(screen.getByTestId("clearing-price-out")).toHaveTextContent("k* = 5 · 60 raw");
    expect(screen.getByTestId("raised-bnb-out")).toHaveTextContent("3 BNB");
    expect(screen.getByTestId("pool-parity-out")).toHaveTextContent("0 wei spread");

    // Challenge 1: 0-Capital Spam Bid neutralized
    await user.click(screen.getByRole("button", { name: /Inject 0-Capital Spam Bid/i }));
    expect(screen.getByTestId("challenge-result-box")).toHaveTextContent("NEUTRALIZED ON-CHAIN (r.q = 0)");
    expect(screen.getByTestId("clearing-price-out")).toHaveTextContent("k* = 5 · 60 raw");

    // Challenge 2: Sub-Quorum abort masks clearing output
    await user.click(screen.getByRole("button", { name: /Drop Below 3-Order Quorum/i }));
    expect(screen.getByTestId("challenge-result-box")).toHaveTextContent("160B ALL-ZERO MASKED OUTPUT");
    expect(screen.getByTestId("clearing-price-out")).toHaveTextContent("Masked (0)");

    // Challenge 3: Reversed arrival order keeps k* = 5 identical
    await user.click(screen.getByRole("button", { name: /Reverse Order \/ Front-Run Snipe/i }));
    expect(screen.getByTestId("challenge-result-box")).toHaveTextContent("UNIFORM p* INVARIANT");
    expect(screen.getByTestId("clearing-price-out")).toHaveTextContent("k* = 5 · 60 raw");
  }, 15_000);

  it("renders both official Flap UI packages and toggles Launcher Detail vs LauncherConfig surfaces across EN/ZH/KO", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: /Flap Official UI Packages/i }));
    expect(screen.getByTestId("pkg-launcher-preview")).toHaveTextContent("firstcall-launcher-config-preview-v1.zip");
    expect(screen.getByTestId("pkg-miniapp-v2")).toHaveTextContent("firstcall-miniapp-v2.zip");
    expect(screen.getByTestId("pkg-miniapp-v2")).toHaveTextContent("FORMAT-7");
    expect(screen.getByTestId("format6-package-card").textContent).not.toMatch(/activates seamlessly/i);
    expect(screen.getByTestId("format6-package-card")).toHaveTextContent("Proposed multi-value");

    const stage = screen.getByTestId("widget-live-stage");
    expect(within(stage).getByText("Firstcall Pool Launch")).toBeInTheDocument();
    expect(within(stage).getByText("Settled (Pool Live & Claimable)")).toBeInTheDocument();

    // Switch to ZH
    await user.click(screen.getByRole("button", { name: "ZH (繁體中文)" }));
    expect(within(stage).getByText("Firstcall 池子發射")).toBeInTheDocument();

    // Switch to LauncherConfig create surface
    await user.click(screen.getByRole("button", { name: "EN (English)" }));
    await user.click(screen.getByRole("button", { name: "LauncherConfig Create Surface" }));
    expect(within(stage).getByText("Create Firstcall FHE Launch")).toBeInTheDocument();
    expect(within(stage).getByRole("button", { name: "Review Creation" })).toBeInTheDocument();

    // Guard formatUtc against invalid locale/timestamp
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
        messages={launcherI18n.en}
        host={{ available: false }}
      />
    );
    expect(within(container).getByText("Firstcall Pool Launch")).toBeInTheDocument();
  });

  it("renders Selective Visibility facts and Evidence tab with 25/25 HCU rows and live Side-Channel table", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: /Selective Visibility/i }));
    expect(screen.getByText(`${VISIBILITY_DATA.facts.length} TRACKED FACTS`)).toBeInTheDocument();
    for (const item of VISIBILITY_DATA.facts) {
      expect(screen.getByText(item.fact)).toBeInTheDocument();
    }

    await user.click(screen.getByRole("tab", { name: /Evidence & Security/i }));
    expect(screen.getByText(`${HCU_MEASUREMENTS.length} / ${HCU_MEASUREMENTS.length} WITHIN BUDGET`)).toBeInTheDocument();
    expect(screen.getByTestId("sidechannel-audit-card")).toBeInTheDocument();
    for (const deployed of LIVE_DEPLOYMENT.contracts) {
      expect(screen.getAllByText(deployed.address).length).toBeGreaterThanOrEqual(1);
    }
    const evidenceTable = screen.getByRole("region", { name: /Machine-Readable Verification Records/i });
    for (const entry of EVIDENCE_DATA) {
      expect(within(evidenceTable).getAllByText(entry.ref).length).toBeGreaterThanOrEqual(1);
    }
  });

  it("walks all 3 steps of the zero-wallet Receipt Verifier with honest Recorded labels before RPC check", async () => {
    const user = userEvent.setup();
    render(<App />);

    const tour = screen.getByTestId("judge-tour");
    expect(within(tour).getByTestId("tour-step-counter")).toHaveTextContent("STEP 1 / 3");
    expect(within(tour).getByTestId("tour-verification-source")).toHaveTextContent("RECORDED ON-CHAIN");
    expect(within(tour).getByTestId("tour-computed-spread")).toHaveTextContent("0 wei");

    await user.click(within(tour).getByRole("button", { name: /Next: Swap & TaxProcessor Flow/i }));
    expect(within(tour).getByTestId("tour-panel-tax")).toHaveTextContent("24.322697 USD");
    expect(within(tour).getByTestId("tour-panel-tax")).toHaveTextContent("2.560284 USD");

    await user.click(within(tour).getByRole("button", { name: /Next: <3 Privacy Gate & UI Packages/i }));
    expect(within(tour).getByTestId("tour-quorum-receipt")).toHaveTextContent("160 bytes of all zeros");
    expect(within(tour).getByTestId("tour-format6-evidence")).toHaveTextContent("Standalone Mini App v2");
  });

  it("degrades honestly with alert banner and retry CTA when BSC Testnet RPC is unreachable", async () => {
    const user = userEvent.setup();
    const onVerify = vi.fn();

    render(
      <FairLaunchHero
        verification={{
          status: "unreachable",
          verifiedAtIso: null,
          chainId: null,
          error: "Live Chain-97 RPC unreachable (timeout). Showing recorded on-chain snapshot.",
          factoryBound: null,
          executeBlock: null,
          settleBlock: null,
          parity: null,
          lpMintedToDeadWei: null,
          lpMinLiquidityLockedWei: null,
          lpOtherRecipientWei: null,
          saltCheck: null,
          taxDispatch: null,
          subQuorum: null,
        }}
        openOrderCount={null}
        onVerifyLive={onVerify}
        onStartGuestBid={() => {}}
        onJumpToSimulator={() => {}}
      />
    );

    const banner = screen.getByTestId("hero-rpc-degraded-banner");
    expect(banner).toHaveAttribute("role", "alert");
    expect(banner).toHaveTextContent("BSC Testnet RPC Unreachable (Honest Fallback Active)");
    expect(screen.getByTestId("receipt-verification-badge")).toHaveTextContent("RPC UNREACHABLE · RECORDED");
    expect(screen.getByTestId("receipt-spread-value")).toHaveTextContent("0 wei (recorded)");

    await user.click(screen.getByTestId("hero-retry-rpc-btn"));
    expect(onVerify).toHaveBeenCalledTimes(1);
  });
});
