(() => {
  if (window.OPS_CUSTOMER_SALES_ANALYSIS_LOADED) return;
  window.OPS_CUSTOMER_SALES_ANALYSIS_LOADED = true;

  const $ = id => document.getElementById(id);
  let reportRows = [];

  function getDB() {
    if (typeof db !== "undefined" && db?.rpc) return db;
    if (typeof supabaseClient !== "undefined" && supabaseClient?.rpc) return supabaseClient;
    return window.db || window.supabaseClient || null;
  }

  function getCompany() {
    if (typeof companyId !== "undefined" && companyId) return companyId;
    return window.companyId || window.currentCompanyId || null;
  }

  function dateValue(d) {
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

  function styles() {
    if ($("opsCustomerSalesStyle")) return;
    const s = document.createElement("style");
    s.id = "opsCustomerSalesStyle";
    s.textContent = `
      .csa{direction:rtl;color:#172033}
      .csa-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}
      .csa-head h2{margin:0;font-size:22px}
      .csa-muted{color:#778397;font-size:13px}
      .csa-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .csa input{border:1px solid #dce3ed;border-radius:8px;padding:9px;font:inherit;background:white}
      .csa button{border:0;border-radius:8px;padding:9px 15px;background:#173b68;color:white;cursor:pointer;font:inherit}
      .csa button.secondary{background:#edf2f8;color:#173b68}
      .csa-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:15px}
      .csa-card,.csa-panel{background:white;border:1px solid #e7ecf2;border-radius:12px;padding:15px}
      .csa-card small{display:block;color:#778397;margin-bottom:8px}
      .csa-card strong{font-size:21px;overflow-wrap:anywhere}
      .csa-table-wrap{overflow:auto}
      .csa table{width:100%;border-collapse:collapse;min-width:650px;font-size:13px}
      .csa th,.csa td{padding:11px 10px;text-align:right;border-bottom:1px solid #edf0f4;white-space:nowrap}
      .csa th{background:#f6f8fb;color:#68758b}
      .csa-bar{height:9px;background:#edf1f6;border-radius:20px;overflow:hidden;min-width:100px}
      .csa-bar i{display:block;height:100%;background:#3478bd;border-radius:20px}
      .csa-search{min-width:190px}
      .csa-empty{text-align:center;padding:25px;color:#778397}
      @media(max-width:750px){.csa-kpis{grid-template-columns:1fr}}
    `;
    document.head.appendChild(s);
  }

  function exportCSV() {
    const lines = [
      ["كود العميل","اسم العميل","قيمة المبيعات","النسبة من المبيعات"],
      ...reportRows.map(r => [
        r.party_code,r.party_name,r.sales_amount,r.sales_percentage
      ])
    ];

    const content = "\uFEFF" + lines.map(row =>
      row.map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(",")
    ).join("\r\n");

    const url = URL.createObjectURL(new Blob([content], {
      type:"text/csv;charset=utf-8"
    }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "تحليل-مبيعات-العملاء.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function makeRows(rows,max) {
    if (!rows.length) {
      return `<tr><td colspan="5" class="csa-empty">لا توجد مبيعات مسجلة خلال الفترة</td></tr>`;
    }

    return rows.map(r => `
      <tr>
        <td>${esc(r.party_code || "—")}</td>
        <td>${esc(r.party_name)}</td>
        <td><b>${money(r.sales_amount)}</b></td>
        <td>${money(r.sales_percentage)}%</td>
        <td><div class="csa-bar"><i style="width:${Math.max(0,Math.min(100,Number(r.sales_amount)/max*100))}%"></i></div></td>
      </tr>
    `).join("");
  }

  function draw(rows) {
    reportRows = rows || [];
    const total = reportRows.reduce((s,r) => s + Number(r.sales_amount || 0), 0);
    const count = reportRows.length;
    const max = Math.max(1,...reportRows.map(r => Number(r.sales_amount || 0)));

    $("csaResult").innerHTML = `
      <div class="csa-kpis">
        <div class="csa-card"><small>إجمالي المبيعات</small><strong>${money(total)}</strong></div>
        <div class="csa-card"><small>عدد العملاء المسجلين في التقرير</small><strong>${count.toLocaleString("ar-EG")}</strong></div>
        <div class="csa-card"><small>متوسط المبيعات لكل طرف</small><strong>${money(count ? total/count : 0)}</strong></div>
      </div>

      <div class="csa-panel">
        <div class="csa-tools" style="justify-content:space-between;margin-bottom:14px">
          <h3 style="margin:0">ترتيب العملاء حسب المبيعات</h3>
          <input id="csaSearch" class="csa-search" placeholder="ابحث بكود أو اسم العميل">
        </div>
        <div class="csa-table-wrap">
          <table>
            <thead>
              <tr>
                <th>كود العميل</th><th>اسم العميل</th>
                <th>قيمة المبيعات</th><th>النسبة</th><th>التوزيع</th>
              </tr>
            </thead>
            <tbody id="csaRows">${makeRows(reportRows,max)}</tbody>
            <tfoot>
              <tr style="font-weight:bold;background:#f6f8fb">
                <td colspan="2">الإجمالي</td><td>${money(total)}</td>
                <td>${count ? "100%" : "0%"}</td><td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;

    $("csaSearch").oninput = () => {
      const q = $("csaSearch").value.trim().toLowerCase();
      const filtered = reportRows.filter(r =>
        String(r.party_code || "").toLowerCase().includes(q) ||
        String(r.party_name || "").toLowerCase().includes(q)
      );
      $("csaRows").innerHTML = makeRows(filtered,max);
    };

    $("csaExport").disabled = !reportRows.length;
    $("csaExport").onclick = exportCSV;
  }

  async function load() {
    const dbClient = getDB();
    const cid = getCompany();
    const from = $("csaFrom").value;
    const to = $("csaTo").value;

    if (!dbClient?.rpc || !cid) {
      $("csaResult").innerHTML = `<div class="csa-empty">يجب اختيار الشركة والتأكد من اتصال قاعدة البيانات.</div>`;
      return;
    }

    if (!from || !to || from > to) {
      alert("حدد فترة زمنية صحيحة.");
      return;
    }

    $("csaResult").innerHTML = `<div class="csa-empty">جاري تحميل تحليل المبيعات...</div>`;

    const {data,error} = await dbClient.rpc("ops_customer_sales_analysis", {
      p_company_id:cid,
      p_from_date:from,
      p_to_date:to
    });

    if (error) {
      $("csaResult").innerHTML = `
        <div class="csa-panel">
          <b>تعذر تحميل التقرير</b>
          <p class="csa-muted">${esc(error.message)}</p>
        </div>`;
      return;
    }

    draw(data || []);
  }

  function open() {
    document.querySelectorAll("#nav button").forEach(b => b.classList.remove("active"));
    window.activeTab = "customer_sales_analysis";
    if ($("pageTitle")) $("pageTitle").textContent = "تحليل مبيعات العملاء";
    styles();

    const today = new Date();
    const first = new Date(today.getFullYear(),0,1);

    $("content").innerHTML = `
      <div class="csa">
        <div class="csa-head">
          <div>
            <h2>تحليل إيرادات المبيعات حسب العملاء</h2>
            <div class="csa-muted">ترتيب العملاء حسب قيمة المبيعات خلال الفترة</div>
          </div>
          <div class="csa-tools">
            <label>من</label>
            <input type="date" id="csaFrom" value="${dateValue(first)}">
            <label>إلى</label>
            <input type="date" id="csaTo" value="${dateValue(today)}">
            <button id="csaLoad">عرض التقرير</button>
            <button id="csaExport" class="secondary" disabled>تصدير CSV</button>
          </div>
        </div>
        <div id="csaResult"></div>
      </div>`;

    $("csaLoad").onclick = load;
    load();
  }

  function install() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-csa-entry="1"]')) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.csaEntry = "1";
    b.textContent = "▤ تحليل مبيعات العملاء";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);

    b.addEventListener("click",e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    },true);
  }

  window.opsOpenCustomerSalesAnalysis = open;
  install();
  document.addEventListener("DOMContentLoaded",install);
})();