(function () {
  if (window.__OPS_INVENTORY_BALANCE_REPORT__) return;
  window.__OPS_INVENTORY_BALANCE_REPORT__ = true;

  const $ = id => document.getElementById(id);

  function client() {
    return window.db || window.supabaseClient || window.supabase;
  }

  function company() {
    return window.companyId || window.currentCompanyId ||
      (typeof companyId !== "undefined" ? companyId : null);
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function num(v) {
    return Number(v || 0);
  }

  function fmt(v) {
    return num(v).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  window.opsInventoryBalanceReport = async function () {
    const db = client();
    const companyId = company();

    if (!db || !companyId) {
      alert("تعذر الاتصال بقاعدة البيانات أو تحديد الشركة.");
      return;
    }

    const content = $("content");
    if (!content) return;

    if ($("pageTitle")) {
      $("pageTitle").textContent = "أرصدة المخزون وقيمة البضاعة";
    }

    content.innerHTML = `
      <div class="ops-ibr" dir="rtl">
        <div class="ops-ibr-filters">
          <div>
            <label>المخزن</label>
            <select id="ibrWarehouse">
              <option value="">كل المخازن</option>
            </select>
          </div>
          <div>
            <label>الصنف</label>
            <select id="ibrItem">
              <option value="">كل الأصناف</option>
            </select>
          </div>
          <div class="ops-ibr-buttons">
            <button id="ibrLoad" class="primary">عرض الأرصدة</button>
            <button id="ibrExport">تصدير CSV</button>
          </div>
        </div>

        <div class="ops-ibr-summary">
          <div><span>عدد الأصناف والمخازن</span><strong id="ibrCount">0</strong></div>
          <div><span>إجمالي الكمية</span><strong id="ibrQty">0</strong></div>
          <div><span>إجمالي قيمة المخزون</span><strong id="ibrValue">0</strong></div>
        </div>

        <div class="ops-ibr-table-wrap">
          <table class="ops-ibr-table">
            <thead>
              <tr>
                <th>#</th>
                <th>كود المخزن</th>
                <th>اسم المخزن</th>
                <th>كود الصنف</th>
                <th>اسم الصنف</th>
                <th>الكمية</th>
                <th>متوسط التكلفة</th>
                <th>قيمة المخزون</th>
                <th>آخر تحديث</th>
              </tr>
            </thead>
            <tbody id="ibrRows">
              <tr><td colspan="9">جاري تحميل البيانات...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    const styleId = "ops-ibr-style";
    if (!document.getElementById(styleId)) {
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = `
        .ops-ibr{padding:14px;color:var(--text,#263247)}
        .ops-ibr-filters{display:flex;align-items:end;flex-wrap:wrap;gap:12px;padding:14px;margin-bottom:14px;background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px}
        .ops-ibr-filters>div:not(.ops-ibr-buttons){display:flex;flex-direction:column;gap:6px;min-width:190px}
        .ops-ibr label{font-size:12px;color:var(--muted,#667085)}
        .ops-ibr select{height:38px;padding:5px 9px;border:1px solid var(--border,#d8dee9);border-radius:7px;background:var(--card,#fff);color:inherit}
        .ops-ibr-buttons{display:flex;gap:8px}
        .ops-ibr button{height:38px;padding:0 14px;border:1px solid var(--border,#d8dee9);border-radius:7px;background:var(--card,#fff);color:inherit;cursor:pointer}
        .ops-ibr button.primary{background:#1769aa;border-color:#1769aa;color:#fff}
        .ops-ibr-summary{display:grid;grid-template-columns:repeat(3,minmax(140px,1fr));gap:10px;margin-bottom:14px}
        .ops-ibr-summary>div{display:flex;flex-direction:column;gap:8px;padding:14px;border:1px solid var(--border,#e5e9f0);border-radius:10px;background:var(--card,#fff)}
        .ops-ibr-summary span{font-size:12px;color:var(--muted,#667085)}
        .ops-ibr-summary strong{font-size:21px}
        .ops-ibr-table-wrap{max-height:calc(100vh - 320px);overflow:auto;border:1px solid var(--border,#e5e9f0);border-radius:10px;background:var(--card,#fff)}
        .ops-ibr-table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:12px}
        .ops-ibr-table th,.ops-ibr-table td{padding:10px;border-bottom:1px solid var(--border,#edf0f4);text-align:right}
        .ops-ibr-table th{position:sticky;top:0;background:var(--card,#f7f9fc);z-index:1}
        .ops-ibr-table tr:hover{background:rgba(23,105,170,.05)}
        @media(max-width:750px){.ops-ibr-summary{grid-template-columns:1fr}}
      `;
      document.head.appendChild(style);
    }

    let rows = [];

    async function loadLists() {
      const [wr, ir] = await Promise.all([
        db.from("warehouses")
          .select("id,code,name")
          .eq("company_id", companyId)
          .order("name"),
        db.from("items")
          .select("id,code,name")
          .eq("company_id", companyId)
          .order("name")
      ]);

      if (wr.error) throw wr.error;
      if (ir.error) throw ir.error;

      $("ibrWarehouse").innerHTML =
        '<option value="">كل المخازن</option>' +
        (wr.data || []).map(x =>
          `<option value="${esc(x.id)}">${esc(x.code)} - ${esc(x.name)}</option>`
        ).join("");

      $("ibrItem").innerHTML =
        '<option value="">كل الأصناف</option>' +
        (ir.data || []).map(x =>
          `<option value="${esc(x.id)}">${esc(x.code)} - ${esc(x.name)}</option>`
        ).join("");
    }

    async function loadReport() {
      $("ibrLoad").disabled = true;
      $("ibrRows").innerHTML =
        '<tr><td colspan="9">جاري تحميل الأرصدة...</td></tr>';

      try {
        const { data, error } = await db.rpc(
          "ops_inventory_balance_report",
          {
            p_company_id: companyId,
            p_warehouse_id: $("ibrWarehouse").value || null,
            p_item_id: $("ibrItem").value || null
          }
        );

        if (error) throw error;

        rows = data || [];
        render();
      } catch (e) {
        console.error("Inventory balance report:", e);
        $("ibrRows").innerHTML =
          `<tr><td colspan="9">${esc(e.message || "تعذر تحميل التقرير")}</td></tr>`;
      } finally {
        $("ibrLoad").disabled = false;
      }
    }

    function render() {
      const totalQty = rows.reduce((s, r) => s + num(r.quantity), 0);
      const totalValue = rows.reduce((s, r) => s + num(r.stock_value), 0);

      $("ibrCount").textContent = rows.length.toLocaleString("en-US");
      $("ibrQty").textContent = fmt(totalQty);
      $("ibrValue").textContent = fmt(totalValue);

      if (!rows.length) {
        $("ibrRows").innerHTML =
          '<tr><td colspan="9">لا توجد أرصدة مخزون مطابقة للتصفية.</td></tr>';
        return;
      }

      $("ibrRows").innerHTML = rows.map((r, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${esc(r.warehouse_code)}</td>
          <td>${esc(r.warehouse_name)}</td>
          <td>${esc(r.item_code)}</td>
          <td>${esc(r.item_name)}</td>
          <td>${fmt(r.quantity)}</td>
          <td>${fmt(r.average_cost)}</td>
          <td><strong>${fmt(r.stock_value)}</strong></td>
          <td>${esc(r.updated_at ? new Date(r.updated_at).toLocaleString("ar-EG") : "-")}</td>
        </tr>
      `).join("");
    }

    function exportCsv() {
      if (!rows.length) {
        alert("لا توجد بيانات لتصديرها.");
        return;
      }

      const headers = [
        "كود المخزن", "اسم المخزن", "كود الصنف", "اسم الصنف",
        "الكمية", "متوسط التكلفة", "قيمة المخزون", "آخر تحديث"
      ];

      const fields = [
        "warehouse_code", "warehouse_name", "item_code", "item_name",
        "quantity", "average_cost", "stock_value", "updated_at"
      ];

      const cell = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';

      const csv = "\uFEFF" + [
        headers.map(cell).join(","),
        ...rows.map(r => fields.map(f => cell(r[f])).join(","))
      ].join("\r\n");

      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "أرصدة-المخزون.csv";
      a.click();
      URL.revokeObjectURL(url);
    }

    $("ibrLoad").onclick = loadReport;
    $("ibrExport").onclick = exportCsv;

    try {
      await loadLists();
      await loadReport();
    } catch (e) {
      console.error(e);
      $("ibrRows").innerHTML =
        `<tr><td colspan="9">${esc(e.message || "تعذر تحميل القوائم")}</td></tr>`;
    }
  };

  function addNavigation() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector('[data-ibr-entry="1"]')) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.ibrEntry = "1";
    button.textContent = "▥ أرصدة المخزون وقيمة البضاعة";

    const anchor = nav.querySelector('[data-tab="stock_movements"]');
    if (anchor) anchor.insertAdjacentElement("afterend", button);
    else nav.appendChild(button);

    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(b => b.classList.remove("active"));
      button.classList.add("active");

      window.opsInventoryBalanceReport();
    }, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }

  window.addEventListener("load", addNavigation);
})();