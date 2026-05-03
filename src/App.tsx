import { useMemo, useRef, useState } from "react";
import "./styles.css";
import { BRAND } from "./brand";

const TITLE_PRE = "CDP Node ";
const TITLE_HL = "BU";
const TITLE_POST = " & cost estimator";
const SUB =
  "Model your monthly Coinbase CDP Node bill: 10 million Billing Units (BU) free per month, then $0.50 per million BU. Mix Standard 30-BU, Enhanced 100-BU, and Advanced 500-BU methods to see how method choice changes your bill.";

// Published CDP Node BU weights (verbatim from docs.cdp.coinbase.com/data/node/pricing)
const STD_BU = 30;
const ENH_BU = 100;
const ADV_BU = 500;
const FREE_BU = 10_000_000;
const PRICE_PER_M_BU = 0.5;
const WALLET_FREE_OPS = 5_000;
const WALLET_PRICE_PER_OP = 0.005;
const RATE_LIMIT_BU_PER_5S = 7_500;

type Network = "Base Mainnet" | "Base Sepolia";

function App() {
  const [stdCalls, setStdCalls] = useState(200_000); // daily Standard
  const [enhCalls, setEnhCalls] = useState(20_000); // daily Enhanced
  const [advCalls, setAdvCalls] = useState(1_000); // daily Advanced
  const [walletOps, setWalletOps] = useState(5_000); // monthly Server Wallet ops
  const [network, setNetwork] = useState<Network>("Base Mainnet");
  const [paymaster, setPaymaster] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [toast, setToast] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  // Calculations
  const dailyBU = useMemo(
    () => stdCalls * STD_BU + enhCalls * ENH_BU + advCalls * ADV_BU,
    [stdCalls, enhCalls, advCalls]
  );
  const monthlyBU = useMemo(() => dailyBU * 30, [dailyBU]);
  const freeRemaining = useMemo(() => Math.max(0, FREE_BU - monthlyBU), [monthlyBU]);
  const billableBU = useMemo(() => Math.max(0, monthlyBU - FREE_BU), [monthlyBU]);
  const nodeCost = useMemo(() => (billableBU / 1_000_000) * PRICE_PER_M_BU, [billableBU]);
  const walletCost = useMemo(
    () => Math.max(0, walletOps - WALLET_FREE_OPS) * WALLET_PRICE_PER_OP,
    [walletOps]
  );
  const totalCost = useMemo(() => nodeCost + walletCost, [nodeCost, walletCost]);

  const totalCallsDaily = stdCalls + enhCalls + advCalls;
  const monthlyCalls = totalCallsDaily * 30;
  const blendedBUPerCall = useMemo(
    () => (monthlyCalls > 0 ? monthlyBU / monthlyCalls : 0),
    [monthlyBU, monthlyCalls]
  );

  // Peak RPS estimate: assume daily traffic peaks at roughly 2x average to flag rate limit risk.
  const avgRPS = useMemo(() => totalCallsDaily / 86_400, [totalCallsDaily]);
  const peakRPS = useMemo(() => avgRPS * 2, [avgRPS]);
  const peakBU5s = useMemo(
    () => (peakRPS * 5 * blendedBUPerCall),
    [peakRPS, blendedBUPerCall]
  );
  const rateLimitFlag = peakBU5s > RATE_LIMIT_BU_PER_5S;

  // Tradeoffs & tips
  const tradeoffs = useMemo(() => {
    const out: string[] = [];
    if (advCalls > stdCalls / 50)
      out.push(
        "Advanced calls are heavier than they look. At 500 BU each, even a few thousand traces a day can dwarf your read load."
      );
    if (enhCalls > 100_000)
      out.push(
        "Enhanced calls above 100k per day usually mean eth_getLogs is doing the work of an indexer. Consider Webhooks or the Address History API."
      );
    if (monthlyBU < FREE_BU)
      out.push(
        "You are inside the free tier. The 10M BU per month resets the first day of each calendar month with no rollover."
      );
    if (monthlyBU >= FREE_BU && monthlyBU < FREE_BU * 3)
      out.push(
        "You are just over the free tier. Caching Standard reads is the easiest BU win at this scale."
      );
    if (rateLimitFlag)
      out.push(
        "Peak BU per 5 seconds may breach the 7,500 BU per project limit (about 50 RPS at 30 BU average). Talk to CDP Discord about a rate-limit increase."
      );
    if (paymaster)
      out.push(
        "Gas sponsorship via Paymaster is separate from BU spend. Paymaster bills the sponsored gas itself, plus eth_estimateUserOperationGas counts as Advanced 500 BU."
      );
    if (walletOps > WALLET_FREE_OPS)
      out.push(
        "You are past the 5,000 free Server Wallet ops. Each additional op is $0.005 and includes signing, broadcasting, and policy evaluation."
      );
    return out.slice(0, 6);
  }, [advCalls, stdCalls, enhCalls, monthlyBU, rateLimitFlag, paymaster, walletOps]);

  const tips = [
    "Cache Standard reads aggressively. eth_getBalance and eth_call re-fire frequently and burn 30 BU each.",
    "Batch eth_getLogs queries by block range. Narrower windows are 100 BU each but indexes faster.",
    "Avoid debug_trace* in hot paths. At 500 BU per call, even 10K traces per day eats 1.5M BU per month.",
  ];

  const fmt$ = (n: number) =>
    n < 1 ? `$${n.toFixed(2)}` : `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const fmtBU = (n: number) => {
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
    return n.toLocaleString();
  };

  const brief = useMemo(() => {
    const lines: string[] = [];
    lines.push("Coinbase Cloud (CDP Node) · BU & Cost Estimate");
    lines.push(`Network: ${network}`);
    lines.push("");
    lines.push("Inputs (daily):");
    lines.push(`  · Standard 30 BU calls: ${stdCalls.toLocaleString()}`);
    lines.push(`  · Enhanced 100 BU calls: ${enhCalls.toLocaleString()}`);
    lines.push(`  · Advanced 500 BU calls: ${advCalls.toLocaleString()}`);
    lines.push(`  · Server Wallet ops per month: ${walletOps.toLocaleString()}`);
    lines.push(`  · Paymaster sponsorship: ${paymaster ? "yes" : "no"}`);
    lines.push("");
    lines.push("Results:");
    lines.push(`  · Daily BU: ${fmtBU(dailyBU)}`);
    lines.push(`  · Monthly BU: ${fmtBU(monthlyBU)}`);
    lines.push(`  · Free tier remaining: ${fmtBU(freeRemaining)}`);
    lines.push(`  · Billable BU: ${fmtBU(billableBU)}`);
    lines.push(`  · Node cost: ${fmt$(nodeCost)} per month`);
    lines.push(`  · Server Wallet cost: ${fmt$(walletCost)} per month`);
    lines.push(`  · Estimated total monthly: ${fmt$(totalCost)}`);
    lines.push(`  · Blended BU per call: ${blendedBUPerCall.toFixed(1)} (vs 30 BU average)`);
    lines.push(`  · Peak RPS estimate: ${peakRPS.toFixed(1)} RPS${rateLimitFlag ? " (over 50 RPS guideline)" : ""}`);
    lines.push("");
    lines.push("Cost optimization tips:");
    tips.forEach((t) => lines.push(`  · ${t}`));
    lines.push("");
    lines.push("Source: CDP Node Pricing https://docs.cdp.coinbase.com/data/node/pricing");
    return lines.join("\n");
  }, [
    network,
    stdCalls,
    enhCalls,
    advCalls,
    walletOps,
    paymaster,
    dailyBU,
    monthlyBU,
    freeRemaining,
    billableBU,
    nodeCost,
    walletCost,
    totalCost,
    blendedBUPerCall,
    peakRPS,
    rateLimitFlag,
  ]);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setToast(true);
      setTimeout(() => setToast(false), 1600);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = brief;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setToast(true);
      setTimeout(() => setToast(false), 1600);
    }
  };

  const onGenerate = () => {
    setShowResult(true);
    setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const meterColor = (v: number) => (v < 60 ? "#16a34a" : v < 90 ? "#d97706" : "#dc2626");
  const usagePct = Math.min(100, (monthlyBU / FREE_BU) * 100);

  return (
    <div className="wrap">
      <header className="brand-bar">
        <a
          href={BRAND.homepage}
          target="_blank"
          rel="noopener noreferrer"
          className="brand-logo"
          aria-label={BRAND.company}
          dangerouslySetInnerHTML={{ __html: BRAND.logoSvg }}
        />
        <span className="brand-chip">Independent estimator</span>
      </header>
      <div className="eyebrow">For Base teams modeling CDP Node spend · estimator v1</div>
      <h1>
        {TITLE_PRE}
        <span className="hl">{TITLE_HL}</span>
        {TITLE_POST}
      </h1>
      <p className="lede">{SUB}</p>

      <div className="card">
        <div style={{ marginBottom: 14 }}>
          <label>Network</label>
          <div className="pillgroup">
            {(["Base Mainnet", "Base Sepolia"] as Network[]).map((n) => (
              <button
                key={n}
                type="button"
                className={"pill " + (network === n ? "active" : "")}
                onClick={() => setNetwork(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
            Both networks share the same BU pricing. CDP Node is Base-only.
          </div>
        </div>

        <div className="row3">
          <div>
            <label>
              Daily Standard calls (30 BU): <span className="num">{stdCalls.toLocaleString()}</span>
            </label>
            <input
              type="range"
              min={1_000}
              max={100_000_000}
              step={1_000}
              value={stdCalls}
              onChange={(e) => setStdCalls(+e.target.value)}
            />
            <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>
              eth_call, eth_getBalance, eth_blockNumber, eth_chainId, eth_simulateV1, eth_subscribe
            </div>
          </div>
          <div>
            <label>
              Daily Enhanced calls (100 BU): <span className="num">{enhCalls.toLocaleString()}</span>
            </label>
            <input
              type="range"
              min={0}
              max={10_000_000}
              step={500}
              value={enhCalls}
              onChange={(e) => setEnhCalls(+e.target.value)}
            />
            <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>
              eth_estimateGas, eth_getBlockByNumber, eth_getBlockReceipts, eth_getLogs, eth_getTransactionReceipt
            </div>
          </div>
          <div>
            <label>
              Daily Advanced calls (500 BU): <span className="num">{advCalls.toLocaleString()}</span>
            </label>
            <input
              type="range"
              min={0}
              max={1_000_000}
              step={100}
              value={advCalls}
              onChange={(e) => setAdvCalls(+e.target.value)}
            />
            <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>
              debug_trace*, eth_sendRawTransaction, trace_*, eth_estimateUserOperationGas
            </div>
          </div>
        </div>

        <div className="row" style={{ marginTop: 14 }}>
          <div>
            <label>
              Server Wallet ops per month: <span className="num">{walletOps.toLocaleString()}</span>
            </label>
            <input
              type="range"
              min={0}
              max={1_000_000}
              step={500}
              value={walletOps}
              onChange={(e) => setWalletOps(+e.target.value)}
            />
            <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>
              5,000 free per month, then $0.005 per op (signing, broadcasting, policy evaluation)
            </div>
          </div>
          <div>
            <label style={{ display: "block", marginBottom: 8 }}>Paymaster sponsorship</label>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 14,
                color: "var(--text)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={paymaster}
                onChange={(e) => setPaymaster(e.target.checked)}
              />
              Sponsoring gas for users
            </label>
            <div style={{ color: "var(--muted)", fontSize: 11, marginTop: 4 }}>
              Gas costs are billed separately from BU. eth_estimateUserOperationGas is Advanced 500 BU.
            </div>
          </div>
        </div>

        <div style={{ marginTop: 18, display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn" onClick={onGenerate}>
            Calculate BU & cost
          </button>
        </div>
      </div>

      {showResult && (
        <div ref={ref}>
          <div className="row3">
            <div className="card tight">
              <div className="eyebrow">Monthly BU</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{fmtBU(monthlyBU)}</div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                Daily {fmtBU(dailyBU)} BU × 30 days
              </div>
            </div>
            <div className="card tight">
              <div className="eyebrow">Estimated monthly cost</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6, color: "var(--accent)" }}>
                {fmt$(totalCost)}
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                Node {fmt$(nodeCost)} + Server Wallet {fmt$(walletCost)}
              </div>
            </div>
            <div className="card tight">
              <div className="eyebrow">Free tier usage</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{usagePct.toFixed(0)}%</div>
              <div className="meter">
                <div style={{ width: usagePct + "%", background: meterColor(usagePct) }} />
              </div>
              <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 6 }}>
                {fmtBU(freeRemaining)} BU remaining of 10M free
              </div>
            </div>
          </div>

          <div className="card">
            <h2>Cost breakdown</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 14, lineHeight: 1.7 }}>
              <div>
                <strong>Daily BU:</strong> {dailyBU.toLocaleString()} = {stdCalls.toLocaleString()}×30 + {enhCalls.toLocaleString()}×100 + {advCalls.toLocaleString()}×500
              </div>
              <div>
                <strong>Monthly BU:</strong> {monthlyBU.toLocaleString()} (daily × 30 days)
              </div>
              <div>
                <strong>Free tier:</strong> 10,000,000 BU per calendar month, no rollover
              </div>
              <div>
                <strong>Billable BU:</strong> {billableBU.toLocaleString()} (monthly minus free tier)
              </div>
              <div>
                <strong>Node cost:</strong> {fmt$(nodeCost)} = ({billableBU.toLocaleString()} ÷ 1,000,000) × $0.50
              </div>
              <div>
                <strong>Server Wallet cost:</strong> {fmt$(walletCost)} = max(0, {walletOps.toLocaleString()} - 5,000) × $0.005
              </div>
              <div>
                <strong>Estimated total monthly:</strong> {fmt$(totalCost)}
              </div>
              <div>
                <strong>Blended BU per call:</strong> {blendedBUPerCall.toFixed(1)} BU per call (vs the 30 BU average)
              </div>
              <div>
                <strong>Peak RPS estimate:</strong> {peakRPS.toFixed(1)} RPS{" "}
                {rateLimitFlag ? (
                  <span style={{ color: "var(--bad, #dc2626)" }}>
                    (over the 7,500 BU per 5 seconds project ceiling, about 50 RPS at 30 BU average)
                  </span>
                ) : (
                  <span style={{ color: "var(--muted)" }}>(under the 7,500 BU per 5 seconds project ceiling)</span>
                )}
              </div>
            </div>
          </div>

          <div className="card">
            <h2>Cost optimization</h2>
            <ul className="ticks">
              {tips.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>

          {tradeoffs.length > 0 && (
            <div className="card">
              <h2>What stands out at your inputs</h2>
              <ul className="ticks">
                {tradeoffs.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>
          )}

          {paymaster && (
            <div className="card">
              <h2>Paymaster sponsorship is on</h2>
              <div style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
                Gas costs for sponsored user operations are billed separately from BU consumption. Plan for the gas itself plus the Advanced 500 BU charge on every eth_estimateUserOperationGas call. Pair with Smart Wallet and ERC-4337 user operations.
              </div>
            </div>
          )}

          <div className="card">
            <h2>What this does not prove</h2>
            <div style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
              BU costs depend on your actual method-by-method mix, retry behavior, and burst traffic shape. This estimator uses the published 30 / 100 / 500 BU weights from the CDP Node pricing page. Real bills will vary. Use the shape of the answer to inform a planning conversation, not as the final number.
            </div>
          </div>

          <div className="card">
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button className="btn" onClick={onCopy}>
                Copy estimator brief
              </button>
              <button className="btn secondary" onClick={() => window.print()}>
                Print to PDF
              </button>
            </div>
          </div>

          <div className="card">
            <div style={{ color: "var(--muted)", fontSize: 13, lineHeight: 1.6 }}>
              Source:{" "}
              <a
                href="https://docs.cdp.coinbase.com/data/node/pricing"
                target="_blank"
                rel="noopener noreferrer"
              >
                CDP Node Pricing
              </a>
              . Verbatim BU weights and the 10M BU free tier come from the published pricing page.
            </div>
          </div>

          <div className="pdf-footer print-only">
            An independent tool by Ryan Lacerda. Not affiliated with Coinbase Cloud. Visit coinbase cloud at https://www.coinbase.com/developer-platform.
          </div>
        </div>
      )}

      <div className="footer-note">
        Independent sizing tool built around CDP Node's published pricing (10M BU per month free, $0.50 per million BU above, 7,500 BU per 5 seconds rate limit, Standard 30 BU / Enhanced 100 BU / Advanced 500 BU method weights). Server Wallet add-on at $0.005 per op with 5,000 free per month. Base Mainnet and Base Sepolia only. Not affiliated with Coinbase Cloud. No data leaves your browser.
      </div>

      <footer className="attribution">{BRAND.attribution}</footer>

      <div className={"toast " + (toast ? "show" : "")}>Brief copied to clipboard</div>
    </div>
  );
}

export default App;
