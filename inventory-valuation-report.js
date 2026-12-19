(function () {
  if (window.__OPS_INVENTORY_VALUATION_REPORT__) return;
  window.__OPS_INVENTORY_VALUATION_REPORT__ = true;

  const $ = id => document.getElementById(id);
  const db = () => window.db || window.supabaseClient || window.supabase;
  const company = () => window.companyId || window.currentCompanyId ||
    (typeof companyId !== "undefined" ? companyId : null);

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  }[c]));

  const num = v => Number(v || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  let rows = [];

  window.opsInventoryValuationReport = async function () {
    const client = db();
    const companyIdNow = company();

    if (!client || !companyIdNow) {
      alert("تعذر تحديد قاعدة البيانات أو الشركة الحالية.");
      return;
    }

    $("pageTitle").textContent = "تقييم المخزون";

    $("content").innerHTML = `
      <div class="ivr-page" dir="rtl">
        <div class="ivr-filters">
          <div>
            <label>المخزن</label>
            <select id="ivrWarehouse">
              <option value="">كل المخازن</option>
            </select>
          </div>
          <div>
            <label>الصنف</label>
            <select id="ivrItem">
              <option value="">كل الأصناف</option>
            </select>
          </div>
          <div class="ivr-actions">
            <button id="ivrSearch" class="ivr-primary">عرض التقرير</button>
            <button id="ivrExport">تصدير CSV</button>
          </div>
        </div>

        <div class="ivr-summary">
          <div class="ivr-card">
            <span>عدد الأصناف</span>
            <strong id="ivrCount">0</strong>
          </div>
          <div class="ivr-card">
            <span>إجمالي الكميات</span>
            <strong id="ivrQuantity">0</strong>
          </div>
          <div class="ivr-card">
            <span>إجمالي قيمة المخزون</span>
            <strong id="ivrValue">0.00</strong>
          </div>
        </div>

        <div class="ivr-table-wrap">
          <table class="ivr-table">
            <thead>
              <tr>
                <th>كود الصنف</th>
                <th>اسم الصنف</th>
                <th>كود المخزن</th>
                <th>اسم المخزن</th>
                <th>الكمية</th>
                <th>متوسط التكلفة</th>
                <th>قيمة المخزون</th>
                <th>آخر تحديث</th>
              </tr>
            </thead>
            <tbody id="ivrRows">
              <tr><td colspan="8">جاري تحميل التقرير...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    if (!$("ivrStyle")) {
      const style = document.createElement("style");
      style.id = "ivrStyle";
      style.textContent = `
        .ivr-page{padding:14px}
        .ivr-filters{display:flex;align-items:end;flex-wrap:wrap;gap:12px;padding:14px;background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px;margin-bottom:14px}
        .ivr-filters>div:not(.ivr-actions){display:flex;flex-direction:column;gap:6px;min-width:180px}
        .ivr-filters label{font-size:12px;color:var(--muted,#667085)}
        .ivr-filters select{height:38px;padding:5px 10px;border:1px solid var(--border,#d8dee9);border-radius:7px;background:var(--card,#fff);color:inherit}
        .ivr-actions{display:flex;gap:8px}
        .ivr-actions button{height:38px;padding:0 15px;border:1px solid var(--border,#d8dee9);border-radius:7px;cursor:pointer;background:var(--card,#fff);color:inherit}
        .ivr-actions .ivr-primary{background:#1769aa;color:white;border-color:#1769aa}
        .ivr-summary{display:grid;grid-template-columns:repeat(3,minmax(150px,1fr));gap:12px;margin-bottom:14px}
        .ivr-card{padding:16px;background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px;display:flex;flex-direction:column;gap:9px}
        .ivr-card span{font-size:12px;color:var(--muted,#667085)}
        .ivr-card strong{font-size:22px}
        .ivr-table-wrap{overflow:auto;max-height:calc(100vh - 310px);background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px}
        .ivr-table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:12px}
        .ivr-table th,.ivr-table td{padding:11px 10px;text-align:right;border-bottom:1px solid var(--border,#edf0f4)}
        .ivr-table th{position:sticky;top:0;background:var(--card,#f7f9fc);z-index:1}
        .ivr-table tbody tr:hover{background:rgba(23,105,170,.05)}
        .ivr-table tfoot{font-weight:bold;background:var(--card,#f7f9fc)}
        @media(max-width:750px){.ivr-summary{grid-template-columns:1fr}}
      `;
      document.head.appendChild(style);
    }

    async function loadFilters() {
      const [wr, ir] = await Promise.all([
        client.from("warehouses")
          .select("id,code,name")
          .eq("company_id", companyIdNow)
          .order("name"),
        client.from("items")
          .select("id,code,name")
          .eq("company_id", companyIdNow)
          .order("name")
      ]);

      if (wr.error) throw wr.error;
      if (ir.error) throw ir.error;

      $("ivrWarehouse").innerHTML =
        '<option value="">كل المخازن</option>' +
        (wr.data || []).map(x =>
          `<option value="${esc(x.id)}">${esc(x.code)} - ${esc(x.name)}</option>`
        ).join("");

      $("ivrItem").innerHTML =
        '<option value="">كل الأصناف</option>' +
        (ir.data || []).map(x =>
          `<option value="${esc(x.id)}">${esc(x.code)} - ${esc(x.name)}</option>`
        ).join("");
    }

    async function loadReport() {
      $("ivrSearch").disabled = true;
      $("ivrRows").innerHTML =
        '<tr><td colspan="8">جاري تحميل البيانات...</td></tr>';

      try {
        const { data, error } = await client.rpc(
          "ops_inventory_valuation_report",
          {
            p_company_id: companyIdNow,
            p_warehouse_id: $("ivrWarehouse").value || null,
            p_item_id: $("ivrItem").value || null
          }
        );

        if (error) throw error;

        rows = data || [];
        render();
      } catch (e) {
        console.error(e);
        $("ivrRows").innerHTML =
          `<tr><td colspan="8">${esc(e.message || "تعذر تحميل التقرير")}</td></tr>`;
      } finally {
        $("ivrSearch").disabled = false;
      }
    }

    function render() {
      const quantity = rows.reduce((s, r) => s + Number(r.quantity || 0), 0);
      const value = rows.reduce((s, r) => s + Number(r.stock_value || 0), 0);

      $("ivrCount").textContent = rows.length.toLocaleString("en-US");
      $("ivrQuantity").textContent = num(quantity);
      $("ivrValue").textContent = num(value);

      if (!rows.length) {
        $("ivrRows").innerHTML =
          '<tr><td colspan="8">لا توجد أرصدة مخزون.</td></tr>';
        return;
      }

      $("ivrRows").innerHTML = rows.map(r => `
        <tr>
          <td>${esc(r.item_code)}</td>
          <td>${esc(r.item_name)}</td>
          <td>${esc(r.warehouse_code)}</td>
          <td>${esc(r.warehouse_name)}</td>
          <td>${num(r.quantity)}</td>
          <td>${num(r.average_cost)}</td>
          <td><strong>${num(r.stock_value)}</strong></td>
          <td>${esc(r.updated_at ? new Date(r.updated_at).toLocaleString("ar-EG") : "-")}</td>
        </tr>
      `).join("") + `
        <tr style="font-weight:bold;background:var(--card,#f7f9fc)">
          <td colspan="4">الإجمالي</td>
          <td>${num(quantity)}</td>
          <td>-</td>
          <td>${num(value)}</td>
          <td>-</td>
        </tr>
      `;
    }

    function exportCsv() {
      if (!rows.length) {
        alert("لا توجد بيانات للتصدير.");
        return;
      }

      const headers = [
        "كود الصنف", "اسم الصنف", "كود المخزن", "اسم المخزن",
        "الكمية", "متوسط التكلفة", "قيمة المخزون", "آخر تحديث"
      ];

      const fields = [
        "item_code", "item_name", "warehouse_code", "warehouse_name",
        "quantity", "average_cost", "stock_value", "updated_at"
      ];

      const cell = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';

      const csv = "\uFEFF" + [
        headers.map(cell).join(","),
        ...rows.map(r => fields.map(f => cell(r[f])).join(","))
      ].join("\r\n");

      const blob = new Blob([csv], {type:"text/csv;charset=utf-8;"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "تقييم-المخزون.csv";
      a.click();
      URL.revokeObjectURL(url);
    }

    $("ivrSearch").onclick = loadReport;
    $("ivrExport").onclick = exportCsv;

    try {
      await loadFilters();
      await loadReport();
    } catch (e) {
      console.error(e);
      $("ivrRows").innerHTML =
        `<tr><td colspan="8">${esc(e.message || "تعذر تحميل قوائم التقرير")}</td></tr>`;
    }
  };

  function addNavigation() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector('[data-ivr-entry="1"]')) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.ivrEntry = "1";
    button.textContent = "▥ تقييم المخزون";

    const anchor = nav.querySelector('[data-iml-entry="1"]') ||
      nav.querySelector('[data-tab="stock_movements"]');

    if (anchor && anchor.parentElement !== nav) {
      anchor.parentElement.appendChild(button);
    } else {
      nav.appendChild(button);
    }

    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(b => b.classList.remove("active"));
      button.classList.add("active");

      window.opsInventoryValuationReport();
    }, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }

  window.addEventListener("load", addNavigation);
})();