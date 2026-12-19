(function () {
  if (window.__OPS_INVENTORY_MOVEMENTS_LEDGER__) return;
  window.__OPS_INVENTORY_MOVEMENTS_LEDGER__ = true;

  const $ = id => document.getElementById(id);

  function getClient() {
    return window.db || window.supabaseClient || window.supabase;
  }

  function getCompany() {
    return window.companyId || window.currentCompanyId ||
      (typeof companyId !== "undefined" ? companyId : null);
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function fmt(value) {
    return Number(value || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function movementName(type) {
    const names = {
      opening: "رصيد افتتاحي",
      purchase: "مشتريات",
      sale: "مبيعات",
      purchase_return: "مردود مشتريات",
      sales_return: "مردود مبيعات",
      transfer_in: "تحويل وارد",
      transfer_out: "تحويل صادر",
      adjustment: "تسوية مخزون"
    };
    return names[type] || type || "غير محدد";
  }

  function documentName(type) {
    const names = {
      sale: "فاتورة مبيعات",
      purchase: "فاتورة مشتريات",
      sales_return: "مردود مبيعات",
      purchase_return: "مردود مشتريات",
      receipt: "سند قبض",
      payment: "سند صرف"
    };
    return names[type] || type || "-";
  }

  window.opsInventoryMovementsLedger = async function () {
    const db = getClient();
    const company = getCompany();

    if (!db || !company) {
      alert("تعذر الاتصال بقاعدة البيانات أو تحديد الشركة الحالية.");
      return;
    }

    const content = $("content");
    if (!content) {
      alert("منطقة عرض الصفحات غير موجودة.");
      return;
    }

    $("pageTitle").textContent = "كارت الصنف وحركة المخزون";

    content.innerHTML = `
      <div class="ops-ledger-page" dir="rtl">
        <div class="ops-ledger-toolbar">
          <div>
            <label>من تاريخ</label>
            <input type="date" id="imlFrom" value="${today().slice(0, 8)}01">
          </div>
          <div>
            <label>إلى تاريخ</label>
            <input type="date" id="imlTo" value="${today()}">
          </div>
          <div>
            <label>الصنف</label>
            <select id="imlItem">
              <option value="">كل الأصناف</option>
            </select>
          </div>
          <div>
            <label>المخزن</label>
            <select id="imlWarehouse">
              <option value="">كل المخازن</option>
            </select>
          </div>
          <div class="ops-ledger-actions">
            <button id="imlSearch" class="primary">عرض التقرير</button>
            <button id="imlExport">تصدير Excel CSV</button>
          </div>
        </div>

        <div class="ops-ledger-kpis">
          <div class="ops-ledger-card">
            <span>عدد الحركات</span>
            <strong id="imlCount">0</strong>
          </div>
          <div class="ops-ledger-card">
            <span>إجمالي الوارد</span>
            <strong id="imlIn">0</strong>
          </div>
          <div class="ops-ledger-card">
            <span>إجمالي المنصرف</span>
            <strong id="imlOut">0</strong>
          </div>
          <div class="ops-ledger-card">
            <span>صافي الحركة</span>
            <strong id="imlNet">0</strong>
          </div>
        </div>

        <div class="ops-ledger-table-wrap">
          <table class="ops-ledger-table">
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>كود الصنف</th>
                <th>اسم الصنف</th>
                <th>المخزن</th>
                <th>نوع الحركة</th>
                <th>المستند</th>
                <th>رقم المستند</th>
                <th>رصيد أول الحركة</th>
                <th>وارد</th>
                <th>منصرف</th>
                <th>تكلفة الوحدة</th>
                <th>قيمة الوارد</th>
                <th>قيمة المنصرف</th>
                <th>الرصيد بعد الحركة</th>
                <th>ملاحظات</th>
              </tr>
            </thead>
            <tbody id="imlRows">
              <tr><td colspan="15">حدد الفترة واضغط عرض التقرير.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    const styleId = "ops-inventory-movements-ledger-style";
    if (!document.getElementById(styleId)) {
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = `
        .ops-ledger-page{padding:14px;color:var(--text,#263247)}
        .ops-ledger-toolbar{display:flex;flex-wrap:wrap;align-items:end;gap:12px;background:var(--card,#fff);padding:14px;border:1px solid var(--border,#e5e9f0);border-radius:12px;margin-bottom:14px}
        .ops-ledger-toolbar>div{display:flex;flex-direction:column;gap:6px;min-width:145px}
        .ops-ledger-toolbar label{font-size:12px;color:var(--muted,#667085)}
        .ops-ledger-toolbar input,.ops-ledger-toolbar select{height:38px;border:1px solid var(--border,#d8dee9);border-radius:7px;padding:5px 9px;background:var(--card,#fff);color:inherit}
        .ops-ledger-actions{display:flex;flex-direction:row!important;gap:8px}
        .ops-ledger-actions button{height:38px;border:1px solid var(--border,#d8dee9);border-radius:7px;padding:0 14px;cursor:pointer;background:var(--card,#fff);color:inherit}
        .ops-ledger-actions .primary{background:#1769aa;color:white;border-color:#1769aa}
        .ops-ledger-kpis{display:grid;grid-template-columns:repeat(4,minmax(130px,1fr));gap:10px;margin-bottom:14px}
        .ops-ledger-card{background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:8px}
        .ops-ledger-card span{font-size:12px;color:var(--muted,#667085)}
        .ops-ledger-card strong{font-size:21px;font-weight:700}
        .ops-ledger-table-wrap{overflow:auto;background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px;max-height:calc(100vh - 330px)}
        .ops-ledger-table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:12px}
        .ops-ledger-table th,.ops-ledger-table td{padding:10px 9px;border-bottom:1px solid var(--border,#edf0f4);text-align:right}
        .ops-ledger-table th{position:sticky;top:0;background:var(--card,#f7f9fc);z-index:1}
        .ops-ledger-table tbody tr:hover{background:rgba(23,105,170,.05)}
        .ops-ledger-empty{text-align:center!important;padding:28px!important;color:var(--muted,#667085)}
        @media(max-width:800px){.ops-ledger-kpis{grid-template-columns:repeat(2,minmax(120px,1fr))}}
      `;
      document.head.appendChild(style);
    }

    let reportRows = [];

    async function loadFilters() {
      const [itemsResult, warehousesResult] = await Promise.all([
        db.from("items")
          .select("id,code,name")
          .eq("company_id", company)
          .order("name"),
        db.from("warehouses")
          .select("id,code,name")
          .eq("company_id", company)
          .order("name")
      ]);

      if (itemsResult.error) throw itemsResult.error;
      if (warehousesResult.error) throw warehousesResult.error;

      $("imlItem").innerHTML =
        '<option value="">كل الأصناف</option>' +
        (itemsResult.data || []).map(x =>
          `<option value="${esc(x.id)}">${esc(x.code)} - ${esc(x.name)}</option>`
        ).join("");

      $("imlWarehouse").innerHTML =
        '<option value="">كل المخازن</option>' +
        (warehousesResult.data || []).map(x =>
          `<option value="${esc(x.id)}">${esc(x.code)} - ${esc(x.name)}</option>`
        ).join("");
    }

    async function loadReport() {
      const from = $("imlFrom").value;
      const to = $("imlTo").value;

      if (!from || !to || from > to) {
        alert("حدد فترة زمنية صحيحة.");
        return;
      }

      $("imlSearch").disabled = true;
      $("imlRows").innerHTML =
        '<tr><td colspan="15" class="ops-ledger-empty">جاري تحميل التقرير...</td></tr>';

      try {
        const { data, error } = await db.rpc(
          "ops_inventory_movements_ledger",
          {
            p_company_id: company,
            p_from_date: from,
            p_to_date: to,
            p_item_id: $("imlItem").value || null,
            p_warehouse_id: $("imlWarehouse").value || null
          }
        );

        if (error) throw error;

        reportRows = data || [];
        renderRows();
      } catch (error) {
        console.error("Inventory movements ledger:", error);
        $("imlRows").innerHTML =
          `<tr><td colspan="15" class="ops-ledger-empty">${esc(error.message || "حدث خطأ أثناء تحميل التقرير")}</td></tr>`;
      } finally {
        $("imlSearch").disabled = false;
      }
    }

    function renderRows() {
      const rows = reportRows;

      $("imlCount").textContent = rows.length.toLocaleString("en-US");

      const totalIn = rows.reduce((s, r) => s + Number(r.quantity_in || 0), 0);
      const totalOut = rows.reduce((s, r) => s + Number(r.quantity_out || 0), 0);

      $("imlIn").textContent = fmt(totalIn);
      $("imlOut").textContent = fmt(totalOut);
      $("imlNet").textContent = fmt(totalIn - totalOut);

      if (!rows.length) {
        $("imlRows").innerHTML =
          '<tr><td colspan="15" class="ops-ledger-empty">لا توجد حركات في الفترة المحددة.</td></tr>';
        return;
      }

      $("imlRows").innerHTML = rows.map(r => `
        <tr>
          <td>${esc(r.movement_date)}</td>
          <td>${esc(r.item_code)}</td>
          <td>${esc(r.item_name)}</td>
          <td>${esc(r.warehouse_name || "-")}</td>
          <td>${esc(movementName(r.movement_type))}</td>
          <td>${esc(documentName(r.document_type))}</td>
          <td>${esc(r.document_number || "-")}</td>
          <td>${fmt(r.opening_quantity)}</td>
          <td>${fmt(r.quantity_in)}</td>
          <td>${fmt(r.quantity_out)}</td>
          <td>${fmt(r.unit_cost)}</td>
          <td>${fmt(r.inbound_value)}</td>
          <td>${fmt(r.outbound_value)}</td>
          <td><strong>${fmt(r.closing_quantity)}</strong></td>
          <td>${esc(r.notes)}</td>
        </tr>
      `).join("");
    }

    function exportCsv() {
      if (!reportRows.length) {
        alert("لا توجد بيانات لتصديرها.");
        return;
      }

      const headers = [
        "التاريخ", "كود الصنف", "اسم الصنف", "المخزن",
        "نوع الحركة", "نوع المستند", "رقم المستند",
        "رصيد أول الحركة", "وارد", "منصرف", "تكلفة الوحدة",
        "قيمة الوارد", "قيمة المنصرف", "الرصيد بعد الحركة", "ملاحظات"
      ];

      const fields = [
        "movement_date", "item_code", "item_name", "warehouse_name",
        "movement_type", "document_type", "document_number",
        "opening_quantity", "quantity_in", "quantity_out", "unit_cost",
        "inbound_value", "outbound_value", "closing_quantity", "notes"
      ];

      const csvCell = value =>
        '"' + String(value ?? "").replace(/"/g, '""') + '"';

      const csv = "\uFEFF" + [
        headers.map(csvCell).join(","),
        ...reportRows.map(r => fields.map(f => csvCell(
          f === "movement_type" ? movementName(r[f]) :
          f === "document_type" ? documentName(r[f]) : r[f]
        )).join(","))
      ].join("\r\n");

      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `حركة-المخزون-${$("imlFrom").value}-${$("imlTo").value}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }

    $("imlSearch").onclick = loadReport;
    $("imlExport").onclick = exportCsv;

    try {
      await loadFilters();
    } catch (error) {
      console.error(error);
      alert("تعذر تحميل قوائم الأصناف والمخازن: " + (error.message || error));
    }
  };

  function addNavigation() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector('[data-iml-entry="1"]')) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.imlEntry = "1";
    button.textContent = "▤ كارت الصنف وحركة المخزون";

    const group = nav.querySelector('[data-tab="stock_movements"]')?.parentElement;
    (group || nav).appendChild(button);

    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(b => b.classList.remove("active"));
      button.classList.add("active");

      if (typeof window.opsInventoryMovementsLedger === "function") {
        window.opsInventoryMovementsLedger();
      }
    }, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }

  window.addEventListener("load", addNavigation);
})();