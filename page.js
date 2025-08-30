// ===================== CONFIG =====================
const RPC_URL  = "https://sepolia.infura.io/v3/YOUR_PROJECT_ID";  // <--- replace (Alchemy/Infura/etc.)
const CHAIN_ID = 11155111; // Sepolia

// Optional: contracts. Leave blank to run in demo mode.
// ReliefFund: donate(string note?) payable; event Donation(address donor, uint256 amount, string note)
const RELIEF_FUND     = ""; // "0xYourReliefFund"
const RELIEF_FUND_ABI = []; // [ ... ]

// ReportRegistry: submitReport(bytes32 claimHash, string notes); event Report(address reporter, bytes32 claimHash, string notes)
const REPORT_REGISTRY     = "";
const REPORT_REGISTRY_ABI = [];

// DAO: createProposal(string); vote(uint256,bool); execute(uint256)
const DAO_ADDRESS = "";
const DAO_ABI     = [];

// Auto-detect mock mode
const MOCK_MODE = !(RELIEF_FUND && RELIEF_FUND_ABI.length && REPORT_REGISTRY && REPORT_REGISTRY_ABI.length && DAO_ADDRESS && DAO_ABI.length);

// ===================== STATE =====================
let signer = null;
let userAddress = null;
let cbProvider = null;

// Charts
let chartTotal = null;
let chartTop   = null;

const $  = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const nowSec = () => (Date.now() / 1000) | 0;

// Local storage keys (demo mode)
const LS_DONATIONS = "wtr_donations";
const LS_REPORTS   = "wtr_reports";
const LS_DAO       = "wtr_proposals";

// ===================== WALLET =====================
const ensureChainHex = (id) => "0x" + id.toString(16);

async function switchOrAddChain(provider) {
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: ensureChainHex(CHAIN_ID) }] });
  } catch (err) {
    if (err.code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: ensureChainHex(CHAIN_ID),
          chainName: "Ethereum Sepolia",
          nativeCurrency: { name: "SepoliaETH", symbol: "ETH", decimals: 18 },
          rpcUrls: [RPC_URL],
          blockExplorerUrls: ["https://sepolia.etherscan.io/"],
        }]
      });
    } else {
      throw err;
    }
  }
}

function setButtonsConnected(addr) {
  const short = addr ? `${addr.slice(0,6)}…${addr.slice(-4)}` : "";
  $("#connect-browser").textContent  = addr ? `${short} • Disconnect` : "Connect Browser Wallet";
  $("#connect-coinbase").textContent = addr ? `${short} • Disconnect` : "Connect Coinbase";
}

async function connectWith(provider) {
  await switchOrAddChain(provider);
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  const addr = accounts[0];
  const ethProvider = new ethers.BrowserProvider(provider, CHAIN_ID);
  signer = await ethProvider.getSigner();
  userAddress = addr;
  setButtonsConnected(addr);
}

async function disconnectAll() {
  try { if (cbProvider && cbProvider.close) await cbProvider.close(); } catch {}
  signer = userAddress = null;
  setButtonsConnected(null);
}

$("#connect-browser").addEventListener("click", async () => {
  if (userAddress) return disconnectAll();
  if (!window.ethereum) return alert("No injected wallet found. Install MetaMask or Coinbase Wallet extension.");
  try { await connectWith(window.ethereum); } catch (e) { alert(e.message || "Failed to connect wallet."); }
});

$("#connect-coinbase").addEventListener("click", async () => {
  if (userAddress) return disconnectAll();
  try {
    const CoinbaseWalletSDK = window.CoinbaseWalletSDK?.default || window.CoinbaseWalletSDK;
    const wallet = new CoinbaseWalletSDK({ appName: "War-time Relief Web3 Demo", appChainIds: [CHAIN_ID] });
    cbProvider = wallet.makeWeb3Provider(RPC_URL, CHAIN_ID);
    await connectWith(cbProvider);
  } catch (e) { alert(e.message || "Failed to connect Coinbase Wallet."); }
});

// ===================== TABS =====================
function showTab(key) {
  $$(".tab").forEach(b => b.classList.toggle("tab-active", b.dataset.tab === key));
  ["verify","funds","reports","dao"].forEach(k => {
    const el = $("#panel-" + k);
    if (el) el.classList.toggle("hidden", k !== key);
  });
}
$("#tabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (btn) showTab(btn.dataset.tab);
});

