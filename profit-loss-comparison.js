(() => {
  if (window.OPS_PL_COMPARISON_LOADED) return;
  window.OPS_PL_COMPARISON_LOADED = true;

  const $ = id => document.getElementById(id);

  function getDB() {
    if (typeof db !== "undefined" && db?.rpc) return db;
    if (typeof supabaseClient !== "undefined" && supabaseClient?.rpc) return supabaseClient;
    return window.db || window.supabaseClient || null;
  }

  function getCompany() {
    if (typeof companyId !== "undefined" && companyId) return companyId;
    return window.companyId || window.currentCompanyId || null;
  }

  function localDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }

  function money(v) {
    return Number(v || 0).toLocaleString("ar-EG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  function addStyles() {
    if ($("opsPLComparisonStyles")) return;
    const s = document.createElement("style");
    s.id = "opsPLComparisonStyles";
    s.textContent = `
      .plc{direction:rtl;color:#172033}
      .plc-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}
      .plc-head h2{margin:0;font-size:22px}
      .plc-muted{font-size:13px;color:#778397}
      .plc-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .plc input{border:1px solid #dce3ed;border-radius:8px;padding:9px;font:inherit}
      .plc button{border:0;border-radius:8px;padding:9px 15px;background:#173b68;color:white;cursor:pointer;font:inherit}
      .plc button.secondary{background:#edf2f8;color:#173b68}
      .plc-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:15px}
      .plc-card,.plc-panel{background:white;border:1px solid #e7ecf2;border-radius:12px;padding:15px}
      .plc-card small{display:block;color:#778397;margin-bottom:8px}
      .plc-card strong{font-size:21px;overflow-wrap:anywhere}
      .plc-table-wrap{overflow:auto}
      .plc table{width:100%;border-collapse:collapse;min-width:600px;font-size:13px}
      .plc th,.plc td{padding:11px 10px;text-align:right;border-bottom:1px solid #edf0f4;white-space:nowrap}
      .plc th{background:#f6f8fb;color:#68758b}
      .plc .profit{color:#16804a}
      .plc .loss{color:#c04444}
      .plc-bars{display:grid;gap:14px}
      .plc-bar-row{display:grid;grid-template-columns:95px 1fr 105px;gap:10px;align-items:center;font-size:13px}
      .plc-bar{height:12px;background:#edf1f6;border-radius:20px;overflow:hidden}
      .plc-bar i{display:block;height:100%;background:#3478bd;border-radius:20px}
      .plc-empty{text-align:center;padding:25px;color:#778397}
      @media(max-width:800px){.plc-kpis{grid-template-columns:1fr}}
    `;
    document.head.appendChild(s);
  }

  function exportCSV(rows) {
    const lines = [
      ["الشهر","الإيرادات","المصروفات","صافي الربح"],
      ...rows.map(r => [r.period_start,r.revenue,r.expenses,r.net_profit])
    ];
    const csv = "\uFEFF" + lines.map(row =>
      row.map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(",")
    ).join("\r\n");

    const url = URL.createObjectURL(new Blob([csv], {
      type:"text/csv;charset=utf-8"
    }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "تقرير-الأرباح-والخسائر.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function render(rows) {
    const revenue = rows.reduce((s,r) => s + Number(r.revenue || 0), 0);
    const expenses = rows.reduce((s,r) => s + Number(r.expenses || 0), 0);
    const profit = revenue - expenses;
    const max = Math.max(1, ...rows.flatMap(r => [
      Number(r.revenue || 0), Number(r.expenses || 0)
    ]));

    const monthName = value => {
      const d = new Date(value + "T12:00:00");
      return d.toLocaleDateString("ar-EG",{month:"long",year:"numeric"});
    };

    $("plcResult").innerHTML = `
      <div class="plc-kpis">
        <div class="plc-card">
          <small>إجمالي الإيرادات</small>
          <strong>${money(revenue)}</strong>
        </div>
        <div class="plc-card">
          <small>إجمالي المصروفات</small>
          <strong>${money(expenses)}</strong>
        </div>
        <div class="plc-card">
          <small>صافي الربح / الخسارة</small>
          <strong class="${profit >= 0 ? "profit" : "loss"}">${money(profit)}</strong>
        </div>
      </div>

      <div class="plc-panel" style="margin-bottom:14px">
        <h3 style="margin-top:0">مقارنة الإيرادات والمصروفات شهريًا</h3>
        <div class="plc-bars">
          ${rows.map(r => `
            <div>
              <b>${esc(monthName(r.period_start))}</b>
              <div class="plc-bar-row" style="margin-top:8px">
                <span>الإيرادات</span>
                <div class="plc-bar"><i style="width:${Math.min(100,Number(r.revenue||0)/max*100)}%"></i></div>
                <b>${money(r.revenue)}</b>
              </div>
              <div class="plc-bar-row" style="margin-top:7px">
                <span>المصروفات</span>
                <div class="plc-bar"><i style="width:${Math.min(100,Number(r.expenses||0)/max*100)}%;background:#d28a42"></i></div>
                <b>${money(r.expenses)}</b>
              </div>
            </div>
          `).join("")}
        </div>
      </div>

      <div class="plc-panel">
        <h3 style="margin-top:0">تفاصيل الأرباح والخسائر</h3>
        <div class="plc-table-wrap">
          <table>
            <thead>
              <tr><th>الفترة</th><th>الإيرادات</th><th>المصروفات</th><th>صافي الربح / الخسارة</th></tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td>${esc(monthName(r.period_start))}</td>
                  <td>${money(r.revenue)}</td>
                  <td>${money(r.expenses)}</td>
                  <td class="${Number(r.net_profit)>=0 ? "profit" : "loss"}"><b>${money(r.net_profit)}</b></td>
                </tr>
              `).join("")}
              <tr style="font-weight:bold;background:#f6f8fb">
                <td>الإجمالي</td><td>${money(revenue)}</td>
                <td>${money(expenses)}</td>
                <td class="${profit>=0 ? "profit" : "loss"}">${money(profit)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    $("plcExport").disabled = !rows.length;
    $("plcExport").onclick = () => exportCSV(rows);
  }

  async function load() {
    const dbClient = getDB();
    const cid = getCompany();
    const from = $("plcFrom").value;
    const to = $("plcTo").value;

    if (!dbClient?.rpc || !cid) {
      $("plcResult").innerHTML = `<div class="plc-empty">يجب اختيار الشركة والتأكد من اتصال قاعدة البيانات.</div>`;
      return;
    }
    if (!from || !to || from > to) {
      alert("حدد فترة زمنية صحيحة.");
      return;
    }

    $("plcResult").innerHTML = `<div class="plc-empty">جاري إعداد التقرير...</div>`;

    const {data,error} = await dbClient.rpc("ops_profit_loss_comparison", {
      p_company_id:cid,
      p_from_date:from,
      p_to_date:to
    });

    if (error) {
      $("plcResult").innerHTML = `
        <div class="plc-panel">
          <b>تعذر تحميل التقرير</b>
          <p class="plc-muted">${esc(error.message)}</p>
        </div>`;
      return;
    }
    render(data || []);
  }

  function open() {
    document.querySelectorAll("#nav button").forEach(b => b.classList.remove("active"));
    window.activeTab = "profit_loss_comparison";
    if ($("pageTitle")) $("pageTitle").textContent = "مقارنة الأرباح والخسائر";
    addStyles();

    const today = new Date();
    const first = new Date(today.getFullYear(),0,1);

    $("content").innerHTML = `
      <div class="plc">
        <div class="plc-head">
          <div>
            <h2>تقرير الأرباح والخسائر المقارن</h2>
            <div class="plc-muted">مقارنة شهرية للإيرادات والمصروفات وصافي نتيجة النشاط</div>
          </div>
          <div class="plc-tools">
            <label>من</label>
            <input type="date" id="plcFrom" value="${localDate(first)}">
            <label>إلى</label>
            <input type="date" id="plcTo" value="${localDate(today)}">
            <button id="plcLoad">عرض التقرير</button>
            <button id="plcExport" class="secondary" disabled>تصدير CSV</button>
          </div>
        </div>
        <div id="plcResult"></div>
      </div>`;

    $("plcLoad").onclick = load;
    load();
  }

  function install() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-plc-entry="1"]')) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.plcEntry = "1";
    b.textContent = "▤ مقارنة الأرباح والخسائر";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);

    b.addEventListener("click",e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    },true);
  }

  window.opsOpenProfitLossComparison = open;
  install();
  document.addEventListener("DOMContentLoaded",install);
})();