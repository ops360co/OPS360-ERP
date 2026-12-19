(() => {
  if (window.OPSCashFlowLoaded) return;
  window.OPSCashFlowLoaded = true;

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  const money = v => Number(v || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function message(v) {
    if (typeof window.toast === "function") window.toast(v);
    else alert(v);
  }

  function addButton() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector("[data-cash-flow-statement]")) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.cashFlowStatement = "1";
    b.textContent = "▤ قائمة التدفقات النقدية";
    nav.appendChild(b);
  }

  async function openPage() {
    if (!window.db || !window.companyId) {
      message("بيانات الشركة غير متاحة.");
      return;
    }

    try {
      const { data, error } = await db
        .from("financial_periods")
        .select("id,period_name,start_date,end_date,status")
        .eq("company_id", companyId)
        .order("start_date", { ascending: false });

      if (error) throw error;

      document.getElementById("pageTitle").textContent =
        "قائمة التدفقات النقدية";

      document.getElementById("content").innerHTML = `
        <div class="page-card">
          <h2>قائمة التدفقات النقدية</h2>
          <p>حركة النقدية خلال الفترة المالية المختارة.</p>

          <div class="form-group">
            <label>الفترة المالية</label>
            <select id="cashFlowPeriod">
              <option value="">اختر الفترة</option>
              ${(data || []).map(p => `
                <option value="${esc(p.id)}">
                  ${esc(p.period_name)} - ${esc(p.start_date)} إلى ${esc(p.end_date)}
                </option>
              `).join("")}
            </select>
          </div>

          <button type="button" id="cashFlowLoad">عرض التقرير</button>
          <div id="cashFlowSummary"></div>
          <div id="cashFlowTable"></div>
        </div>
      `;

      document.getElementById("cashFlowLoad").onclick = loadReport;
    } catch (e) {
      message("تعذر تحميل الفترات: " + e.message);
    }
  }

  async function loadReport() {
    const periodId = document.getElementById("cashFlowPeriod").value;
    if (!periodId) {
      message("اختر الفترة المالية.");
      return;
    }

    const button = document.getElementById("cashFlowLoad");
    button.disabled = true;

    try {
      const { data, error } = await db.rpc("ops_cash_flow_statement", {
        p_company_id: companyId,
        p_period_id: periodId
      });

      if (error) throw error;

      const rows = data || [];
      const total = rows.find(x => x.activity === "إجمالي التدفقات");

      if (!total) {
        document.getElementById("cashFlowTable").innerHTML =
          "<p>لا توجد حركات نقدية مسجلة لهذه الفترة.</p>";
        document.getElementById("cashFlowSummary").innerHTML = "";
        return;
      }

      document.getElementById("cashFlowSummary").innerHTML = `
        <div class="closing-summary-grid">
          <div class="summary-card">
            <span>رصيد أول الفترة</span>
            <strong>${money(total.opening_cash)}</strong>
          </div>
          <div class="summary-card">
            <span>صافي التدفقات</span>
            <strong>${money(total.net_cash)}</strong>
          </div>
          <div class="summary-card">
            <span>رصيد آخر الفترة</span>
            <strong>${money(total.closing_cash)}</strong>
          </div>
        </div>
      `;

      document.getElementById("cashFlowTable").innerHTML = `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>النشاط</th>
                <th>المتحصلات</th>
                <th>المدفوعات</th>
                <th>صافي التدفق</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td>${esc(r.activity)}</td>
                  <td>${money(r.cash_in)}</td>
                  <td>${money(r.cash_out)}</td>
                  <td>${money(r.net_cash)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
    } catch (e) {
      message("تعذر إنشاء قائمة التدفقات: " + e.message);
    } finally {
      button.disabled = false;
    }
  }

  document.addEventListener("click", e => {
    const b = e.target.closest("[data-cash-flow-statement]");
    if (!b) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    document.querySelectorAll("#nav button").forEach(x =>
      x.classList.remove("active")
    );
    b.classList.add("active");
    openPage();
  }, true);

  addButton();
  document.addEventListener("DOMContentLoaded", addButton);
})();