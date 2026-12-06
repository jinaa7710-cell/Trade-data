const $ = id => document.getElementById(id);

const defaults = () => ({
  trades: [],
  theme: "gold",
  mode: "dark",
  dailyTarget: 15,
  startingBalance: 0,
  maxDailyLoss: 10
});

let data = defaults();
let saveTimer = null;

const today = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
};

const currentMonth = () => today().slice(0, 7);

// Set today's date label
$("todayLabel").textContent = new Date().toLocaleDateString(undefined, {
  weekday: "long", month: "long", day: "numeric"
});

// --- LOCAL STORAGE (Replaces Firebase) ---
function loadUserData() {
  const saved = localStorage.getItem("tradeTrackerData");
  
  if (saved) {
    try {
      data = { ...defaults(), ...JSON.parse(saved) };
      if (!Array.isArray(data.trades)) data.trades = [];
    } catch (e) {
      console.error("Error loading data", e);
      data = defaults();
    }
  } else {
    data = defaults();
  }

  renderAll();
  syncSettings();
}

function saveData() {
  renderAll();
  clearTimeout(saveTimer);
  
  saveTimer = setTimeout(() => {
    localStorage.setItem("tradeTrackerData", JSON.stringify(data));
  }, 400);
}

// --- MATH & HELPERS ---
function money(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD"
  }).format(Number(value) || 0);
}

function netOf(trades) {
  return trades.reduce((sum, t) =>
    sum + (t.result === "profit" ? 1 : -1) * Number(t.amount), 0
  );
}

function tradesForDate(date) {
  return data.trades.filter(t => t.date === date);
}

function tradesForMonth(month) {
  return data.trades.filter(t => t.date.startsWith(month));
}

function totals(trades) {
  return trades.reduce((a, t) => {
    if (t.result === "profit") a.profit += Number(t.amount);
    else a.loss += Number(t.amount);
    return a;
  }, { profit: 0, loss: 0 });
}

function signed(id, value) {
  $(id).textContent =
    (value > 0 ? "+" : value < 0 ? "−" : "") +
    money(Math.abs(value));
  $(id).className =
    value > 0 ? "positive" : value < 0 ? "negative" : "";
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[c]);
}

function groupByDay(trades) {
  const map = {};
  trades.forEach(t => {
    map[t.date] ??= { profit: 0, loss: 0, net: 0, count: 0 };
    const d = map[t.date];
    d[t.result === "profit" ? "profit" : "loss"] += Number(t.amount);
    d.net = d.profit - d.loss;
    d.count++;
  });
  return map;
}

function applyAppearance() {
  document.body.dataset.theme = data.theme;
  document.body.dataset.mode = data.mode;
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.body).getPropertyValue("--bg").trim();
}

// --- RENDERERS ---
function renderDashboard() {
  const todays = tradesForDate(today());
  const t = totals(todays);
  const net = t.profit - t.loss;
  const target = Number(data.dailyTarget) || 0;
  const progress = target > 0
    ? Math.max(0, Math.min(100, net / target * 100))
    : 0;

  $("balanceValue").textContent = money(Number(data.startingBalance) + netOf(data.trades));
  $("profitValue").textContent = money(t.profit);
  $("lossValue").textContent = money(t.loss);
  signed("netValue", net);

  $("targetBar").style.width = progress + "%";
  $("targetPercent").textContent = Math.round(progress) + "% completed";
  $("remainingTarget").textContent = money(Math.max(0, target - net)) + " remaining";

  const complete = target > 0 && net >= target;
  $("targetStatus").textContent = complete ? "Target complete" : "Not reached";

  $("targetMessage").textContent = complete
    ? "Daily target achieved. Consider protecting your progress."
    : net < 0
      ? "You are below zero today. Review your risk limits."
      : "Keep following your trading plan.";

  $("bonusValue").textContent = money(Math.max(0, net - target));

  const monthTrades = tradesForMonth(currentMonth());
  const mt = totals(monthTrades);
  const monthNet = mt.profit - mt.loss;

  signed("monthNet", monthNet);
  $("winningDays").textContent = Object.values(groupByDay(monthTrades)).filter(d => d.net > 0).length;
  $("losingDays").textContent = Object.values(groupByDay(monthTrades)).filter(d => d.net < 0).length;
  $("monthTrades").textContent = monthTrades.length;

  const recent = todays.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);

  $("recentTrades").innerHTML = recent.length
    ? recent.map(t => `
      <div class="trade-row">
        <div>${escapeHTML(t.instrument)}<br><small>${t.date}</small></div>
        <strong class="${t.result === "profit" ? "positive" : "negative"}">
          ${t.result === "profit" ? "+" : "−"}${money(t.amount)}
        </strong>
      </div>`).join("")
    : "No trades recorded today.";
}

