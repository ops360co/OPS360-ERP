(function () {
  if (window.OPSCostCenterLedgerLoaded) return;
  window.OPSCostCenterLedgerLoaded = true;

  const $ = id => document.getElementById(id);
  let centers = [];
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

  async function loadCenters() {
    const { data, error } = await db
      .from("cost_centers")
      .select("id,code,name")
      .eq("company_id", company())
      .eq("is_active", true)
      .order("code");

    if (error) return notify(error.message);

    centers = data || [];
    render();
  }

  function render() {
    const content = $("content");
    if (!content) return;

    content.innerHTML = `
      <div class="ops-cc-ledger">
        <div class="ops-cc-ledger-filters">
          <label>مركز التكلفة
            <select id="opsCcLedgerCenter">
              <option value="">اختر مركز التكلفة</option>
              ${centers.map(c => `
                <option value="${c.id}">
                  ${esc(c.code)} - ${esc(c.name)}
                </option>
              `).join("")}
            </select>
          </label>

          <label>من تاريخ
            <input type="date" id="opsCcLedgerFrom">
          </label>

          <label>إلى تاريخ
            <input type="date" id="opsCcLedgerTo">
          </label>

          <button id="opsCcLedgerRun">عرض الكشف</button>
        </div>

        <div class="ops-cc-ledger-summary" id="opsCcLedgerSummary">
          اختر مركز التكلفة والفترة لعرض الحركة.
        </div>

        <div class="ops-cc-ledger-panel">
          <div class="ops-cc-ledger-title">
            <h3>تفاصيل حركة مركز التكلفة</h3>
            <button id="opsCcLedgerPrint">طباعة الكشف</button>
          </div>

          <div class="ops-cc-ledger-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>رقم القيد</th>
                  <th>كود الحساب</th>
                  <th>الحساب</th>
                  <th>البيان</th>
                  <th>مدين</th>
                  <th>دائن</th>
                  <th>الرصيد</th>
                </tr>
              </thead>
              <tbody id="opsCcLedgerRows">
                <tr><td colspan="8">لا توجد بيانات معروضة</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    $("opsCcLedgerRun").onclick = loadReport;
    $("opsCcLedgerPrint").onclick = () => window.print();
  }

  async function loadReport() {
    const centerId = $("opsCcLedgerCenter").value;
    const from = $("opsCcLedgerFrom").value || null;
    const to = $("opsCcLedgerTo").value || null;

    if (!centerId) return notify("اختر مركز التكلفة");
    if (from && to && from > to) return notify("الفترة الزمنية غير صحيحة");

    const button = $("opsCcLedgerRun");
    button.disabled = true;
    button.textContent = "جارٍ التحميل...";

    const { data, error } = await db.rpc("ops_cost_center_ledger", {
      p_company_id: company(),
      p_cost_center_id: centerId,
      p_from_date: from,
      p_to_date: to
    });

    button.disabled = false;
    button.textContent = "عرض الكشف";

    if (error) return notify(error.message);

    rows = data || [];
    drawRows();
  }

  function drawRows() {
    const tbody = $("opsCcLedgerRows");

    tbody.innerHTML = rows.map(r => `
      <tr>
        <td>${esc(r.entry_date)}</td>
        <td>${esc(r.entry_number)}</td>
        <td>${esc(r.account_code)}</td>
        <td>${esc(r.account_name)}</td>
        <td>${esc(r.description)}</td>
        <td>${money(r.debit)}</td>
        <td>${money(r.credit)}</td>
        <td>${money(r.running_balance)}</td>
      </tr>
    `).join("") || `<tr><td colspan="8">لا توجد حركات خلال الفترة</td></tr>`;

    const debit = rows.reduce((s,r) => s + Number(r.debit || 0),0);
    const credit = rows.reduce((s,r) => s + Number(r.credit || 0),0);

    $("opsCcLedgerSummary").innerHTML = `
      <div><small>عدد الحركات</small><strong>${rows.length}</strong></div>
      <div><small>إجمالي المدين</small><strong>${money(debit)}</strong></div>
      <div><small>إجمالي الدائن</small><strong>${money(credit)}</strong></div>
      <div><small>صافي الحركة</small><strong>${money(debit-credit)}</strong></div>
    `;
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-cc-ledger-entry="1"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.ccLedgerEntry = "1";
    btn.textContent = "▤ كشف حركة مركز التكلفة";
    nav.appendChild(btn);

    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");

      if ($("pageTitle")) $("pageTitle").textContent = "كشف حركة مركز التكلفة";
      loadCenters();
    }, true);
  }

  const css = document.createElement("style");
  css.textContent = `
    .ops-cc-ledger{display:flex;flex-direction:column;gap:14px}
    .ops-cc-ledger-filters,.ops-cc-ledger-panel,.ops-cc-ledger-summary{background:white;border:1px solid #e5e7eb;border-radius:10px;padding:14px}
    .ops-cc-ledger-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap}
    .ops-cc-ledger-filters label{display:flex;flex-direction:column;gap:6px;min-width:160px}
    .ops-cc-ledger input,.ops-cc-ledger select{padding:9px;border:1px solid #d7dde5;border-radius:7px}
    .ops-cc-ledger button{padding:9px 14px;border:0;border-radius:7px;background:#174a7e;color:white;cursor:pointer}
    .ops-cc-ledger-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
    .ops-cc-ledger-summary small{display:block;color:#64748b;margin-bottom:5px}
    .ops-cc-ledger-summary strong{font-size:17px}
    .ops-cc-ledger-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
    .ops-cc-ledger-title h3{margin:0}
    .ops-cc-ledger-table-wrap{overflow:auto}
    .ops-cc-ledger table{width:100%;border-collapse:collapse;white-space:nowrap}
    .ops-cc-ledger th,.ops-cc-ledger td{padding:9px;text-align:right;border-bottom:1px solid #e5e7eb}
    .ops-cc-ledger th{background:#f8fafc}
    @media print{
      body *{visibility:hidden}
      .ops-cc-ledger,.ops-cc-ledger *{visibility:visible}
      .ops-cc-ledger{position:absolute;inset:0;width:100%}
      .ops-cc-ledger-filters button,.ops-cc-ledger-title button{display:none}
    }
    @media(max-width:650px){.ops-cc-ledger-summary{grid-template-columns:repeat(2,1fr)}}
  `;
  document.head.appendChild(css);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }
})();
