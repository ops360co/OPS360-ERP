(() => {
  if (window.opsPostClosingTBLoaded) return;
  window.opsPostClosingTBLoaded = true;

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  function addButton() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector("[data-post-closing-tb]")) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.postClosingTb = "1";
    b.textContent = "▤ ميزان المراجعة بعد الإقفال";
    nav.appendChild(b);
  }

  function openPage() {
    if (!companyId) {
      if (typeof toast === "function") toast("اختر الشركة أولاً");
      return;
    }

    document.querySelectorAll("#nav button").forEach(b => {
      b.classList.toggle("active", b.dataset.postClosingTb === "1");
    });

    document.getElementById("pageTitle").textContent =
      "ميزان المراجعة بعد الإقفال";

    document.getElementById("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>ميزان المراجعة بعد الإقفال</h2>
          <p class="muted">الأرصدة المرحلة من القيود المحاسبية المعتمدة</p>
        </div>
      </div>

      <div class="panel" style="padding:16px;margin-bottom:14px">
        <label>حتى تاريخ
          <input type="date" id="pctbDate">
        </label>
        <button type="button" id="pctbLoad">عرض التقرير</button>
        <button type="button" id="pctbExport">تصدير CSV</button>
      </div>

      <div id="pctbResult" class="panel" style="padding:16px">
        حدد التاريخ واضغط عرض التقرير.
      </div>
    `;

    const today = new Date().toISOString().slice(0,10);
    document.getElementById("pctbDate").value = today;
    document.getElementById("pctbLoad").onclick = loadReport;
    document.getElementById("pctbExport").onclick = exportCsv;
    window.opsPctbRows = [];
  }

  async function loadReport() {
    const date = document.getElementById("pctbDate").value;
    const result = document.getElementById("pctbResult");

    if (!date) {
      result.textContent = "حدد تاريخ التقرير.";
      return;
    }

    result.textContent = "جارٍ تحميل ميزان المراجعة...";

    const {data, error} = await db.rpc(
      "ops_post_closing_trial_balance",
      {
        p_company_id: companyId,
        p_as_of_date: date
      }
    );

    if (error) {
      result.textContent = "تعذر تحميل التقرير: " + error.message;
      return;
    }

    const rows = data || [];
    window.opsPctbRows = rows;

    const totalDebit = rows.reduce(
      (s,r) => s + Number(r.balance_debit || 0), 0
    );
    const totalCredit = rows.reduce(
      (s,r) => s + Number(r.balance_credit || 0), 0
    );

    const diff = totalDebit - totalCredit;

    result.innerHTML = `
      <h3>ميزان المراجعة حتى ${esc(date)}</h3>
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse">
          <thead>
            <tr>
              <th>كود الحساب</th>
              <th>اسم الحساب</th>
              <th>نوع الحساب</th>
              <th>مدين</th>
              <th>دائن</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td>${esc(r.account_code)}</td>
                <td>${esc(r.account_name)}</td>
                <td>${esc(r.account_type)}</td>
                <td>${Number(r.balance_debit || 0).toLocaleString("en-US",{minimumFractionDigits:2})}</td>
                <td>${Number(r.balance_credit || 0).toLocaleString("en-US",{minimumFractionDigits:2})}</td>
              </tr>
            `).join("")}
          </tbody>
          <tfoot>
            <tr>
              <th colspan="3">الإجمالي</th>
              <th>${totalDebit.toFixed(2)}</th>
              <th>${totalCredit.toFixed(2)}</th>
            </tr>
          </tfoot>
        </table>
      </div>
      <div style="margin-top:16px;padding:12px;border:1px solid var(--border,#ddd);border-radius:8px">
        <strong>الفرق بين المدين والدائن:</strong>
        ${diff.toFixed(2)}
        <div style="margin-top:6px">
          ${Math.abs(diff) < 0.01
            ? "ميزان المراجعة متوازن."
            : "يوجد فرق يحتاج إلى مراجعة."}
        </div>
      </div>
    `;
  }

  function exportCsv() {
    const rows = window.opsPctbRows || [];
    if (!rows.length) {
      if (typeof toast === "function") toast("اعرض التقرير أولاً");
      return;
    }

    const data = [
      ["كود الحساب","اسم الحساب","نوع الحساب","مدين","دائن"],
      ...rows.map(r => [
        r.account_code,
        r.account_name,
        r.account_type,
        r.balance_debit,
        r.balance_credit
      ])
    ];

    const csv = "\uFEFF" + data.map(row =>
      row.map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(",")
    ).join("\r\n");

    const blob = new Blob([csv], {type:"text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ميزان-المراجعة-بعد-الإقفال.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  document.addEventListener("click", event => {
    const b = event.target.closest("[data-post-closing-tb]");
    if (!b) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openPage();
  }, true);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addButton, {once:true});
  } else {
    addButton();
  }

  window.opsOpenPostClosingTB = openPage;
})();