function renderTrades() {
  const sorted = data.trades.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  $("tradeTable").innerHTML = sorted.length
    ? `<table>
      <thead><tr>
        <th>Date</th><th>Instrument</th><th>Result</th>
        <th>Amount</th><th>Lot</th><th>Notes</th><th></th>
      </tr></thead>
      <tbody>${sorted.map(t => `
        <tr>
          <td>${escapeHTML(t.date)}</td>
          <td>${escapeHTML(t.instrument)}</td>
          <td>${escapeHTML(t.result)}</td>
          <td class="${t.result === "profit" ? "positive" : "negative"}">
            ${t.result === "profit" ? "+" : "−"}${money(t.amount)}
          </td>
          <td>${escapeHTML(t.lot || "—")}</td>
          <td>${escapeHTML(t.notes || "—")}</td>
          <td><button class="trade-delete" data-delete="${escapeHTML(t.id)}">×</button></td>
        </tr>`).join("")}</tbody></table>`
    : "No trades yet.";
}

function renderHistory() {
  const month = $("historyMonth").value || currentMonth();
  const list = tradesForMonth(month);
  const t = totals(list);
  const net = t.profit - t.loss;
  const days = groupByDay(list);
  const entries = Object.entries(days).sort((a, b) => a[0].localeCompare(b[0]));

  signed("historyNet", net);
  $("historyProfit").textContent = money(t.profit);
  $("historyLoss").textContent = money(t.loss);
  $("historyCount").textContent = list.length;

  const max = Math.max(1, ...entries.map(([, d]) => Math.abs(d.net)));

  $("historyChart").innerHTML = entries.map(([date, d]) => {
    const height = Math.max(2, Math.abs(d.net) / max * 145);
    return `<div class="bar-column">
      <div class="bar ${d.net < 0 ? "negative-bar" : ""}" style="height:${height}px"></div>
      <small>${Number(date.slice(8))}</small>
    </div>`;
  }).join("");

  $("dailyTable").innerHTML = entries.length
    ? `<table><thead><tr>
      <th>Date</th><th>Profit</th><th>Loss</th><th>Net</th><th>Trades</th>
      </tr></thead><tbody>
      ${entries.slice().reverse().map(([date, d]) => `
        <tr>
          <td>${escapeHTML(date)}</td>
          <td class="positive">${money(d.profit)}</td>
          <td class="negative">${money(d.loss)}</td>
          <td class="${d.net >= 0 ? "positive" : "negative"}">${money(d.net)}</td>
          <td>${d.count}</td>
        </tr>`).join("")}
      </tbody></table>`
    : "No monthly data yet.";
}

function renderAll() {
  applyAppearance();
  renderDashboard();
  renderTrades();
  renderHistory();
}

function syncSettings() {
  $("dailyTargetInput").value = data.dailyTarget;
  $("startingBalanceInput").value = data.startingBalance;
  $("maxLossInput").value = data.maxDailyLoss;
}

// --- EVENT LISTENERS ---
$("tradeForm").addEventListener("submit", e => {
  e.preventDefault();
  const amount = Number($("tradeAmount").value);
  const instrument = $("instrument").value.trim();
  const date = $("tradeDate").value;

  if (!date || !instrument || !Number.isFinite(amount) || amount <= 0) {
    $("formError").textContent = "Enter a valid date, instrument and amount.";
    return;
  }

  data.trades.push({
    id: crypto.randomUUID(),
    date, instrument,
    result: $("tradeResult").value,
    amount,
    lot: $("lotSize").value.trim(),
    notes: $("tradeNotes").value.trim(),
    createdAt: Date.now()
  });

  $("tradeForm").reset();
  $("tradeDate").value = today();
  $("formError").textContent = "";
  saveData();
});

$("tradeTable").addEventListener("click", e => {
  const button = e.target.closest("[data-delete]");
  if (!button) return;

  if (confirm("Delete this trade?")) {
    data.trades = data.trades.filter(t => t.id !== button.dataset.delete);
    saveData();
  }
});

document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    const page = button.dataset.page;

    document.querySelectorAll(".page").forEach(p =>
      p.classList.toggle("active", p.id === "page-" + page)
    );
    
    // Highlight active nav button
    document.querySelectorAll(".navigation [data-page]").forEach(b =>
      b.classList.toggle("active", b.dataset.page === page)
    );

    if (page === "history") renderHistory();
  });
});

$("saveSettings").addEventListener("click", () => {
  data.dailyTarget = Math.max(0.01, Number($("dailyTargetInput").value) || 15);
  data.startingBalance = Math.max(0, Number($("startingBalanceInput").value) || 0);
  data.maxDailyLoss = Math.max(0, Number($("maxLossInput").value) || 0);
  saveData();
  alert("Settings saved.");
});

document.querySelectorAll("[data-theme]").forEach(button => {
  button.addEventListener("click", () => {
    data.theme = button.dataset.theme;
    saveData();
  });
});

document.querySelectorAll("[data-mode]").forEach(button => {
  button.addEventListener("click", () => {
    data.mode = button.dataset.mode;
    saveData();
  });
});

$("historyMonth").addEventListener("change", renderHistory);

// --- INITIALIZE APP ---
$("tradeDate").value = today();
$("historyMonth").value = currentMonth();
loadUserData();
