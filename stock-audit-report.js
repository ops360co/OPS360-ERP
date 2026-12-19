(() => {
  if (window.OPSStockAuditReportLoaded) return;
  window.OPSStockAuditReportLoaded = true;

  let rows = [];
  let page = 1;
  const pageSize = 10;
  let search = "";

  const $ = id => document.getElementById(id);
  const money = n => Number(n || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const qty = n => Number(n || 0).toLocaleString("ar-EG", {
    maximumFractionDigits: 3
  });
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;",
    '"':"&quot;", "'":"&#39;"
  })[c]);

  function notify(message) {
    if (typeof toast === "function") toast(message);
    else alert(message);
  }

  function statusLabel(row) {
    if (!row.journal_entry_id) return "غير مرتبط بقيد";
    if (row.journal_status !== "posted") return "غير مرحل";
    if (Math.abs(Number(row.debit || 0) - Number(row.credit || 0)) > 0.01)
      return "غير متوازن";
    return "مرحل ومتوازن";
  }

  async function load() {
    if (!window.db || !window.companyId) {
      notify("اختر الشركة أولاً");
      return;
    }

    const { data, error } = await db
      .from("stock_movements")
      .select(`
        id, movement_date, movement_type,
        quantity_in, quantity_out, unit_cost,
        notes, item_id, warehouse_id,
        items(code,name),
        warehouses(code,name)
      `)
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(5000);

    if (error) {
      notify("تعذر تحميل حركة المخزون: " + error.message);
      return;
    }

    const movements = data || [];
    const ids = movements
      .filter(x => x.movement_type === "adjustment")
      .map(x => x.id);

    let journals = [];

    if (ids.length) {
      const { data: entries, error: journalError } = await db
        .from("journal_entries")
        .select("id,source_id,entry_number,status")
        .eq("company_id", companyId)
        .eq("source_type", "stock_adjustment")
        .in("source_id", ids);

      if (journalError) {
        notify("تعذر تحميل القيود: " + journalError.message);
        return;
      }

      journals = entries || [];
    }

    const journalIds = journals.map(x => x.id);
    let lines = [];

    if (journalIds.length) {
      const { data: journalLines, error: linesError } = await db
        .from("journal_lines")
        .select("journal_entry_id,debit,credit")
        .eq("company_id", companyId)
        .in("journal_entry_id", journalIds);

      if (linesError) {
        notify("تعذر تحميل تفاصيل القيود: " + linesError.message);
        return;
      }

      lines = journalLines || [];
    }

    const journalMap = new Map();

    journals.forEach(j => {
      const jl = lines.filter(l => l.journal_entry_id === j.id);
      journalMap.set(j.source_id, {
        id: j.id,
        number: j.entry_number,
        status: j.status,
        debit: jl.reduce((s, x) => s + Number(x.debit || 0), 0),
        credit: jl.reduce((s, x) => s + Number(x.credit || 0), 0)
      });
    });

    rows = movements.map(m => {
      const j = journalMap.get(m.id);
      return {
        ...m,
        journal_entry_id: j?.id || null,
        journal_number: j?.number || "",
        journal_status: j?.status || "",
        debit: j?.debit || 0,
        credit: j?.credit || 0,
        value: Math.abs(
          Number(m.quantity_in || 0) - Number(m.quantity_out || 0)
        ) * Number(m.unit_cost || 0)
      };
    });

    render();
  }

  function render() {
    const filtered = rows.filter(r => {
      const text = [
        r.items?.code, r.items?.name,
        r.warehouses?.name, r.warehouses?.code,
        r.movement_type, r.notes,
        r.journal_number
      ].join(" ").toLowerCase();

      return text.includes(search.toLowerCase());
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    page = Math.min(page, totalPages);

    const start = (page - 1) * pageSize;
    const visible = filtered.slice(start, start + pageSize);

    const incoming = filtered.reduce((s, r) => s + Number(r.quantity_in || 0), 0);
    const outgoing = filtered.reduce((s, r) => s + Number(r.quantity_out || 0), 0);
    const value = filtered.reduce((s, r) => s + r.value, 0);
    const adjustments = filtered.filter(r => r.movement_type === "adjustment");

    $("content").innerHTML = `
      <div class="ops-audit">
        <div class="ops-audit-head">
          <div>
            <h2>تقرير حركة وتسويات المخزون</h2>
            <p>متابعة الكميات والتكلفة والقيود المحاسبية المرتبطة بالتسويات</p>
          </div>
          <button id="opsAuditRefresh">تحديث التقرير</button>
        </div>

        <div class="ops-audit-cards">
          <div><small>عدد الحركات</small><strong>${filtered.length}</strong></div>
          <div><small>إجمالي الوارد</small><strong>${qty(incoming)}</strong></div>
          <div><small>إجمالي المنصرف</small><strong>${qty(outgoing)}</strong></div>
          <div><small>قيمة الحركات</small><strong>${money(value)}</strong></div>
          <div><small>عدد التسويات</small><strong>${adjustments.length}</strong></div>
        </div>

        <input id="opsAuditSearch" placeholder="بحث بالصنف أو المخزن أو رقم القيد..." value="${esc(search)}">

        <div class="ops-audit-table-wrap">
          <table class="ops-audit-table">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>الصنف</th>
                <th>المخزن</th>
                <th>نوع الحركة</th>
                <th>وارد</th>
                <th>منصرف</th>
                <th>التكلفة</th>
                <th>القيمة</th>
                <th>قيد اليومية</th>
                <th>حالة القيد</th>
              </tr>
            </thead>
            <tbody>
              ${visible.map(r => `
                <tr>
                  <td>${esc(r.movement_date)}</td>
                  <td>${esc(r.items?.name || r.item_id)}</td>
                  <td>${esc(r.warehouses?.name || r.warehouse_id)}</td>
                  <td>${esc(r.movement_type)}</td>
                  <td>${qty(r.quantity_in)}</td>
                  <td>${qty(r.quantity_out)}</td>
                  <td>${money(r.unit_cost)}</td>
                  <td>${money(r.value)}</td>
                  <td>${esc(r.journal_number || "—")}</td>
                  <td>${esc(statusLabel(r))}</td>
                </tr>
              `).join("") || `<tr><td colspan="10">لا توجد حركات مخزون</td></tr>`}
            </tbody>
          </table>
        </div>

        <div class="ops-audit-footer">
          <button id="opsAuditPrev" ${page <= 1 ? "disabled" : ""}>السابق</button>
          <span>صفحة ${page} من ${totalPages}</span>
          <button id="opsAuditNext" ${page >= totalPages ? "disabled" : ""}>التالي</button>
        </div>
      </div>
    `;

    $("opsAuditRefresh").onclick = load;
    $("opsAuditSearch").oninput = e => {
      search = e.target.value;
      page = 1;
      render();
      const input = $("opsAuditSearch");
      input.focus();
      input.setSelectionRange(search.length, search.length);
    };
    $("opsAuditPrev").onclick = () => { page--; render(); };
    $("opsAuditNext").onclick = () => { page++; render(); };
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector("[data-stock-audit-report]")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.stockAuditReport = "1";
    btn.textContent = "▤ تقرير حركة وتسويات المخزون";
    nav.appendChild(btn);

    nav.addEventListener("click", e => {
      const target = e.target.closest("[data-stock-audit-report]");
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      document.querySelectorAll("#nav button").forEach(x =>
        x.classList.remove("active")
      );
      target.classList.add("active");

      if (typeof activeTab !== "undefined") activeTab = "stock_audit_report";
      if ($("pageTitle")) $("pageTitle").textContent = "تقرير حركة وتسويات المخزون";

      load();
    }, true);
  }

  function addStyles() {
    if ($("opsAuditStyles")) return;

    const style = document.createElement("style");
    style.id = "opsAuditStyles";
    style.textContent = `
      .ops-audit{direction:rtl;color:var(--text,#263449)}
      .ops-audit-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}
      .ops-audit-head h2{margin:0 0 6px}
      .ops-audit-head p{margin:0;color:#718096}
      .ops-audit button{padding:9px 16px;border:0;border-radius:8px;background:#173b67;color:white;cursor:pointer}
      .ops-audit button:disabled{opacity:.4;cursor:not-allowed}
      .ops-audit-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:16px 0}
      .ops-audit-cards div{background:var(--card,#fff);border:1px solid #e5eaf0;border-radius:10px;padding:14px}
      .ops-audit-cards small{display:block;color:#718096;margin-bottom:8px}
      .ops-audit-cards strong{font-size:20px}
      #opsAuditSearch{width:100%;box-sizing:border-box;padding:11px;border:1px solid #dce3ec;border-radius:8px;margin-bottom:12px}
      .ops-audit-table-wrap{overflow:auto;background:var(--card,#fff);border-radius:10px}
      .ops-audit-table{width:100%;border-collapse:collapse;white-space:nowrap}
      .ops-audit-table th,.ops-audit-table td{padding:10px;border-bottom:1px solid #e8edf2;text-align:right;font-size:13px}
      .ops-audit-table th{background:#f2f5f9}
      .ops-audit-footer{display:flex;justify-content:center;align-items:center;gap:18px;padding:16px}
      @media(max-width:700px){.ops-audit-head{align-items:flex-start;flex-direction:column}}
    `;
    document.head.appendChild(style);
  }

  document.addEventListener("DOMContentLoaded", () => {
    addStyles();
    addNavigation();
  });
})();
