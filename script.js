(() => {
  // ==========================================
  // 1. CONSTANTS & STATE
  // ==========================================
  const KEY = "tradetracker_data_v1";

  const defaultData = () => ({
    trades: [],
    theme: "gold",
    mode: "dark",
    dailyTarget: 15,
    startingBalance: 0,
    maxDailyLoss: 10
  });

  let data = loadData();

  // ==========================================
  // 2. DATE UTILITIES (Local Timezone)
  // ==========================================
  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  
  const monthISO = () => todayISO().slice(0, 7);

  function dateLabel(date) {
    return new Date(date + "T12:00:00").toLocaleDateString(undefined, {
      month: "short", day: "numeric", year: "numeric"
    });
  }

  // ==========================================
  // 3. DATA STORAGE & HELPERS
  // ==========================================
  function loadData() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      return saved && Array.isArray(saved.trades)
        ? { ...defaultData(), ...saved }
        : defaultData();
    } catch {
      return defaultData();
    }
  }

  function saveData() {
    localStorage.setItem(KEY, JSON.stringify(data));
    renderAll();
  }

  function money(value) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value) || 0);
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function netOf(trades) {
    return trades.reduce((sum, t) => sum + (t.result === "profit" ? 1 : -1) * Number(t.amount), 0);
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

  function setSigned(id, value) {
    const el = document.getElementById(id);
    el.textContent = (value > 0 ? "+" : value < 0 ? "−" : "") + money(Math.abs(value));
    el.className = value > 0 ? "positive" : value < 0 ? "negative" : "";
  }

  // ==========================================
  // 4. UI & THEME SETTINGS
  // ==========================================
  function applyAppearance() {
    document.body.dataset.theme = data.theme;
    document.body.dataset.mode = data.mode;

    document.querySelectorAll(".theme-option").forEach(b =>
      b.classList.toggle("selected", b.dataset.theme === data.theme)
    );

    document.querySelectorAll("[data-mode]").forEach(b =>
      b.classList.toggle("active", b.dataset.mode === data.mode)
    );

    document.getElementById("modeToggle").textContent = data.mode === "dark" ? "☼" : "☾";

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = getComputedStyle(document.body).getPropertyValue("--bg").trim();
    }
  }

  function showToast(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("show"), 2400);
  }

  // ==========================================
  // 5. RENDERERS (Dashboard, Trades, History)
  // ==========================================
  function renderDashboard() {
    const today = todayISO();
    const todays = tradesForDate(today);
    const t = totals(todays);
    const net = t.profit - t.loss;
    
    const target = Number(data.dailyTarget) || 0;
    const maxLoss = Number(data.maxDailyLoss) || 0;
    
    const progress = target > 0 ? Math.max(0, Math.min(100, net / target * 100)) : 0;
    const bonus = Math.max(0, net - target);

    // Month Stats
    const monthTrades = tradesForMonth(monthISO());
    const mt = totals(monthTrades);
    const monthNet = mt.profit - mt.loss;
    const dailyMap = groupByDay(monthTrades);
    const dailyNets = Object.values(dailyMap).map(x => x.net);

    // DOM Updates
    document.getElementById("balanceValue").textContent = money(Number(data.startingBalance) + netOf(data.trades));
    document.getElementById("profitValue").textContent = money(t.profit);
    document.getElementById("lossValue").textContent = money(t.loss);
    setSigned("netValue", net);

    document.getElementById("targetProgress").textContent = money(Math.max(0, net));
    document.getElementById("targetAmount").textContent = money(target);
    document.getElementById("targetBar").style.width = progress + "%";
    document.getElementById("targetPercent").textContent = Math.round(progress) + "% completed";
    document.getElementById("remainingTarget").textContent = money(Math.max(0, target - net)) + " remaining";

    // Target Status & Max Loss Warning
    const achieved = target > 0 && net >= target;
    const statusEl = document.getElementById("targetStatus");
    
    if (achieved) {
      statusEl.textContent = "Target complete";
      statusEl.classList.add("done");
    } else {
      statusEl.textContent = "Not reached";
      statusEl.classList.remove("done");
    }

    const msgEl = document.getElementById("targetMessage");
    if (maxLoss > 0 && t.loss >= maxLoss) {
      msgEl.textContent = "⚠️ MAX DAILY LOSS REACHED. Stop trading to protect your capital.";
      msgEl.style.color = "var(--negative)";
      msgEl.style.background = "rgba(240,113,113,.12)";
    } else if (achieved) {
      msgEl.textContent = "Daily target achieved. Protect your progress. Bonus profit is tracked separately.";
      msgEl.style.color = "var(--accent)";
      msgEl.style.background = "var(--accent-soft)";
    } else if (net < 0) {
      msgEl.textContent = "You are below zero today. Review your risk limits.";
      msgEl.style.color = "var(--accent)";
      msgEl.style.background = "var(--accent-soft)";
    } else {
      msgEl.textContent = "Keep to your plan. Your target progress will appear here.";
      msgEl.style.color = "var(--accent)";
      msgEl.style.background = "var(--accent-soft)";
    }

    document.getElementById("bonusValue").textContent = money(bonus);

    // Month Summary
    const monthNetEl = document.getElementById("monthNet");
    monthNetEl.textContent = (monthNet > 0 ? "+" : monthNet < 0 ? "−" : "") + money(Math.abs(monthNet));
    monthNetEl.className = "month-total " + (monthNet > 0 ? "positive" : monthNet < 0 ? "negative" : "");

    document.getElementById("monthTag").textContent = new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" });
    document.getElementById("winningDays").textContent = dailyNets.filter(n => n > 0).length;
    document.getElementById("losingDays").textContent = dailyNets.filter(n => n < 0).length;
    document.getElementById("monthTrades").textContent = monthTrades.length;

    // Recent Trades
    const recent = todays.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
    const container = document.getElementById("recentTrades");
    container.className = recent.length ? "trade-list" : "empty-state";
    
    container.innerHTML = recent.length
      ? recent.map(tradeRow).join("")
      : "No trades recorded today. Add your first trade.";
  }

  function tradeRow(t) {
    return `
      <div class="trade-row">
        <div>
          <div class="trade-name">${escapeHTML(t.instrument)}</div>
          <div class="trade-meta">${dateLabel(t.date)} · ${t.result}</div>
        </div>
        <div class="trade-amount ${t.result === "profit" ? "positive" : "negative"}">
          ${t.result === "profit" ? "+" : "−"}${money(t.amount)}
        </div>
      </div>
    `;
  }

  function renderTrades() {
    const sorted = data.trades.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    
    document.getElementById("tradeCount").textContent = `${sorted.length} trades`;
    document.getElementById("tradeTable").innerHTML = sorted.map(t => `
      <tr>
        <td>${dateLabel(t.date)}</td>
        <td><b>${escapeHTML(t.instrument)}</b></td>
        <td><span class="result-tag ${t.result}">${t.result === "profit" ? "Profit" : "Loss"}</span></td>
        <td class="${t.result === "profit" ? "positive" : "negative"}">
          ${t.result === "profit" ? "+" : "−"}${money(t.amount)}
        </td>
        <td>${t.lot ? escapeHTML(t.lot) : "—"}</td>
        <td>${escapeHTML(t.notes || "—")}</td>
        <td><button class="delete-btn" data-delete="${t.id}">×</button></td>
      </tr>
    `).join("");

    document.getElementById("tradeEmpty").style.display = sorted.length ? "none" : "block";
  }

  function renderHistory() {
    const month = document.getElementById("historyMonth").value || monthISO();
    const list = tradesForMonth(month);
    const t = totals(list);
    const net = t.profit - t.loss;
    const days = groupByDay(list);
    const entries = Object.entries(days).sort((a, b) => a[0].localeCompare(b[0]));

    setSigned("historyNet", net);
    document.getElementById("historyNet").className = net >= 0 ? "positive" : "negative";
    document.getElementById("historyProfit").textContent = money(t.profit);
    document.getElementById("historyLoss").textContent = money(t.loss);
    document.getElementById("historyCount").textContent = list.length;

    const monthDate = new Date(month + "-01T12:00:00");
    document.getElementById("historyMonthName").textContent = monthDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });

    // Chart
    const chart = document.getElementById("historyChart");
    if (!entries.length) {
      chart.innerHTML = '<div class="empty-state">No monthly data yet.</div>';
    } else {
      const max = Math.max(1, ...entries.map(([, d]) => Math.abs(d.net)));
      chart.innerHTML = entries.map(([date, d]) => {
        const h = Math.max(2, (Math.abs(d.net) / max) * 100);
        return `
          <div class="bar-column" title="${dateLabel(date)}: ${money(d.net)}">
            <div class="bar ${d.net < 0 ? "negative-bar" : ""}" style="height:${h}%"></div>
            <span class="bar-label">${Number(date.slice(8))}</span>
          </div>
        `;
      }).join("");
    }

    // Daily Table
    document.getElementById("dailyTable").innerHTML = entries.slice().sort((a, b) => b[0].localeCompare(a[0])).map(([date, d]) => `
      <tr>
        <td>${dateLabel(date)}</td>
        <td class="positive">${money(d.profit)}</td>
        <td class="negative">${money(d.loss)}</td>
        <td class="${d.net >= 0 ? "positive" : "negative"}">${d.net >= 0 ? "+" : "−"}${money(Math.abs(d.net))}</td>
        <td>${d.count}</td>
      </tr>
    `).join("");

    document.getElementById("dailyEmpty").style.display = entries.length ? "none" : "block";
  }

  function renderAll() {
    applyAppearance();
    renderDashboard();
    renderTrades();
    renderHistory();
  }

  // ==========================================
  // 6. NAVIGATION & UI INTERACTIONS
  // ==========================================
  function goTo(page) {
    document.querySelectorAll(".page").forEach(p => p.classList.toggle("active", p.id === "page-" + page));
    document.querySelectorAll(".nav-link").forEach(b => b.classList.toggle("active", b.dataset.page === page));

    const titles = { dashboard: "Dashboard", trades: "Trade journal", history: "Monthly history", settings: "Settings" };
    document.getElementById("pageTitle").textContent = titles[page] || "Dashboard";
    
    // Close mobile menu if open
    document.getElementById("sidebar").classList.remove("open");
    const overlay = document.getElementById("sidebarOverlay");
    if (overlay) overlay.classList.remove("active");

    if (page === "history") renderHistory();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openTradeForm() {
    goTo("trades");
    const panel = document.getElementById("tradeFormPanel");
    panel.classList.add("open");
    document.getElementById("tradeDate").value = todayISO();
    panel.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  document.querySelectorAll(".nav-link").forEach(b => b.addEventListener("click", () => goTo(b.dataset.page)));
  document.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => goTo(b.dataset.goto)));
  document.getElementById("addTradeTop").addEventListener("click", openTradeForm);
  document.getElementById("addTradeBtn").addEventListener("click", () => document.getElementById("tradeFormPanel").classList.add("open"));
  document.getElementById("closeForm").addEventListener("click", () => document.getElementById("tradeFormPanel").classList.remove("open"));
  document.getElementById("cancelTrade").addEventListener("click", () => document.getElementById("tradeFormPanel").classList.remove("open"));

  // Mobile Menu & Overlay
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebarOverlay");

  function toggleMenu() {
    sidebar.classList.toggle("open");
    if (overlay) overlay.classList.toggle("active");
  }

  document.getElementById("menuBtn").addEventListener("click", toggleMenu);
  if (overlay) overlay.addEventListener("click", toggleMenu);

  // ==========================================
  // 7. FORM SUBMISSIONS & DATA MUTATIONS
  // ==========================================
  document.getElementById("tradeForm").addEventListener("submit", e => {
    e.preventDefault();

    const amount = Number(document.getElementById("tradeAmount").value);
    const instrument = document.getElementById("instrument").value.trim();
    const date = document.getElementById("tradeDate").value;

    if (!date || !instrument || !Number.isFinite(amount) || amount <= 0) {
      document.getElementById("formError").textContent = "Enter a date, instrument and valid amount.";
      return;
    }

    data.trades.push({
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
      date,
      instrument,
      result: document.getElementById("tradeResult").value,
      amount,
      lot: document.getElementById("lotSize").value,
      notes: document.getElementById("tradeNotes").value.trim(),
      createdAt: Date.now()
    });

    document.getElementById("tradeForm").reset();
    document.getElementById("tradeDate").value = todayISO();
    document.getElementById("formError").textContent = "";
    document.getElementById("tradeFormPanel").classList.remove("open");

    saveData();
    showToast("Trade saved successfully.");
  });

  document.getElementById("tradeTable").addEventListener("click", e => {
    const btn = e.target.closest("[data-delete]");
    if (!btn) return;

    if (confirm("Delete this trade record?")) {
      data.trades = data.trades.filter(t => t.id !== btn.dataset.delete);
      saveData();
      showToast("Trade deleted.");
    }
  });

  document.getElementById("settingsForm").addEventListener("submit", e => {
    e.preventDefault();
    data.dailyTarget = Math.max(0.01, Number(document.getElementById("dailyTargetInput").value) || 15);
    data.startingBalance = Math.max(0, Number(document.getElementById("startingBalanceInput").value) || 0);
    data.maxDailyLoss = Math.max(0, Number(document.getElementById("maxLossInput").value) || 0);
    saveData();
    showToast("Trading plan saved.");
  });

  document.getElementById("historyMonth").addEventListener("change", renderHistory);

  // ==========================================
  // 8. THEMES & MODES
  // ==========================================
  document.querySelectorAll(".theme-option").forEach(b => {
    b.addEventListener("click", () => {
      data.theme = b.dataset.theme;
      saveData();
      showToast("Theme updated.");
    });
  });

  document.querySelectorAll("[data-mode]").forEach(b => {
    b.addEventListener("click", () => {
      data.mode = b.dataset.mode;
      saveData();
      showToast("Display mode updated.");
    });
  });

  document.getElementById("modeToggle").addEventListener("click", () => {
    data.mode = data.mode === "dark" ? "light" : "dark";
    saveData();
  });

  // ==========================================
  // 9. EXPORT, IMPORT & RESET
  // ==========================================
  document.getElementById("exportBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tradetracker-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup exported.");
  });

  document.getElementById("importFile").addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const imported = JSON.parse(await file.text());
      if (!Array.isArray(imported.trades)) throw new Error("Invalid backup");

      data = { ...defaultData(), ...imported };
      saveData();
      syncSettings();
      showToast("Backup imported.");
    } catch {
      showToast("Could not import backup.");
    }
    e.target.value = "";
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    if (confirm("This will permanently erase all saved trading data. Continue?")) {
      data = defaultData();
      saveData();
      syncSettings();
      showToast("App data reset.");
    }
  });

  // ==========================================
  // 10. INITIALISATION
  // ==========================================
  function syncSettings() {
    document.getElementById("dailyTargetInput").value = data.dailyTarget;
    document.getElementById("startingBalanceInput").value = data.startingBalance;
    document.getElementById("maxLossInput").value = data.maxDailyLoss;
  }

  // Set default dates on load
  document.getElementById("historyMonth").value = monthISO();
  document.getElementById("tradeDate").value = todayISO();

  // Set header dates
  document.getElementById("headerDate").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric"
  });

  document.getElementById("todayLabel").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "long", month: "long", day: "numeric"
  }).toUpperCase();

  // Boot the app
  syncSettings();
  renderAll();

})();
