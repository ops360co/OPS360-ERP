(() => {
  if (window.OPS_EXPENSE_ANALYSIS_LOADED) return;
  window.OPS_EXPENSE_ANALYSIS_LOADED = true;

  const $ = id => document.getElementById(id);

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

  let reportRows = [];

  function addStyles() {
    if ($("opsExpenseAnalysisStyles")) return;
    const s = document.createElement("style");
    s.id = "opsExpenseAnalysisStyles";
    s.textContent = `
      .exa{direction:rtl;color:#172033}
      .exa-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}
      .exa-head h2{margin:0;font-size:22px}
      .exa-muted{font-size:13px;color:#778397}
      .exa-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .exa input{border:1px solid #dce3ed;border-radius:8px;padding:9px;font:inherit;background:white}
      .exa button{border:0;border-radius:8px;padding:9px 15px;background:#173b68;color:white;cursor:pointer;font:inherit}
      .exa button.secondary{background:#edf2f8;color:#173b68}
      .exa-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:15px}
      .exa-card,.exa-panel{background:white;border:1px solid #e7ecf2;border-radius:12px;padding:15px}
      .exa-card small{display:block;color:#778397;margin-bottom:8px}
      .exa-card strong{font-size:22px;overflow-wrap:anywhere}
      .exa-table-wrap{overflow:auto}
      .exa table{width:100%;border-collapse:collapse;min-width:650px;font-size:13px}
      .exa th,.exa td{padding:11px 10px;text-align:right;border-bottom:1px solid #edf0f4;white-space:nowrap}
      .exa th{background:#f6f8fb;color:#68758b}
      .exa-bar{height:9px;background:#edf1f6;border-radius:20px;overflow:hidden;min-width:100px}
      .exa-bar i{display:block;height:100%;background:#3478bd;border-radius:20px}
      .exa-empty{text-align:center;padding:25px;color:#778397}
      .exa-search{min-width:190px}
      @media(max-width:750px){.exa-kpis{grid-template-columns:1fr}}
    `;
    document.head.appendChild(s);
  }

  function exportCSV(rows) {
    const lines = [
      ["كود الحساب","اسم الحساب","قيمة المصروف","النسبة من الإجمالي"],
      ...rows.map(r => [
        r.account_code,r.account_name,r.total_expense,r.expense_percentage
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
    a.download = "تحليل-المصروفات.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function draw(rows) {
    reportRows = rows || [];
    const total = reportRows.reduce((s,r) => s + Number(r.total_expense || 0), 0);
    const count = reportRows.length;
    const max = Math.max(1, ...reportRows.map(r => Number(r.total_expense || 0)));

    $("exaResult").innerHTML = `
      <div class="exa-kpis">
        <div class="exa-card">
          <small>إجمالي المصروفات</small>
          <strong>${money(total)}</strong>
        </div>
        <div class="exa-card">
          <small>عدد حسابات المصروفات المستخدمة</small>
          <strong>${count.toLocaleString("ar-EG")}</strong>
        </div>
      </div>

      <div class="exa-panel">
        <div class="exa-tools" style="justify-content:space-between;margin-bottom:14px">
          <h3 style="margin:0">تفصيل المصروفات حسب الحساب</h3>
          <input id="exaSearch" class="exa-search" placeholder="ابحث بكود أو اسم الحساب">
        </div>
        <div class="exa-table-wrap">
          <table>
            <thead>
              <tr>
                <th>كود الحساب</th>
                <th>اسم الحساب</th>
                <th>قيمة المصروف</th>
                <th>النسبة</th>
                <th>التوزيع</th>
              </tr>
            </thead>
            <tbody id="exaRows">
              ${makeRows(reportRows,max)}
            </tbody>
            <tfoot>
              <tr style="font-weight:bold;background:#f6f8fb">
                <td colspan="2">الإجمالي</td>
                <td>${money(total)}</td>
                <td>${count ? "100%" : "0%"}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;

    $("exaSearch").oninput = () => {
      const q = $("exaSearch").value.trim().toLowerCase();
      const filtered = reportRows.filter(r =>
        String(r.account_code || "").toLowerCase().includes(q) ||
        String(r.account_name || "").toLowerCase().includes(q)
      );
      $("exaRows").innerHTML = makeRows(filtered,max);
    };

    $("exaExport").disabled = !reportRows.length;
    $("exaExport").onclick = () => exportCSV(reportRows);
  }

  function makeRows(rows,max) {
    if (!rows.length) return `<tr><td colspan="5" class="exa-empty">لا توجد مصروفات مسجلة خلال الفترة</td></tr>`;

    return rows.map(r => {
      const amount = Number(r.total_expense || 0);
      const pct = Number(r.expense_percentage || 0);
      return `
        <tr>
          <td>${esc(r.account_code)}</td>
          <td>${esc(r.account_name)}</td>
          <td><b>${money(amount)}</b></td>
          <td>${money(pct)}%</td>
          <td>
            <div class="exa-bar">
              <i style="width:${Math.max(0,Math.min(100,amount/max*100))}%"></i>
            </div>
          </td>
        </tr>`;
    }).join("");
  }

  async function load() {
    const dbClient = getDB();
    const cid = getCompany();
    const from = $("exaFrom").value;
    const to = $("exaTo").value;

    if (!dbClient?.rpc || !cid) {
      $("exaResult").innerHTML = `<div class="exa-empty">يجب اختيار الشركة والتأكد من اتصال قاعدة البيانات.</div>`;
      return;
    }

    if (!from || !to || from > to) {
      alert("حدد فترة زمنية صحيحة.");
      return;
    }

    $("exaResult").innerHTML = `<div class="exa-empty">جاري تحليل المصروفات...</div>`;

    const {data,error} = await dbClient.rpc("ops_expense_analysis_report", {
      p_company_id:cid,
      p_from_date:from,
      p_to_date:to
    });

    if (error) {
      $("exaResult").innerHTML = `
        <div class="exa-panel">
          <b>تعذر تحميل التقرير</b>
          <p class="exa-muted">${esc(error.message)}</p>
        </div>`;
      return;
    }

    draw(data || []);
  }

  function open() {
    document.querySelectorAll("#nav button").forEach(b => b.classList.remove("active"));
    window.activeTab = "expense_analysis";
    if ($("pageTitle")) $("pageTitle").textContent = "تحليل المصروفات";
    addStyles();

    const today = new Date();
    const first = new Date(today.getFullYear(),0,1);

    $("content").innerHTML = `
      <div class="exa">
        <div class="exa-head">
          <div>
            <h2>تحليل المصروفات حسب الحساب</h2>
            <div class="exa-muted">ترتيب بنود المصروفات وقياس نسبة كل بند من الإجمالي</div>
          </div>
          <div class="exa-tools">
            <label>من</label>
            <input type="date" id="exaFrom" value="${dateValue(first)}">
            <label>إلى</label>
            <input type="date" id="exaTo" value="${dateValue(today)}">
            <button id="exaLoad">عرض التقرير</button>
            <button id="exaExport" class="secondary" disabled>تصدير CSV</button>
          </div>
        </div>
        <div id="exaResult"></div>
      </div>`;

    $("exaLoad").onclick = load;
    load();
  }

  function install() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-expense-analysis-entry="1"]')) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.expenseAnalysisEntry = "1";
    b.textContent = "▤ تحليل المصروفات";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);

    b.addEventListener("click",e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    },true);
  }

  window.opsOpenExpenseAnalysis = open;
  install();
  document.addEventListener("DOMContentLoaded",install);
})();