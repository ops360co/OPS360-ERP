(function () {
  if (window.OPSPartyAgingLoaded) return;
  window.OPSPartyAgingLoaded = true;

  const $ = id => document.getElementById(id);
  let rows = [];

  function cid() {
    return typeof companyId !== "undefined" ? companyId : null;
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

  function notify(msg) {
    if (typeof toast === "function") toast(msg);
    else alert(msg);
  }

  async function loadReport() {
    if (!cid()) return notify("اختر الشركة أولاً");

    const date = $("paDate").value;
    if (!date) return notify("حدد تاريخ التقرير");

    const btn = $("paRun");
    btn.disabled = true;
    btn.textContent = "جارٍ إعداد التقرير...";

    const {data,error} = await db.rpc("ops_party_aging_report", {
      p_company_id:cid(),
      p_as_of_date:date
    });

    btn.disabled = false;
    btn.textContent = "عرض التقرير";

    if (error) return notify(error.message);

    rows = data || [];
    renderRows();
  }

  function renderRows() {
    const filter = $("paType").value;
    const filtered = rows.filter(r =>
      filter === "all" || r.account_type === filter
    );

    const sum = key => filtered.reduce(
      (total,r) => total + Number(r[key] || 0),0
    );

    $("paSummary").innerHTML = `
      <div><small>إجمالي المستحق</small><strong>${money(sum("total_due"))}</strong></div>
      <div><small>غير مستحق / اليوم</small><strong>${money(sum("current_amount"))}</strong></div>
      <div><small>متأخر حتى 30 يوم</small><strong>${money(sum("days_1_30"))}</strong></div>
      <div><small>متأخر 31–60 يوم</small><strong>${money(sum("days_31_60"))}</strong></div>
      <div><small>متأخر 61–90 يوم</small><strong>${money(sum("days_61_90"))}</strong></div>
      <div><small>أكثر من 90 يوم</small><strong>${money(sum("over_90"))}</strong></div>
    `;

    $("paRows").innerHTML = filtered.map(r => `
      <tr>
        <td>${esc(r.party_code || "")}</td>
        <td>${esc(r.party_name)}</td>
        <td>${r.account_type === "customer" ? "عميل" : "مورد"}</td>
        <td>${money(r.current_amount)}</td>
        <td>${money(r.days_1_30)}</td>
        <td>${money(r.days_31_60)}</td>
        <td>${money(r.days_61_90)}</td>
        <td>${money(r.over_90)}</td>
        <td><strong>${money(r.total_due)}</strong></td>
      </tr>
    `).join("") || `<tr><td colspan="9">لا توجد أرصدة مستحقة</td></tr>`;

    $("paCount").textContent = filtered.length;
  }

  function exportCsv() {
    const filter = $("paType").value;
    const filtered = rows.filter(r =>
      filter === "all" || r.account_type === filter
    );

    if (!filtered.length) return notify("لا توجد بيانات للتصدير");

    const header = [
      "كود الطرف","اسم الطرف","النوع","غير مستحق",
      "1-30 يوم","31-60 يوم","61-90 يوم","أكثر من 90 يوم",
      "إجمالي المستحق"
    ];

    const data = filtered.map(r => [
      r.party_code,r.party_name,
      r.account_type === "customer" ? "عميل" : "مورد",
      r.current_amount,r.days_1_30,r.days_31_60,
      r.days_61_90,r.over_90,r.total_due
    ]);

    const csv = "\uFEFF" + [header,...data].map(row =>
      row.map(v => '"' + String(v ?? "").replace(/"/g,'""') + '"').join(",")
    ).join("\r\n");

    const blob = new Blob([csv],{type:"text/csv;charset=utf-8;"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "أعمار-ديون-العملاء-والموردين.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function render() {
    $("content").innerHTML = `
      <div class="pa-page">
        <section class="pa-panel">
          <h3>تقرير أعمار الديون</h3>
          <div class="pa-filters">
            <label>حتى تاريخ
              <input type="date" id="paDate" value="${new Date().toISOString().slice(0,10)}">
            </label>
            <label>نوع الطرف
              <select id="paType">
                <option value="all">العملاء والموردون</option>
                <option value="customer">العملاء</option>
                <option value="supplier">الموردون</option>
              </select>
            </label>
            <button id="paRun">عرض التقرير</button>
            <button id="paExport" class="secondary">تصدير CSV</button>
          </div>
        </section>

        <section class="pa-summary" id="paSummary">
          <div><small>إجمالي المستحق</small><strong>0.00</strong></div>
          <div><small>غير مستحق / اليوم</small><strong>0.00</strong></div>
          <div><small>متأخر حتى 30 يوم</small><strong>0.00</strong></div>
          <div><small>متأخر 31–60 يوم</small><strong>0.00</strong></div>
          <div><small>متأخر 61–90 يوم</small><strong>0.00</strong></div>
          <div><small>أكثر من 90 يوم</small><strong>0.00</strong></div>
        </section>

        <section class="pa-panel">
          <div class="pa-table-head">
            <h3>تفاصيل الأرصدة</h3>
            <span>عدد السجلات: <b id="paCount">0</b></span>
          </div>
          <div class="pa-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الكود</th><th>اسم الطرف</th><th>النوع</th>
                  <th>غير مستحق</th><th>1–30</th><th>31–60</th>
                  <th>61–90</th><th>أكثر من 90</th><th>الإجمالي</th>
                </tr>
              </thead>
              <tbody id="paRows">
                <tr><td colspan="9">حدد التاريخ واضغط عرض التقرير</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    $("paRun").onclick = loadReport;
    $("paExport").onclick = exportCsv;
    $("paType").onchange = renderRows;
  }

  function openPage() {
    if (!cid()) return notify("اختر الشركة أولاً");
    if ($("pageTitle")) $("pageTitle").textContent = "أعمار ديون العملاء والموردين";
    render();
    loadReport();
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-party-aging-entry="1"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.partyAgingEntry = "1";
    btn.textContent = "▤ أعمار ديون العملاء والموردين";
    nav.appendChild(btn);

    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      nav.querySelectorAll("button").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");
      openPage();
    }, true);
  }

  const css = document.createElement("style");
  css.textContent = `
    .pa-page{display:flex;flex-direction:column;gap:14px}
    .pa-panel,.pa-summary>div{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:14px}
    .pa-panel h3{margin:0 0 13px}
    .pa-filters{display:flex;align-items:end;gap:12px;flex-wrap:wrap}
    .pa-filters label{display:flex;flex-direction:column;gap:6px;min-width:170px}
    .pa-filters input,.pa-filters select{padding:9px;border:1px solid #d6dce5;border-radius:7px}
    .pa-page button{padding:9px 14px;border:0;border-radius:7px;background:#174a7e;color:white;cursor:pointer}
    .pa-page button.secondary{background:#64748b}
    .pa-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
    .pa-summary small{display:block;color:#64748b;margin-bottom:7px}
    .pa-summary strong{font-size:18px}
    .pa-table-head{display:flex;justify-content:space-between;align-items:center}
    .pa-table-wrap{overflow:auto}
    .pa-page table{width:100%;border-collapse:collapse;white-space:nowrap}
    .pa-page th,.pa-page td{padding:9px;text-align:right;border-bottom:1px solid #e5e7eb}
    .pa-page th{background:#f8fafc}
    @media(max-width:750px){.pa-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}
  `;
  document.head.appendChild(css);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",addNavigation);
  } else {
    addNavigation();
  }
})();
