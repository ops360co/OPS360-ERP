(() => {
  if (window.OPS_CASHBOX_LEDGER_LOADED) return;
  window.OPS_CASHBOX_LEDGER_LOADED = true;

  const $ = id => document.getElementById(id);

  function client() {
    if (typeof db !== "undefined" && db?.rpc) return db;
    if (typeof supabaseClient !== "undefined" && supabaseClient?.rpc) return supabaseClient;
    return window.db || window.supabaseClient || null;
  }

  function company() {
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

  function styles() {
    if ($("opsCashLedgerStyle")) return;
    const s = document.createElement("style");
    s.id = "opsCashLedgerStyle";
    s.textContent = `
      .ocl{direction:rtl;color:#172033}
      .ocl-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}
      .ocl-head h2{margin:0;font-size:22px}
      .ocl-muted{color:#788397;font-size:13px}
      .ocl-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .ocl input{border:1px solid #dce3ed;border-radius:8px;padding:9px;font:inherit;background:white}
      .ocl button{border:0;border-radius:8px;padding:9px 14px;background:#173b68;color:white;cursor:pointer;font:inherit}
      .ocl button.secondary{background:#edf2f8;color:#173b68}
      .ocl-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:15px}
      .ocl-card,.ocl-panel{background:white;border:1px solid #e7ecf2;border-radius:12px;padding:15px}
      .ocl-card small{display:block;color:#778197;margin-bottom:8px}
      .ocl-card strong{font-size:21px;overflow-wrap:anywhere}
      .ocl-table-wrap{overflow:auto}
      .ocl table{width:100%;border-collapse:collapse;min-width:800px;font-size:13px}
      .ocl th,.ocl td{padding:11px 9px;border-bottom:1px solid #edf0f4;text-align:right;white-space:nowrap}
      .ocl th{background:#f6f8fb;color:#68758b}
      .ocl .opening{background:#f0f5fc;font-weight:bold}
      .ocl .positive{color:#16804a}
      .ocl .negative{color:#c04444}
      .ocl-empty{text-align:center;padding:25px;color:#788397}
      @media(max-width:800px){.ocl-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
    `;
    document.head.appendChild(s);
  }

  function csv(rows) {
    const header = ["التاريخ","رقم القيد","البيان","الحساب المقابل","مدين","دائن","الرصيد"];
    const lines = [header, ...rows.map(r => [
      r.entry_date, r.entry_number, r.description,
      r.counterpart, r.debit, r.credit, r.running_balance
    ])];
    const content = "\uFEFF" + lines.map(row =>
      row.map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(",")
    ).join("\r\n");
    const blob = new Blob([content], {type:"text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "حركة-الخزينة.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function load() {
    const dbClient = client();
    const cid = company();

    if (!dbClient?.rpc || !cid) {
      $("content").innerHTML = `<div class="ocl-empty">يجب اختيار الشركة والتأكد من اتصال قاعدة البيانات.</div>`;
      return;
    }

    const from = $("oclFrom")?.value;
    const to = $("oclTo")?.value;

    if (!from || !to || from > to) {
      alert("حدد فترة زمنية صحيحة.");
      return;
    }

    $("oclResult").innerHTML = `<div class="ocl-empty">جاري تحميل حركة الخزينة...</div>`;

    const {data, error} = await dbClient.rpc("ops_cashbox_ledger_report", {
      p_company_id: cid,
      p_from_date: from,
      p_to_date: to
    });

    if (error) {
      $("oclResult").innerHTML = `
        <div class="ocl-panel">
          <b>تعذر تحميل التقرير</b>
          <p class="ocl-muted">${esc(error.message)}</p>
        </div>`;
      return;
    }

    const rows = data || [];
    const opening = Number(rows[0]?.opening_balance || 0);
    const totalDebit = rows.reduce((s,r) => s + Number(r.debit || 0), 0);
    const totalCredit = rows.reduce((s,r) => s + Number(r.credit || 0), 0);
    const closing = rows.length ? Number(rows[rows.length-1].running_balance || 0) : opening;

    $("oclResult").innerHTML = `
      <div class="ocl-kpis">
        <div class="ocl-card"><small>الرصيد الافتتاحي</small><strong>${money(opening)}</strong></div>
        <div class="ocl-card"><small>إجمالي المقبوضات</small><strong class="positive">${money(totalDebit)}</strong></div>
        <div class="ocl-card"><small>إجمالي المدفوعات</small><strong class="negative">${money(totalCredit)}</strong></div>
        <div class="ocl-card"><small>الرصيد الختامي</small><strong>${money(closing)}</strong></div>
      </div>
      <div class="ocl-panel">
        <div class="ocl-table-wrap">
          <table>
            <thead>
              <tr>
                <th>التاريخ</th><th>رقم القيد</th><th>البيان</th>
                <th>الحساب المقابل</th><th>مقبوضات</th>
                <th>مدفوعات</th><th>الرصيد</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length ? rows.map((r,i) => `
                <tr class="${i===0 ? "opening" : ""}">
                  <td>${esc(r.entry_date)}</td>
                  <td>${esc(r.entry_number || "—")}</td>
                  <td>${esc(r.description)}</td>
                  <td>${esc(r.counterpart || "—")}</td>
                  <td class="positive">${money(r.debit)}</td>
                  <td class="negative">${money(r.credit)}</td>
                  <td><b>${money(r.running_balance)}</b></td>
                </tr>
              `).join("") : `<tr><td colspan="7" class="ocl-empty">لا توجد حركات خلال الفترة</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;

    $("oclExport").disabled = !rows.length;
    $("oclExport").onclick = () => csv(rows);
  }

  function open() {
    document.querySelectorAll("#nav button").forEach(b => b.classList.remove("active"));
    window.activeTab = "cashbox_ledger";
    if ($("pageTitle")) $("pageTitle").textContent = "حركة الخزينة التفصيلية";

    styles();

    const today = new Date();
    const first = new Date(today.getFullYear(), today.getMonth(), 1);

    $("content").innerHTML = `
      <div class="ocl">
        <div class="ocl-head">
          <div>
            <h2>حركة الخزينة التفصيلية</h2>
            <div class="ocl-muted">تقرير المقبوضات والمدفوعات والرصيد المتراكم للخزينة الرئيسية</div>
          </div>
          <div class="ocl-tools">
            <label>من</label>
            <input type="date" id="oclFrom" value="${dateValue(first)}">
            <label>إلى</label>
            <input type="date" id="oclTo" value="${dateValue(today)}">
            <button id="oclLoad">عرض التقرير</button>
            <button id="oclExport" class="secondary" disabled>تصدير CSV</button>
          </div>
        </div>
        <div id="oclResult"></div>
      </div>`;

    $("oclLoad").onclick = load;
    load();
  }

  function install() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-cash-ledger-entry="1"]')) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.cashLedgerEntry = "1";
    b.textContent = "▤ حركة الخزينة التفصيلية";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);

    b.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    }, true);
  }

  window.opsOpenCashboxLedger = open;
  install();
  document.addEventListener("DOMContentLoaded", install);
})();