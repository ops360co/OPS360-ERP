(function () {
  if (window.OPSCostCenterBudgetsLoaded) return;
  window.OPSCostCenterBudgetsLoaded = true;

  const $ = id => document.getElementById(id);
  let centers = [];
  let accounts = [];
  let budgets = [];
  let currentBudget = null;
  let reportRows = [];

  function getCompany() {
    return typeof companyId !== "undefined" ? companyId : null;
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

  function message(v) {
    if (typeof toast === "function") toast(v);
    else alert(v);
  }

  async function loadLists() {
    const cid = getCompany();
    if (!cid) return;

    const [c,a,b] = await Promise.all([
      db.from("cost_centers")
        .select("id,code,name")
        .eq("company_id",cid)
        .eq("is_active",true)
        .order("code"),
      db.from("accounts")
        .select("id,code,name,account_type")
        .eq("company_id",cid)
        .in("account_type",["revenue","expense"])
        .order("code"),
      db.from("cost_center_budgets")
        .select("*")
        .eq("company_id",cid)
        .order("created_at",{ascending:false})
    ]);

    if (c.error) return message(c.error.message);
    if (a.error) return message(a.error.message);
    if (b.error) return message(b.error.message);

    centers = c.data || [];
    accounts = a.data || [];
    budgets = b.data || [];
    renderBudgetLists();
  }

  function renderBudgetLists() {
    const centerOptions = centers.map(x =>
      `<option value="${esc(x.id)}">${esc(x.code)} - ${esc(x.name)}</option>`
    ).join("");

    const accountOptions = accounts.map(x =>
      `<option value="${esc(x.id)}" data-type="${esc(x.account_type)}">
        ${esc(x.code)} - ${esc(x.name)}
        (${x.account_type === "revenue" ? "إيراد" : "مصروف"})
      </option>`
    ).join("");

    $("ccbCenter").innerHTML =
      `<option value="">اختر مركز التكلفة</option>${centerOptions}`;

    $("ccbAccount").innerHTML =
      `<option value="">اختر الحساب</option>${accountOptions}`;

    $("ccbBudgetSelect").innerHTML =
      `<option value="">اختر الميزانية</option>` +
      budgets.map(b => `
        <option value="${esc(b.id)}">
          ${esc(b.budget_name)} — ${esc(b.period_start)} إلى ${esc(b.period_end)}
          (${statusName(b.status)})
        </option>
      `).join("");
  }

  function statusName(status) {
    return status === "approved" ? "معتمدة" :
           status === "closed" ? "مغلقة" : "مسودة";
  }

  async function createBudget() {
    const cid = getCompany();
    const name = $("ccbName").value.trim();
    const from = $("ccbFrom").value;
    const to = $("ccbTo").value;

    if (!cid) return message("اختر الشركة أولاً");
    if (!name || !from || !to) return message("أدخل اسم الميزانية والفترة");
    if (from > to) return message("تاريخ البداية أكبر من النهاية");

    const {data,error} = await db.from("cost_center_budgets")
      .insert({
        company_id:cid,
        budget_name:name,
        period_start:from,
        period_end:to,
        notes:$("ccbNotes").value.trim() || null
      })
      .select()
      .single();

    if (error) return message(error.message);

    currentBudget = data;
    $("ccbName").value = "";
    $("ccbNotes").value = "";
    $("ccbBudgetSelect").value = data.id;

    await loadLists();
    $("ccbBudgetSelect").value = data.id;
    await loadCurrentBudget();
    message("تم إنشاء الميزانية كمسودة");
  }

  async function loadCurrentBudget() {
    const id = $("ccbBudgetSelect").value;
    currentBudget = budgets.find(x => x.id === id) || null;

    if (!currentBudget) {
      $("ccbBudgetDetails").innerHTML = "اختر ميزانية لعرض تفاصيلها.";
      $("ccbLines").innerHTML = "";
      $("ccbReport").innerHTML = "";
      return;
    }

    const {data,error} = await db.from("cost_center_budget_lines")
      .select("*,cost_centers(code,name),accounts(code,name,account_type)")
      .eq("company_id",getCompany())
      .eq("budget_id",id)
      .order("created_at");

    if (error) return message(error.message);

    const lines = data || [];
    const canEdit = currentBudget.status === "draft";

    $("ccbBudgetDetails").innerHTML = `
      <div class="ccb-info">
        <strong>${esc(currentBudget.budget_name)}</strong>
        <span>${esc(currentBudget.period_start)} — ${esc(currentBudget.period_end)}</span>
        <span>الحالة: ${statusName(currentBudget.status)}</span>
      </div>
      ${canEdit ? "" : "<p>هذه الميزانية معتمدة أو مغلقة؛ لا يمكن تعديل بنودها.</p>"}
    `;

    $("ccbAddLinePanel").style.display = canEdit ? "block" : "none";
    $("ccbApprove").style.display = canEdit ? "inline-block" : "none";
    $("ccbLines").innerHTML = lines.map((line,i) => `
      <tr>
        <td>${i+1}</td>
        <td>${esc(line.cost_centers?.code || "")} - ${esc(line.cost_centers?.name || "")}</td>
        <td>${esc(line.accounts?.code || "")} - ${esc(line.accounts?.name || "")}</td>
        <td>${line.budget_type === "revenue" ? "إيراد" : "مصروف"}</td>
        <td>${money(line.budget_amount)}</td>
        <td>${esc(line.notes || "")}</td>
        <td>
          ${canEdit ? `<button class="ccb-delete" data-id="${esc(line.id)}">حذف</button>` : ""}
        </td>
      </tr>
    `).join("") || `<tr><td colspan="7">لم تتم إضافة بنود لهذه الميزانية</td></tr>`;

    document.querySelectorAll(".ccb-delete").forEach(btn => {
      btn.onclick = () => deleteLine(btn.dataset.id);
    });

    $("ccbReport").innerHTML = "";
    $("ccbClose").style.display =
      currentBudget.status === "approved" ? "inline-block" : "none";
  }

  async function addLine() {
    if (!currentBudget || currentBudget.status !== "draft") {
      return message("اختر ميزانية مسودة أولاً");
    }

    const centerId = $("ccbCenter").value;
    const accountId = $("ccbAccount").value;
    const amount = Number($("ccbAmount").value);
    const notes = $("ccbLineNotes").value.trim();

    const account = accounts.find(x => x.id === accountId);

    if (!centerId || !accountId) return message("اختر مركز التكلفة والحساب");
    if (!Number.isFinite(amount) || amount < 0) {
      return message("أدخل مبلغاً صحيحاً");
    }

    const {error} = await db.from("cost_center_budget_lines").insert({
      company_id:getCompany(),
      budget_id:currentBudget.id,
      cost_center_id:centerId,
      account_id:accountId,
      budget_type:account.account_type,
      budget_amount:amount,
      notes:notes || null
    });

    if (error) return message(error.message);

    $("ccbAmount").value = "";
    $("ccbLineNotes").value = "";
    await loadCurrentBudget();
    message("تمت إضافة بند الميزانية");
  }

  async function deleteLine(id) {
    if (!confirm("هل تريد حذف بند الميزانية؟")) return;

    const {error} = await db.from("cost_center_budget_lines")
      .delete()
      .eq("id",id)
      .eq("company_id",getCompany());

    if (error) return message(error.message);
    await loadCurrentBudget();
  }

  async function approveBudget() {
    if (!currentBudget) return;
    if (!confirm("اعتماد الميزانية؟ لن يمكن تعديل بنودها بعد الاعتماد.")) return;

    const {error} = await db.rpc("ops_approve_cost_center_budget", {
      p_company_id:getCompany(),
      p_budget_id:currentBudget.id
    });

    if (error) return message(error.message);

    await loadLists();
    $("ccbBudgetSelect").value = currentBudget.id;
    await loadCurrentBudget();
    message("تم اعتماد الميزانية");
  }

  async function closeBudget() {
    if (!currentBudget || currentBudget.status !== "approved") return;
    if (!confirm("هل تريد إغلاق هذه الميزانية؟")) return;

    const {error} = await db.rpc("ops_close_cost_center_budget", {
      p_company_id:getCompany(),
      p_budget_id:currentBudget.id
    });

    if (error) return message(error.message);

    await loadLists();
    $("ccbBudgetSelect").value = currentBudget.id;
    await loadCurrentBudget();
    message("تم إغلاق الميزانية");
  }

  async function showReport() {
    if (!currentBudget) return message("اختر الميزانية أولاً");

    const {data,error} = await db.rpc("ops_cost_center_budget_report", {
      p_company_id:getCompany(),
      p_budget_id:currentBudget.id
    });

    if (error) return message(error.message);

    reportRows = data || [];
    const revenue = reportRows.filter(x => x.budget_type === "revenue");
    const expenses = reportRows.filter(x => x.budget_type === "expense");

    function total(list,key) {
      return list.reduce((s,x) => s + Number(x[key] || 0),0);
    }

    const budgetRevenue = total(revenue,"budget_amount");
    const actualRevenue = total(revenue,"actual_amount");
    const budgetExpense = total(expenses,"budget_amount");
    const actualExpense = total(expenses,"actual_amount");

    $("ccbReport").innerHTML = `
      <div class="ccb-report-summary">
        <div><small>الإيرادات المخططة</small><strong>${money(budgetRevenue)}</strong></div>
        <div><small>الإيرادات الفعلية</small><strong>${money(actualRevenue)}</strong></div>
        <div><small>المصروفات المخططة</small><strong>${money(budgetExpense)}</strong></div>
        <div><small>المصروفات الفعلية</small><strong>${money(actualExpense)}</strong></div>
        <div><small>صافي المخطط</small><strong>${money(budgetRevenue-budgetExpense)}</strong></div>
        <div><small>صافي الفعلي</small><strong>${money(actualRevenue-actualExpense)}</strong></div>
      </div>

      <div class="ccb-table-wrap">
        <table>
          <thead>
            <tr>
              <th>مركز التكلفة</th><th>الحساب</th><th>النوع</th>
              <th>المخطط</th><th>الفعلي</th><th>الانحراف</th><th>نسبة التنفيذ</th>
            </tr>
          </thead>
          <tbody>
            ${reportRows.map(r => `
              <tr>
                <td>${esc(r.cost_center_name)}</td>
                <td>${esc(r.account_code)} - ${esc(r.account_name)}</td>
                <td>${r.budget_type === "revenue" ? "إيراد" : "مصروف"}</td>
                <td>${money(r.budget_amount)}</td>
                <td>${money(r.actual_amount)}</td>
                <td class="${Number(r.variance_amount) < 0 ? "ccb-negative" : "ccb-positive"}">${money(r.variance_amount)}</td>
                <td>${Number(r.execution_percent || 0).toFixed(2)}%</td>
              </tr>
            `).join("") || `<tr><td colspan="7">لا توجد بنود في الميزانية</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    $("ccbReport").scrollIntoView({behavior:"smooth",block:"start"});
  }

  function exportReport() {
    if (!reportRows.length) return message("اعرض التقرير أولاً");

    const headers = [
      "مركز التكلفة","كود الحساب","الحساب","النوع",
      "المخطط","الفعلي","الانحراف","نسبة التنفيذ"
    ];

    const data = reportRows.map(r => [
      r.cost_center_name,r.account_code,r.account_name,
      r.budget_type === "revenue" ? "إيراد" : "مصروف",
      r.budget_amount,r.actual_amount,r.variance_amount,
      r.execution_percent
    ]);

    const csv = "\uFEFF" + [headers,...data]
      .map(row => row.map(v =>
        '"' + String(v ?? "").replace(/"/g,'""') + '"'
      ).join(",")).join("\r\n");

    const blob = new Blob([csv],{type:"text/csv;charset=utf-8;"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "تقرير-الميزانية-التقديرية.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function render() {
    $("content").innerHTML = `
      <div class="ccb-page">
        <section class="ccb-panel">
          <h3>إنشاء ميزانية تقديرية</h3>
          <div class="ccb-form">
            <label>اسم الميزانية<input id="ccbName" placeholder="مثال: ميزانية الربع الأول"></label>
            <label>من تاريخ<input id="ccbFrom" type="date"></label>
            <label>إلى تاريخ<input id="ccbTo" type="date"></label>
            <label class="ccb-wide">ملاحظات<input id="ccbNotes" placeholder="ملاحظات اختيارية"></label>
          </div>
          <button id="ccbCreate">إنشاء الميزانية</button>
        </section>

        <section class="ccb-panel">
          <h3>إدارة الميزانية</h3>
          <div class="ccb-select-row">
            <select id="ccbBudgetSelect"><option value="">اختر الميزانية</option></select>
            <button id="ccbRefresh" class="secondary">تحديث القائمة</button>
          </div>
          <div id="ccbBudgetDetails">اختر ميزانية لعرض تفاصيلها.</div>

          <div id="ccbAddLinePanel" style="display:none">
            <h4>إضافة بند للميزانية</h4>
            <div class="ccb-form">
              <label>مركز التكلفة<select id="ccbCenter"></select></label>
              <label>الحساب<select id="ccbAccount"></select></label>
              <label>المبلغ المخطط<input id="ccbAmount" type="number" min="0" step="0.01"></label>
              <label>ملاحظات<input id="ccbLineNotes"></label>
            </div>
            <button id="ccbAddLine">إضافة البند</button>
          </div>

          <div class="ccb-table-wrap">
            <table>
              <thead><tr>
                <th>#</th><th>مركز التكلفة</th><th>الحساب</th>
                <th>النوع</th><th>المبلغ المخطط</th><th>ملاحظات</th><th>إجراء</th>
              </tr></thead>
              <tbody id="ccbLines"></tbody>
            </table>
          </div>

          <div class="ccb-actions">
            <button id="ccbApprove">اعتماد الميزانية</button>
            <button id="ccbClose" class="secondary" style="display:none">إغلاق الميزانية</button>
            <button id="ccbShowReport" class="secondary">عرض الفعلي مقابل المخطط</button>
            <button id="ccbExport" class="secondary">تصدير التقرير CSV</button>
          </div>
        </section>

        <section class="ccb-panel">
          <h3>تقرير الانحرافات</h3>
          <div id="ccbReport">اختر الميزانية ثم اضغط عرض الفعلي مقابل المخطط.</div>
        </section>
      </div>
    `;

    $("ccbCreate").onclick = createBudget;
    $("ccbRefresh").onclick = loadLists;
    $("ccbBudgetSelect").onchange = loadCurrentBudget;
    $("ccbAddLine").onclick = addLine;
    $("ccbApprove").onclick = approveBudget;
    $("ccbClose").onclick = closeBudget;
    $("ccbShowReport").onclick = showReport;
    $("ccbExport").onclick = exportReport;
  }

  function openPage() {
    if (!getCompany()) return message("اختر الشركة أولاً");
    if ($("pageTitle")) $("pageTitle").textContent = "الميزانيات التقديرية";
    render();
    loadLists();
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-ccb-entry="1"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.ccbEntry = "1";
    btn.textContent = "▤ الميزانيات التقديرية";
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
    .ccb-page{display:flex;flex-direction:column;gap:14px}
    .ccb-panel{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:15px}
    .ccb-panel h3{margin:0 0 13px}
    .ccb-panel h4{margin:16px 0 10px}
    .ccb-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}
    .ccb-form label{display:flex;flex-direction:column;gap:6px;font-size:13px}
    .ccb-form input,.ccb-form select,.ccb-select-row select{width:100%;padding:9px;border:1px solid #d6dce5;border-radius:7px;min-width:0}
    .ccb-wide{grid-column:1/-1}
    .ccb-page button{padding:9px 14px;border:0;border-radius:7px;background:#174a7e;color:white;cursor:pointer}
    .ccb-page button.secondary{background:#64748b}
    .ccb-select-row,.ccb-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}
    .ccb-select-row select{max-width:500px}
    .ccb-info{display:flex;gap:18px;flex-wrap:wrap;padding:12px 0}
    .ccb-table-wrap{overflow:auto;margin-top:12px}
    .ccb-page table{width:100%;border-collapse:collapse;white-space:nowrap}
    .ccb-page th,.ccb-page td{padding:9px;text-align:right;border-bottom:1px solid #e5e7eb}
    .ccb-page th{background:#f8fafc}
    .ccb-delete{background:#b42318!important;padding:5px 10px!important}
    .ccb-report-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:12px 0}
    .ccb-report-summary>div{padding:12px;border:1px solid #e5e7eb;border-radius:8px}
    .ccb-report-summary small{display:block;color:#64748b;margin-bottom:6px}
    .ccb-report-summary strong{font-size:18px}
    .ccb-positive{color:#15803d;font-weight:600}
    .ccb-negative{color:#dc2626;font-weight:600}
    @media(max-width:750px){.ccb-form,.ccb-report-summary{grid-template-columns:1fr 1fr}}
    @media(max-width:480px){.ccb-form,.ccb-report-summary{grid-template-columns:1fr}}
  `;
  document.head.appendChild(css);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",addNavigation);
  } else {
    addNavigation();
  }
})();
