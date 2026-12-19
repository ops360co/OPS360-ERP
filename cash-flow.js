(function () {
  if (window.OPSCashFlowLoaded) return;
  window.OPSCashFlowLoaded = true;

  const $ = id => document.getElementById(id);
  let report = [];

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

    const from = $("opsCashFrom").value || null;
    const to = $("opsCashTo").value || null;

    if (from && to && from > to) {
      return notify("تاريخ البداية أكبر من تاريخ النهاية");
    }

    const btn = $("opsCashRun");
    btn.disabled = true;
    btn.textContent = "جارٍ إعداد التقرير...";

    const {data,error} = await db.rpc("ops_cash_flow_report", {
      p_company_id:cid(),
      p_from_date:from,
      p_to_date:to
    });

    btn.disabled = false;
    btn.textContent = "عرض التقرير";

    if (error) return notify(error.message);

    report = data || [];
    renderReport();
  }

  function renderReport() {
    const first = report[0] || {};
    const opening = Number(first.opening_cash || 0);
    const closing = Number(first.closing_cash || 0);

    const inflows = report.reduce(
      (s,r) => s + Number(r.cash_inflows || 0),0
    );
    const outflows = report.reduce(
      (s,r) => s + Number(r.cash_outflows || 0),0
    );
    const net = inflows - outflows;

    $("opsCashSummary").innerHTML = `
      <div><small>رصيد أول الفترة</small><strong>${money(opening)}</strong></div>
      <div><small>إجمالي المقبوضات</small><strong>${money(inflows)}</strong></div>
      <div><small>إجمالي المدفوعات</small><strong>${money(outflows)}</strong></div>
      <div><small>صافي التدفق</small><strong class="${net < 0 ? "ops-cash-negative" : ""}">${money(net)}</strong></div>
      <div><small>رصيد آخر الفترة</small><strong>${money(closing)}</strong></div>
    `;

    $("opsCashRows").innerHTML = report.map(r => `
      <tr>
        <td>${esc(r.flow_category)}</td>
        <td>${money(r.cash_inflows)}</td>
        <td>${money(r.cash_outflows)}</td>
        <td class="${Number(r.net_cash_flow) < 0 ? "ops-cash-negative" : "ops-cash-positive"}">
          ${money(r.net_cash_flow)}
        </td>
      </tr>
    `).join("") || `<tr><td colspan="4">لا توجد بيانات</td></tr>`;

    $("opsCashFooter").innerHTML = `
      <tr>
        <th>الإجمالي</th>
        <th>${money(inflows)}</th>
        <th>${money(outflows)}</th>
        <th>${money(net)}</th>
      </tr>
    `;

    $("opsCashClosing").textContent = money(closing);
  }

  function exportCsv() {
    if (!report.length) return notify("اعرض التقرير أولاً");

    const first = report[0];
    const rows = [
      ["البند","القيمة"],
      ["رصيد أول الفترة",first.opening_cash],
      ["التصنيف","المقبوضات","المدفوعات","صافي التدفق"],
      ...report.map(r => [
        r.flow_category,r.cash_inflows,r.cash_outflows,r.net_cash_flow
      ]),
      ["رصيد آخر الفترة",first.closing_cash]
    ];

    const csv = "\uFEFF" + rows.map(r =>
      r.map(v => '"' + String(v ?? "").replace(/"/g,'""') + '"').join(",")
    ).join("\r\n");

    const blob = new Blob([csv],{type:"text/csv;charset=utf-8;"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "تقرير-التدفقات-النقدية.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function render() {
    $("content").innerHTML = `
      <div class="ops-cash-page">
        <section class="ops-cash-panel">
          <h3>تقرير التدفقات النقدية</h3>
          <div class="ops-cash-filters">
            <label>من تاريخ<input id="opsCashFrom" type="date"></label>
            <label>إلى تاريخ<input id="opsCashTo" type="date"></label>
            <button id="opsCashRun">عرض التقرير</button>
            <button id="opsCashExport" class="secondary">تصدير CSV</button>
          </div>
        </section>

        <section class="ops-cash-summary" id="opsCashSummary">
          <div><small>رصيد أول الفترة</small><strong>0.00</strong></div>
          <div><small>إجمالي المقبوضات</small><strong>0.00</strong></div>
          <div><small>إجمالي المدفوعات</small><strong>0.00</strong></div>
          <div><small>صافي التدفق</small><strong>0.00</strong></div>
          <div><small>رصيد آخر الفترة</small><strong>0.00</strong></div>
        </section>

        <section class="ops-cash-panel">
          <h3>تحليل التدفقات حسب النشاط</h3>
          <div class="ops-cash-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>نوع النشاط</th>
                  <th>المقبوضات</th>
                  <th>المدفوعات</th>
                  <th>صافي التدفق</th>
                </tr>
              </thead>
              <tbody id="opsCashRows">
                <tr><td colspan="4">حدد الفترة واضغط عرض التقرير</td></tr>
              </tbody>
              <tfoot id="opsCashFooter"></tfoot>
            </table>
          </div>
        </section>

        <section class="ops-cash-panel ops-cash-closing">
          <span>رصيد الخزينة في نهاية الفترة</span>
          <strong id="opsCashClosing">0.00</strong>
        </section>
      </div>
    `;

    $("opsCashRun").onclick = loadReport;
    $("opsCashExport").onclick = exportCsv;
  }

  function openPage() {
    if (!cid()) return notify("اختر الشركة أولاً");
    if ($("pageTitle")) $("pageTitle").textContent = "التدفقات النقدية";
    render();
    loadReport();
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-cash-flow-entry="1"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.cashFlowEntry = "1";
    btn.textContent = "▤ التدفقات النقدية";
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
    .ops-cash-page{display:flex;flex-direction:column;gap:14px}
    .ops-cash-panel{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:15px}
    .ops-cash-panel h3{margin:0 0 14px}
    .ops-cash-filters{display:flex;align-items:end;gap:12px;flex-wrap:wrap}
    .ops-cash-filters label{display:flex;flex-direction:column;gap:6px;min-width:160px}
    .ops-cash-filters input{padding:9px;border:1px solid #d6dce5;border-radius:7px}
    .ops-cash-page button{padding:9px 14px;border:0;border-radius:7px;background:#174a7e;color:white;cursor:pointer}
    .ops-cash-page button.secondary{background:#64748b}
    .ops-cash-summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}
    .ops-cash-summary>div{background:#fff;border:1px solid #e5e7eb;border-radius:9px;padding:13px}
    .ops-cash-summary small{display:block;color:#64748b;margin-bottom:7px}
    .ops-cash-summary strong{font-size:18px}
    .ops-cash-table-wrap{overflow:auto}
    .ops-cash-page table{width:100%;border-collapse:collapse;white-space:nowrap}
    .ops-cash-page th,.ops-cash-page td{padding:10px;text-align:right;border-bottom:1px solid #e5e7eb}
    .ops-cash-page th{background:#f8fafc}
    .ops-cash-page tfoot th{background:#eef3f8}
    .ops-cash-positive{color:#15803d;font-weight:600}
    .ops-cash-negative{color:#dc2626;font-weight:600}
    .ops-cash-closing{display:flex;justify-content:space-between;align-items:center}
    .ops-cash-closing strong{font-size:24px}
    @media(max-width:900px){.ops-cash-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}
  `;
  document.head.appendChild(css);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",addNavigation);
  } else {
    addNavigation();
  }
})();
