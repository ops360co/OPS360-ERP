(function () {
  if (window.OPSCostCenterReportsLoaded) return;
  window.OPSCostCenterReportsLoaded = true;

  const $ = id => document.getElementById(id);
  let rows = [];

  function company() {
    return typeof companyId !== "undefined" ? companyId : null;
  }

  function notify(message) {
    if (typeof toast === "function") toast(message);
    else alert(message);
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  function money(v) {
    return Number(v || 0).toLocaleString("ar-EG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function render() {
    const content = $("content");
    if (!content) return;

    const revenue = rows.reduce((s,r) => s + Number(r.total_revenue || 0), 0);
    const expenses = rows.reduce((s,r) => s + Number(r.total_expenses || 0), 0);
    const net = revenue - expenses;

    content.innerHTML = `
      <div class="ops-cc-report">
        <div class="ops-cc-report-filters">
          <label>من تاريخ
            <input id="opsCcFrom" type="date">
          </label>
          <label>إلى تاريخ
            <input id="opsCcTo" type="date">
          </label>
          <button id="opsCcRun">عرض التقرير</button>
        </div>

        <div class="ops-cc-report-cards">
          <div><small>إجمالي الإيرادات</small><strong>${money(revenue)}</strong></div>
          <div><small>إجمالي المصروفات</small><strong>${money(expenses)}</strong></div>
          <div><small>صافي النتيجة</small><strong>${money(net)}</strong></div>
        </div>

        <div class="ops-cc-report-panel">
          <h3>نتائج مراكز التكلفة</h3>
          <div class="ops-cc-report-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>كود المركز</th>
                  <th>مركز التكلفة</th>
                  <th>الإيرادات</th>
                  <th>المصروفات</th>
                  <th>صافي الربح / الخسارة</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(r => {
                  const n = Number(r.net_profit || 0);
                  return `<tr>
                    <td>${esc(r.cost_center_code)}</td>
                    <td>${esc(r.cost_center_name)}</td>
                    <td>${money(r.total_revenue)}</td>
                    <td>${money(r.total_expenses)}</td>
                    <td class="${n < 0 ? "ops-cc-negative" : "ops-cc-positive"}">${money(n)}</td>
                  </tr>`;
                }).join("") || `<tr><td colspan="5">لا توجد مراكز تكلفة مسجلة</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    $("opsCcRun").onclick = loadReport;
  }

  async function loadReport() {
    if (!company()) return notify("اختر الشركة أولاً");

    const from = $("opsCcFrom")?.value || null;
    const to = $("opsCcTo")?.value || null;

    if (from && to && from > to) {
      return notify("تاريخ البداية يجب أن يسبق تاريخ النهاية");
    }

    const { data, error } = await db.rpc(
      "ops_cost_center_profit_report",
      {
        p_company_id: company(),
        p_from_date: from,
        p_to_date: to
      }
    );

    if (error) return notify(error.message);

    rows = data || [];
    render();
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-cost-center-report-entry="1"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.costCenterReportEntry = "1";
    btn.textContent = "▤ تقرير مراكز التكلفة";
    nav.appendChild(btn);

    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");

      if ($("pageTitle")) $("pageTitle").textContent = "تقرير مراكز التكلفة";
      loadReport();
    }, true);
  }

  const css = document.createElement("style");
  css.textContent = `
    .ops-cc-report{display:flex;flex-direction:column;gap:14px}
    .ops-cc-report-filters{display:flex;align-items:end;gap:12px;flex-wrap:wrap;background:white;padding:14px;border:1px solid #e5e7eb;border-radius:10px}
    .ops-cc-report-filters label{display:flex;flex-direction:column;gap:6px;font-size:13px}
    .ops-cc-report-filters input{padding:9px;border:1px solid #d7dde5;border-radius:7px}
    .ops-cc-report button{padding:9px 15px;border:0;border-radius:7px;background:#174a7e;color:white;cursor:pointer}
    .ops-cc-report-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
    .ops-cc-report-cards>div,.ops-cc-report-panel{background:white;border:1px solid #e5e7eb;border-radius:10px;padding:14px}
    .ops-cc-report-cards small{display:block;color:#64748b;margin-bottom:8px}
    .ops-cc-report-cards strong{font-size:22px}
    .ops-cc-report-panel h3{margin:0 0 12px}
    .ops-cc-report-table-wrap{overflow:auto}
    .ops-cc-report table{width:100%;border-collapse:collapse;white-space:nowrap}
    .ops-cc-report th,.ops-cc-report td{padding:10px;text-align:right;border-bottom:1px solid #e5e7eb}
    .ops-cc-report th{background:#f8fafc}
    .ops-cc-positive{color:#15803d;font-weight:600}
    .ops-cc-negative{color:#dc2626;font-weight:600}
    @media(max-width:650px){.ops-cc-report-cards{grid-template-columns:1fr}}
  `;
  document.head.appendChild(css);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }
})();
