(function () {
  if (window.OPSCostCenterComparisonLoaded) return;
  window.OPSCostCenterComparisonLoaded = true;

  const $ = id => document.getElementById(id);
  let rows = [];

  const company = () =>
    typeof companyId !== "undefined" ? companyId : null;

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

  async function loadReport() {
    if (!company()) return notify("اختر الشركة أولاً");

    const from = $("opsCcCompFrom")?.value || null;
    const to = $("opsCcCompTo")?.value || null;

    if (from && to && from > to) {
      return notify("تاريخ البداية يجب أن يسبق تاريخ النهاية");
    }

    const button = $("opsCcCompRun");
    button.disabled = true;
    button.textContent = "جارٍ التحميل...";

    const { data, error } = await db.rpc(
      "ops_cost_center_comparison",
      {
        p_company_id: company(),
        p_from_date: from,
        p_to_date: to
      }
    );

    button.disabled = false;
    button.textContent = "عرض المقارنة";

    if (error) return notify(error.message);

    rows = data || [];
    renderResults();
  }

  function renderResults() {
    const revenue = rows.reduce((s,r) => s + Number(r.total_revenue || 0),0);
    const expenses = rows.reduce((s,r) => s + Number(r.total_expenses || 0),0);
    const profit = revenue - expenses;
    const profitable = rows.filter(r => Number(r.net_profit) > 0).length;
    const lossCenters = rows.filter(r => Number(r.net_profit) < 0).length;

    $("opsCcCompSummary").innerHTML = `
      <div><small>إجمالي الإيرادات</small><strong>${money(revenue)}</strong></div>
      <div><small>إجمالي المصروفات</small><strong>${money(expenses)}</strong></div>
      <div><small>صافي النتيجة</small><strong>${money(profit)}</strong></div>
      <div><small>مراكز رابحة / خاسرة</small><strong>${profitable} / ${lossCenters}</strong></div>
    `;

    const maxValue = Math.max(
      1,
      ...rows.map(r => Math.max(
        Number(r.total_revenue || 0),
        Number(r.total_expenses || 0)
      ))
    );

    $("opsCcCompRows").innerHTML = rows.map((r,i) => {
      const revenueValue = Number(r.total_revenue || 0);
      const expenseValue = Number(r.total_expenses || 0);
      const net = Number(r.net_profit || 0);
      const revenueWidth = Math.max(0,revenueValue / maxValue * 100);
      const expenseWidth = Math.max(0,expenseValue / maxValue * 100);

      return `
        <tr>
          <td>${i+1}</td>
          <td>${esc(r.cost_center_code)}</td>
          <td>${esc(r.cost_center_name)}</td>
          <td>${money(revenueValue)}</td>
          <td>${money(expenseValue)}</td>
          <td class="${net < 0 ? "ops-cc-comp-loss" : "ops-cc-comp-profit"}">
            ${money(net)}
          </td>
          <td>${Number(r.profit_margin || 0).toFixed(2)}%</td>
          <td>${Number(r.movement_count || 0)}</td>
        </tr>
        <tr class="ops-cc-comp-bars">
          <td colspan="8">
            <div class="ops-cc-comp-barline">
              <span>الإيرادات</span>
              <div><i style="width:${revenueWidth}%"></i></div>
              <b>${money(revenueValue)}</b>
            </div>
            <div class="ops-cc-comp-barline expense">
              <span>المصروفات</span>
              <div><i style="width:${expenseWidth}%"></i></div>
              <b>${money(expenseValue)}</b>
            </div>
          </td>
        </tr>
      `;
    }).join("") || `<tr><td colspan="8">لا توجد مراكز تكلفة</td></tr>`;
  }

  function exportCsv() {
    if (!rows.length) return notify("لا توجد بيانات للتصدير");

    const header = [
      "الترتيب","كود المركز","مركز التكلفة",
      "الإيرادات","المصروفات","صافي الربح أو الخسارة",
      "هامش الربح %","عدد الحركات"
    ];

    const data = rows.map((r,i) => [
      i+1,r.cost_center_code,r.cost_center_name,
      r.total_revenue,r.total_expenses,r.net_profit,
      r.profit_margin,r.movement_count
    ]);

    const csv = "\uFEFF" + [header,...data]
      .map(row => row.map(v =>
        '"' + String(v ?? "").replace(/"/g,'""') + '"'
      ).join(","))
      .join("\r\n");

    const blob = new Blob([csv], {
      type:"text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "مقارنة-مراكز-التكلفة.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function render() {
    const content = $("content");
    if (!content) return;

    content.innerHTML = `
      <div class="ops-cc-comparison">
        <div class="ops-cc-comp-filters">
          <label>من تاريخ
            <input type="date" id="opsCcCompFrom">
          </label>
          <label>إلى تاريخ
            <input type="date" id="opsCcCompTo">
          </label>
          <button id="opsCcCompRun">عرض المقارنة</button>
          <button id="opsCcCompExport" class="secondary">تصدير Excel (CSV)</button>
        </div>

        <div class="ops-cc-comp-summary" id="opsCcCompSummary">
          <div><small>إجمالي الإيرادات</small><strong>0.00</strong></div>
          <div><small>إجمالي المصروفات</small><strong>0.00</strong></div>
          <div><small>صافي النتيجة</small><strong>0.00</strong></div>
          <div><small>مراكز رابحة / خاسرة</small><strong>0 / 0</strong></div>
        </div>

        <div class="ops-cc-comp-panel">
          <h3>ترتيب مراكز التكلفة حسب صافي الربح</h3>
          <div class="ops-cc-comp-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الترتيب</th>
                  <th>الكود</th>
                  <th>مركز التكلفة</th>
                  <th>الإيرادات</th>
                  <th>المصروفات</th>
                  <th>صافي النتيجة</th>
                  <th>هامش الربح</th>
                  <th>الحركات</th>
                </tr>
              </thead>
              <tbody id="opsCcCompRows">
                <tr><td colspan="8">حدد الفترة واضغط عرض المقارنة</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    $("opsCcCompRun").onclick = loadReport;
    $("opsCcCompExport").onclick = exportCsv;
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-cc-comparison-entry="1"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.ccComparisonEntry = "1";
    btn.textContent = "▥ مقارنة مراكز التكلفة";
    nav.appendChild(btn);

    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");

      if ($("pageTitle")) $("pageTitle").textContent = "مقارنة مراكز التكلفة";
      render();
      loadReport();
    }, true);
  }

  const css = document.createElement("style");
  css.textContent = `
    .ops-cc-comparison{display:flex;flex-direction:column;gap:14px}
    .ops-cc-comp-filters,.ops-cc-comp-panel,.ops-cc-comp-summary>div{background:white;border:1px solid #e5e7eb;border-radius:10px;padding:14px}
    .ops-cc-comp-filters{display:flex;align-items:end;gap:12px;flex-wrap:wrap}
    .ops-cc-comp-filters label{display:flex;flex-direction:column;gap:6px;min-width:160px}
    .ops-cc-comparison input{padding:9px;border:1px solid #d7dde5;border-radius:7px}
    .ops-cc-comparison button{padding:9px 14px;border:0;border-radius:7px;background:#174a7e;color:white;cursor:pointer}
    .ops-cc-comparison button.secondary{background:#64748b}
    .ops-cc-comparison button:disabled{opacity:.6;cursor:wait}
    .ops-cc-comp-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
    .ops-cc-comp-summary small{display:block;color:#64748b;margin-bottom:7px}
    .ops-cc-comp-summary strong{font-size:20px}
    .ops-cc-comp-panel h3{margin:0 0 12px}
    .ops-cc-comp-table-wrap{overflow:auto}
    .ops-cc-comparison table{width:100%;border-collapse:collapse;white-space:nowrap}
    .ops-cc-comparison th,.ops-cc-comparison td{padding:9px;text-align:right;border-bottom:1px solid #e5e7eb}
    .ops-cc-comparison th{background:#f8fafc}
    .ops-cc-comp-profit{color:#15803d;font-weight:600}
    .ops-cc-comp-loss{color:#dc2626;font-weight:600}
    .ops-cc-comp-bars td{background:#fafbfc;padding:8px 15px}
    .ops-cc-comp-barline{display:grid;grid-template-columns:90px minmax(80px,1fr) 120px;align-items:center;gap:10px;margin:5px 0;font-size:12px}
    .ops-cc-comp-barline>div{height:9px;background:#e9edf2;border-radius:8px;overflow:hidden}
    .ops-cc-comp-barline i{display:block;height:100%;background:#2878b8;border-radius:8px}
    .ops-cc-comp-barline.expense i{background:#d18a36}
    .ops-cc-comp-barline b{font-weight:500}
    @media(max-width:700px){.ops-cc-comp-summary{grid-template-columns:repeat(2,1fr)}}
  `;
  document.head.appendChild(css);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }
})();
