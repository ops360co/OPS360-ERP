(() => {
  if (window.OPSClosingReportsLoaded) return;
  window.OPSClosingReportsLoaded = true;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));

  const money = value => Number(value || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function notify(message) {
    if (typeof window.toast === "function") window.toast(message);
    else alert(message);
  }

  function addButtons() {
    const nav = document.getElementById("nav");
    if (!nav) return;

    [
      ["trial", "ميزان المراجعة الختامي"],
      ["balance", "المركز المالي بعد الإقفال"]
    ].forEach(([type, title]) => {
      if (nav.querySelector(`[data-closing-report="${type}"]`)) return;

      const button = document.createElement("button");
      button.type = "button";
      button.dataset.closingReport = type;
      button.textContent = "▤ " + title;
      nav.appendChild(button);
    });
  }

  async function getPeriods() {
    const { data, error } = await db
      .from("financial_periods")
      .select("id,period_name,start_date,end_date,status")
      .eq("company_id", companyId)
      .order("start_date", { ascending: false });

    if (error) throw error;
    return data || [];
  }

  function renderPeriodSelector(periods, type) {
    const content = document.getElementById("content");
    const title = type === "trial"
      ? "ميزان المراجعة الختامي"
      : "المركز المالي بعد الإقفال";

    content.innerHTML = `
      <div class="page-card closing-report-page">
        <div class="page-header">
          <h2>${title}</h2>
          <p>اختر الفترة المالية لعرض التقرير حتى تاريخ نهايتها.</p>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label>الفترة المالية</label>
            <select id="closingPeriodSelect">
              <option value="">اختر الفترة المالية</option>
              ${periods.map(p => `
                <option value="${esc(p.id)}">
                  ${esc(p.period_name)} (${esc(p.start_date)} - ${esc(p.end_date)})
                  ${p.status === "closed" ? " - مغلقة" : " - مفتوحة"}
                </option>
              `).join("")}
            </select>
          </div>
        </div>

        <div class="form-actions">
          <button type="button" id="closingReportLoad">عرض التقرير</button>
        </div>

        <div id="closingReportSummary"></div>
        <div id="closingReportTable"></div>
      </div>
    `;

    document.getElementById("closingReportLoad").onclick = () =>
      loadReport(type);
  }

  async function openReport(type) {
    if (typeof db === "undefined" || !db || typeof companyId === "undefined" || !companyId) {
      notify("بيانات الشركة أو الاتصال بقاعدة البيانات غير متاحة.");
      return;
    }

    try {
      const periods = await getPeriods();
      if (!periods.length) {
        notify("لا توجد فترات مالية مسجلة.");
        return;
      }
      renderPeriodSelector(periods, type);
    } catch (error) {
      notify("تعذر تحميل الفترات المالية: " + error.message);
    }
  }

  async function loadReport(type) {
    const periodId = document.getElementById("closingPeriodSelect").value;
    if (!periodId) {
      notify("اختر الفترة المالية أولاً.");
      return;
    }

    const button = document.getElementById("closingReportLoad");
    const tableBox = document.getElementById("closingReportTable");
    const summaryBox = document.getElementById("closingReportSummary");

    button.disabled = true;
    button.textContent = "جاري تحميل التقرير...";
    tableBox.innerHTML = "";
    summaryBox.innerHTML = "";

    try {
      const functionName = type === "trial"
        ? "ops_post_closing_trial_balance"
        : "ops_post_closing_balance_sheet";

      const { data, error } = await db.rpc(functionName, {
        p_company_id: companyId,
        p_period_id: periodId
      });

      if (error) throw error;

      const rows = data || [];
      if (!rows.length) {
        tableBox.innerHTML = "<p>لا توجد حسابات لعرضها.</p>";
        return;
      }

      let totalDebit = 0;
      let totalCredit = 0;

      const body = rows.map(row => {
        const debit = Number(
          type === "trial" ? row.balance_debit : row.debit_balance
        ) || 0;

        const credit = Number(
          type === "trial" ? row.balance_credit : row.credit_balance
        ) || 0;

        totalDebit += debit;
        totalCredit += credit;

        return `
          <tr>
            <td>${esc(row.account_code)}</td>
            <td>${esc(row.account_name)}</td>
            <td>${esc(row.account_type)}</td>
            <td>${money(debit)}</td>
            <td>${money(credit)}</td>
          </tr>
        `;
      }).join("");

      const difference = totalDebit - totalCredit;

      summaryBox.innerHTML = `
        <div class="closing-summary-grid">
          <div class="summary-card">
            <span>إجمالي المدين</span>
            <strong>${money(totalDebit)}</strong>
          </div>
          <div class="summary-card">
            <span>إجمالي الدائن</span>
            <strong>${money(totalCredit)}</strong>
          </div>
          <div class="summary-card">
            <span>الفرق</span>
            <strong>${money(difference)}</strong>
          </div>
        </div>
      `;

      tableBox.innerHTML = `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>كود الحساب</th>
                <th>اسم الحساب</th>
                <th>نوع الحساب</th>
                <th>مدين</th>
                <th>دائن</th>
              </tr>
            </thead>
            <tbody>${body}</tbody>
            <tfoot>
              <tr>
                <th colspan="3">الإجمالي</th>
                <th>${money(totalDebit)}</th>
                <th>${money(totalCredit)}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      `;
    } catch (error) {
      tableBox.innerHTML = "";
      notify("تعذر إنشاء التقرير: " + error.message);
    } finally {
      button.disabled = false;
      button.textContent = "عرض التقرير";
    }
  }

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-closing-report]");
    if (!button) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    document.querySelectorAll("#nav button").forEach(b =>
      b.classList.remove("active")
    );
    button.classList.add("active");

    const type = button.dataset.closingReport;
    document.getElementById("pageTitle").textContent =
      type === "trial" ? "ميزان المراجعة الختامي" : "المركز المالي بعد الإقفال";

    openReport(type);
  }, true);

  addButtons();
  document.addEventListener("DOMContentLoaded", addButtons);
})();