// ===================== VERIFY (oracle-sim) =====================
$("#btn-verify").addEventListener("click", () => {
  const url   = $("#news-url").value.trim();
  const notes = $("#news-notes").value.trim();
  if (!url) return;
  // Deterministic score from text
  const txt = `${url}\n${notes}`;
  let h = 0 >>> 0; for (let i=0;i<txt.length;i++) h = (h * 31 + txt.charCodeAt(i)) >>> 0;
  const score = h % 101;
  const verdict = score > 60 ? "Likely True" : score < 40 ? "Likely False" : "Inconclusive";
  $("#verify-outcome").textContent = `Confidence: ${score}% — ${verdict}`;
});

// ===================== UTIL: Storage =====================
function readLS(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; } }
function writeLS(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

// ===================== DONATIONS: Transparency & Analytics =====================
function addDonationLocal(row) {
  const list = readLS(LS_DONATIONS, []);
  list.unshift(row);
  writeLS(LS_DONATIONS, list);
}

function renderDonations(rows) {
  const tbody = $("#donation-rows");
  if (!rows?.length) {
    tbody.innerHTML = `<tr><td class="py-2 text-slate-500" colspan="5">No rows to display.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(r => {
    const when = new Date((r.time || nowSec()) * 1000).toLocaleString();
    const donor = r.donor ? `${r.donor.slice(0,6)}…${r.donor.slice(-4)}` : "—";
    const amt = r.amountEth ?? (r.amountWei ? ethers.formatEther(r.amountWei) : "—");
    const tx = r.tx ? `<a class="link" href="https://sepolia.etherscan.io/tx/${r.tx}" target="_blank">view</a>` : "—";
    const note = r.note || "";
    return `<tr class="border-b"><td class="py-2">${when}</td><td class="mono">${donor}</td><td>${amt}</td><td>${tx}</td><td>${note}</td></tr>`;
  }).join("");
}

function toDay(tsSec) {
  const d = new Date(tsSec * 1000);
  d.setHours(0,0,0,0);
  return d.getTime();
}
function buildDonationAnalytics(rows) {
  const byDay = new Map();
  const byDonor = new Map();

  for (const r of rows) {
    const amt = Number(r.amountEth ?? (r.amountWei ? ethers.formatEther(r.amountWei) : 0)) || 0;
    const dayKey = toDay(r.time || nowSec());
    byDay.set(dayKey, (byDay.get(dayKey) || 0) + amt);

    const donor = (r.donor || "unknown").toLowerCase();
    byDonor.set(donor, (byDonor.get(donor) || 0) + amt);
  }

  const dayEntries = Array.from(byDay.entries()).sort((a,b) => a[0] - b[0]);
  const labels = dayEntries.map(([ms]) => new Date(ms).toLocaleDateString());
  const totals = dayEntries.map(([,sum]) => +sum.toFixed(6));

  const donorEntries = Array.from(byDonor.entries()).sort((a,b) => b[1]-a[1]).slice(0,8);
  const donorLabels = donorEntries.map(([addr]) => addr.slice(0,6) + "…" + addr.slice(-4));
  const donorTotals = donorEntries.map(([,sum]) => +sum.toFixed(6));

  return { labels, totals, donorLabels, donorTotals };
}
function renderChartsFrom(rows) {
  const data = buildDonationAnalytics(rows);
  const ctxTotal = document.getElementById("chart-total");
  const ctxTop   = document.getElementById("chart-top");

  if (chartTotal) chartTotal.destroy();
  if (chartTop)   chartTop.destroy();

  chartTotal = new Chart(ctxTotal, {
    type: "line",
    data: {
      labels: data.labels,
      datasets: [{ label: "ETH", data: data.totals }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: true } },
      scales: { x: { ticks: { maxRotation: 0 } }, y: { beginAtZero: true } }
    }
  });

  chartTop = new Chart(ctxTop, {
    type: "bar",
    data: {
      labels: data.donorLabels,
      datasets: [{ label: "ETH", data: data.donorTotals }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: true } },
      scales: { y: { beginAtZero: true } }
    }
  });
}

async function refreshDonations() {
  // If contract + ABI exist, fetch logs; else use local storage.
  if (RELIEF_FUND && RELIEF_FUND_ABI.length) {
    try {
      const provider = new ethers.JsonRpcProvider(RPC_URL, CHAIN_ID);
      const iface = new ethers.Interface(RELIEF_FUND_ABI);

      // Try common event names
      const eventNames = ["Donation", "Donated", "DonationLogged"];
      let topic = null;
      for (const name of eventNames) {
        try { const ev = iface.getEvent(name); topic = iface.getEventTopic(ev); break; } catch {}
      }
      if (!topic) throw new Error("Donation event not found in ABI.");

      const toBlock = await provider.getBlockNumber();
      const sel = document.getElementById("donation-window").value;
      const fromBlock = sel === "0" ? 0 : Math.max(0, toBlock - parseInt(sel,10));

      const logs = await provider.getLogs({ address: RELIEF_FUND, fromBlock, toBlock, topics: [topic] });
      const parsed = await Promise.all(logs.map(async log => {
        const { args } = iface.parseLog(log);
        const donor = (args.donor || args.from || args[0] || "").toLowerCase?.() || "";
        const amountWei = (args.amount || args.value || args[1] || 0);
        const note = (args.note || args[2] || "");
        const blk = await provider.getBlock(log.blockNumber);
        return {
          time: Number(blk?.timestamp || nowSec()),
          donor,
          amountWei: amountWei.toString(),
          amountEth: ethers.formatEther(amountWei || 0),
          tx: log.transactionHash,
          note: String(note || "")
        };
      }));
      parsed.sort((a,b) => b.time - a.time);
      renderDonations(parsed);
      renderChartsFrom(parsed);
      return parsed;
    } catch (e) {
      console.warn("On-chain donations fetch failed; falling back to local.", e);
    }
  }

  // Fallback: local stored demo rows
  const localRows = readLS(LS_DONATIONS, []);
  renderDonations(localRows);
  renderChartsFrom(localRows);
  return localRows;
}

// Donate action
async function donate() {
  if (!signer) return alert("Connect your wallet first.");
  const amountEth = $("#donation-amount").value || "0.01";
  const note = $("#donation-note").value || "";

  try {
    if (RELIEF_FUND && RELIEF_FUND_ABI.length) {
      const fund = new ethers.Contract(RELIEF_FUND, RELIEF_FUND_ABI, signer);
      // Support donate(string) or donate()
      let tx;
      const frags = fund.interface.fragments.filter(f => f.type === "function" && f.name === "donate");
      const withNote = frags.find(f => (f.inputs?.length || 0) === 1);
      if (withNote) tx = await fund.donate(note, { value: ethers.parseEther(amountEth) });
      else          tx = await fund.donate({ value: ethers.parseEther(amountEth) });

      alert("Tx sent: " + tx.hash + "\nWaiting for confirmation…");
      const r = await tx.wait();
      addDonationLocal({ time: nowSec(), donor: userAddress, amountEth, tx: r.hash, note });
    } else {
      // Demo: plain ETH transfer to yourself (change to a charity address if you want)
      const tx = await signer.sendTransaction({ to: userAddress, value: ethers.parseEther(amountEth) });
      await tx.wait();
      addDonationLocal({ time: nowSec(), donor: userAddress, amountEth, tx: tx.hash, note });
    }
    await refreshDonations(); // updates table + charts
    alert("Donation confirmed!");
  } catch (e) {
    console.error(e);
    alert(e.reason || e.message || "Donation failed.");
  }
}
$("#btn-donate").addEventListener("click", donate);
$("#btn-refresh-donations").addEventListener("click", refreshDonations);

// ===================== REPORTS =====================
function addReportLocal(entry) {
  const arr = readLS(LS_REPORTS, []);
  arr.unshift(entry);
  writeLS(LS_REPORTS, arr);
}
function renderReports() {
  const list = $("#report-list");
  const rows = readLS(LS_REPORTS, []);
  list.innerHTML = rows.map(r => {
    const when = new Date(r.time * 1000).toLocaleString();
    const who  = r.reporter ? `${r.reporter.slice(0,6)}…${r.reporter.slice(-4)}` : "anon";
    return `<li class="border rounded-lg p-3">
      <div class="text-xs text-slate-500 mb-1">${when} • ${who}</div>
      <div class="font-medium">${r.claim}</div>
      <div class="text-slate-700">${r.notes || ""}</div>
    </li>`;
  }).join("") || `<li class="text-slate-500">No reports yet.</li>`;
}

async function submitReport() {
  if (!signer) return alert("Connect your wallet first.");
  const claim = $("#report-claim").value.trim();
  const notes = $("#report-notes").value.trim();
  if (!claim) return;

  try {
    if (REPORT_REGISTRY && REPORT_REGISTRY_ABI.length) {
      const rr = new ethers.Contract(REPORT_REGISTRY, REPORT_REGISTRY_ABI, signer);
      const hash = ethers.keccak256(ethers.toUtf8Bytes(claim));
      const tx = await rr.submitReport(hash, notes);
      alert("Report tx sent: " + tx.hash + "\nWaiting confirmation…");
      await tx.wait();
    }
    const addr = userAddress || "0x";
    addReportLocal({ time: nowSec(), reporter: addr, claim, notes });
    renderReports();
    $("#report-claim").value = ""; $("#report-notes").value = "";
  } catch (e) {
    console.error(e);
    alert(e.reason || e.message || "Report failed.");
  }
}
$("#btn-send-report").addEventListener("click", submitReport);

// ===================== DAO (mock or contract) =====================
function readProposalsLS() { return readLS(LS_DAO, []); }
function writeProposalsLS(v) { writeLS(LS_DAO, v); }

function renderProposals(proposals) {
  const ul = $("#dao-proposals");
  if (!proposals.length) { ul.innerHTML = `<li class="text-slate-500">No proposals yet.</li>`; return; }
  ul.innerHTML = proposals.map((p, idx) => {
    const yes = p.votesFor?.length || 0;
    const no  = p.votesAgainst?.length || 0;
    const youVoted = (userAddress && (p.votesFor||[]).includes((userAddress||"").toLowerCase())) ? "• You voted For"
                 : (userAddress && (p.votesAgainst||[]).includes((userAddress||"").toLowerCase())) ? "• You voted Against" : "";
    const status = p.executed ? "Executed" : "Open";
    return `<li class="border rounded-lg p-3">
      <div class="text-xs text-slate-500 mb-1">#${idx} • ${status}</div>
      <div class="font-medium">${p.desc}</div>
      <div class="mt-2 text-sm">For: ${yes} • Against: ${no} <span class="text-slate-500">${youVoted}</span></div>
      ${p.executed ? "" : `
        <div class="mt-2 flex gap-2">
          <button class="btn" data-act="vote" data-id="${idx}" data-support="true">Vote For</button>
          <button class="btn" data-act="vote" data-id="${idx}" data-support="false">Vote Against</button>
          <button class="btn" data-act="execute" data-id="${idx}">Execute</button>
        </div>`}
    </li>`;
  }).join("");
}

async function createProposal() {
  const desc = $("#dao-proposal").value.trim();
  if (!desc) return;
  try {
    if (DAO_ADDRESS && DAO_ABI.length && signer) {
      const dao = new ethers.Contract(DAO_ADDRESS, DAO_ABI, signer);
      const tx = await dao.createProposal(desc);
      alert("Proposal tx: " + tx.hash + "\nWaiting confirmation…");
      await tx.wait();
    }
    const arr = readProposalsLS();
    arr.unshift({ desc, votesFor: [], votesAgainst: [], executed: false });
    writeProposalsLS(arr);
    renderProposals(arr);
    $("#dao-proposal").value = "";
  } catch (e) { alert(e.reason || e.message || "Create proposal failed."); }
}
$("#btn-create-proposal").addEventListener("click", createProposal);

$("#dao-proposals").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const id = +btn.dataset.id;
  const act = btn.dataset.act;
  const support = btn.dataset.support === "true";
  const arr = readProposalsLS();
  const p = arr[id]; if (!p) return;

  try {
    if (DAO_ADDRESS && DAO_ABI.length && signer) {
      const dao = new ethers.Contract(DAO_ADDRESS, DAO_ABI, signer);
      if (act === "vote") {
        const tx = await dao.vote(id, support);
        alert("Vote tx: " + tx.hash + "\nWaiting…");
        await tx.wait();
      }
      if (act === "execute") {
        const tx = await dao.execute(id);
        alert("Execute tx: " + tx.hash + "\nWaiting…");
        await tx.wait();
      }
    }
    // Local mirror
    const who = (userAddress || "").toLowerCase();
    if (act === "vote" && who) {
      const yes = new Set(p.votesFor || []), no = new Set(p.votesAgainst || []);
      yes.delete(who); no.delete(who);
      (support ? yes : no).add(who);
      p.votesFor = [...yes]; p.votesAgainst = [...no];
    }
    if (act === "execute") p.executed = true;

    writeProposalsLS(arr);
    renderProposals(arr);
  } catch (err) {
    alert(err.reason || err.message || "DAO action failed.");
  }
});

// ===================== INIT =====================
function init() {
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
  showTab("verify");

  if (window.ethereum) {
    window.ethereum.on?.("accountsChanged", (accs) => {
      if (!accs?.length) return disconnectAll();
      userAddress = accs[0]; setButtonsConnected(userAddress);
    });
    window.ethereum.on?.("chainChanged", () => location.reload());
  }

  refreshDonations(); // also draws charts
  renderReports();
  renderProposals(readProposalsLS());

  (async () => {
    try {
      const prov = new ethers.JsonRpcProvider(RPC_URL, CHAIN_ID);
      console.log("Sepolia block:", await prov.getBlockNumber());
    } catch (e) { console.warn("RPC check failed. Update RPC_URL.", e); }
  })();
}
document.addEventListener("DOMContentLoaded", init);
