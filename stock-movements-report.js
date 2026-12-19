(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let movements = [];
  let items = [];
  let warehouses = [];

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));

  const fmt = v => Number(v || 0).toLocaleString("en-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const qty = v => Number(v || 0).toLocaleString("en-EG", {
    maximumFractionDigits: 3
  });

  const types = {
    opening: "رصيد افتتاحي",
    purchase: "مشتريات",
    sale: "مبيعات",
    purchase_return: "مردود مشتريات",
    sales_return: "مردود مبيعات",
    transfer_in: "تحويل وارد",
    transfer_out: "تحويل صادر",
    adjustment: "تسوية جرد"
  };

  async function loadData() {
    const [m, i, w] = await Promise.all([
      db.from("stock_movements")
        .select("id,item_id,warehouse_id,document_id,transfer_id,movement_type,movement_date,quantity_in,quantity_out,unit_cost,notes")
        .eq("company_id", companyId)
        .order("movement_date", { ascending: false })
        .limit(5000),

      db.from("items")
        .select("id,code,name")
        .eq("company_id", companyId),

      db.from("warehouses")
        .select("id,code,name")
        .eq("company_id", companyId)
    ]);

    if (m.error) throw m.error;
    if (i.error) throw i.error;
    if (w.error) throw w.error;

    items = i.data || [];
    warehouses = w.data || [];

    const itemMap = new Map(items.map(x => [x.id, x]));
    const warehouseMap = new Map(warehouses.map(x => [x.id, x]));

    movements = (m.data || []).map(x => ({
      ...x,
      item: itemMap.get(x.item_id),
      warehouse: warehouseMap.get(x.warehouse_id),
      amount: Number(x.quantity_in || 0) * Number(x.unit_cost || 0) +
              Number(x.quantity_out || 0) * Number(x.unit_cost || 0)
    }));
  }

  function render() {
    $("pageTitle").textContent = "حركة المخزون";

    $("content").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:16px">
        <div>
          <h2 style="margin:0">تقرير حركة المخزون</h2>
          <small style="color:#718096">سجل الوارد والمنصرف لجميع المخازن</small>
        </div>
        <button id="smRefresh" type="button">↻ تحديث</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:16px">
        <div style="background:white;padding:15px;border:1px solid #e5e7eb;border-radius:10px">
          <small>عدد الحركات</small>
          <h2 id="smCount">0</h2>
        </div>
        <div style="background:white;padding:15px;border:1px solid #e5e7eb;border-radius:10px">
          <small>إجمالي الوارد</small>
          <h2 id="smIn">0</h2>
        </div>
        <div style="background:white;padding:15px;border:1px solid #e5e7eb;border-radius:10px">
          <small>إجمالي المنصرف</small>
          <h2 id="smOut">0</h2>
        </div>
      </div>

      <div style="background:white;padding:14px;border:1px solid #e5e7eb;border-radius:10px;margin-bottom:14px">
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">
          <label>من تاريخ
            <input id="smFrom" type="date" style="display:block;width:100%;padding:9px;margin-top:5px">
          </label>
          <label>إلى تاريخ
            <input id="smTo" type="date" style="display:block;width:100%;padding:9px;margin-top:5px">
          </label>
          <label>المخزن
            <select id="smWarehouse" style="display:block;width:100%;padding:9px;margin-top:5px">
              <option value="">كل المخازن</option>
              ${warehouses.map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("")}
            </select>
          </label>
          <label>نوع الحركة
            <select id="smType" style="display:block;width:100%;padding:9px;margin-top:5px">
              <option value="">كل الحركات</option>
              ${Object.entries(types).map(([k,v]) => `<option value="${k}">${v}</option>`).join("")}
            </select>
          </label>
        </div>
        <div style="margin-top:10px">
          <input id="smSearch" placeholder="بحث بكود الصنف أو اسمه أو الملاحظات..." style="width:100%;padding:10px;border:1px solid #ddd;border-radius:8px">
        </div>
      </div>

      <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;overflow:auto">
        <table style="width:100%;min-width:1050px;border-collapse:collapse">
          <thead>
            <tr style="background:#f4f7fb;text-align:right">
              <th style="padding:10px">التاريخ</th>
              <th style="padding:10px">الصنف</th>
              <th style="padding:10px">المخزن</th>
              <th style="padding:10px">نوع الحركة</th>
              <th style="padding:10px">الوارد</th>
              <th style="padding:10px">المنصرف</th>
              <th style="padding:10px">تكلفة الوحدة</th>
              <th style="padding:10px">القيمة</th>
              <th style="padding:10px">ملاحظات</th>
            </tr>
          </thead>
          <tbody id="smRows"></tbody>
        </table>
        <div id="smEmpty" style="display:none;padding:25px;text-align:center;color:#718096">
          لا توجد حركات مطابقة للفلاتر
        </div>
      </div>
    `;

    ["smFrom","smTo","smWarehouse","smType","smSearch"].forEach(id => {
      $(id).addEventListener("input", draw);
      $(id).addEventListener("change", draw);
    });

    $("smRefresh").onclick = async () => {
      try {
        await loadData();
        render();
      } catch (e) {
        alert(e.message);
      }
    };

    draw();
  }

  function draw() {
    const from = $("smFrom").value;
    const to = $("smTo").value;
    const warehouse = $("smWarehouse").value;
    const type = $("smType").value;
    const search = $("smSearch").value.trim().toLowerCase();

    const filtered = movements.filter(m => {
      const date = m.movement_date || "";
      if (from && date < from) return false;
      if (to && date > to) return false;
      if (warehouse && m.warehouse_id !== warehouse) return false;
      if (type && m.movement_type !== type) return false;

      const text = [
        m.item?.name,
        m.item?.code,
        m.notes,
        m.warehouse?.name
      ].join(" ").toLowerCase();

      return !search || text.includes(search);
    });

    const totalIn = filtered.reduce((s, m) => s + Number(m.quantity_in || 0), 0);
    const totalOut = filtered.reduce((s, m) => s + Number(m.quantity_out || 0), 0);

    $("smCount").textContent = filtered.length;
    $("smIn").textContent = qty(totalIn);
    $("smOut").textContent = qty(totalOut);

    $("smRows").innerHTML = filtered.map(m => `
      <tr style="border-bottom:1px solid #edf0f4">
        <td style="padding:10px">${esc(m.movement_date)}</td>
        <td style="padding:10px">${esc(m.item?.code || "")} - ${esc(m.item?.name || "صنف غير معروف")}</td>
        <td style="padding:10px">${esc(m.warehouse?.name || "—")}</td>
        <td style="padding:10px">${esc(types[m.movement_type] || m.movement_type)}</td>
        <td style="padding:10px;color:#15803d">${qty(m.quantity_in)}</td>
        <td style="padding:10px;color:#dc2626">${qty(m.quantity_out)}</td>
        <td style="padding:10px">${fmt(m.unit_cost)}</td>
        <td style="padding:10px">${fmt(m.amount)}</td>
        <td style="padding:10px">${esc(m.notes)}</td>
      </tr>
    `).join("");

    $("smEmpty").style.display = filtered.length ? "none" : "block";
  }

  async function openPage() {
    try {
      await loadData();
      render();
    } catch (e) {
      alert("تعذر تحميل حركة المخزون: " + e.message);
    }
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector("[data-stock-movement-report]")) return;

    const countButton = nav.querySelector("[data-stock-count-entry]");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.stockMovementReport = "1";
    button.textContent = "⇄ تقرير حركة المخزون";

    if (countButton) countButton.insertAdjacentElement("afterend", button);
    else nav.appendChild(button);

    nav.addEventListener("click", event => {
      const target = event.target.closest("[data-stock-movement-report]");
      if (!target) return;
      event.preventDefault();
      event.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(x => x.classList.remove("active"));
      target.classList.add("active");
      openPage();
    }, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }
})();