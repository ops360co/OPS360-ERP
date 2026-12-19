(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let rows = [];
  let warehouses = [];
  let filterWarehouse = "";
  let searchText = "";

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));

  const money = v => Number(v || 0).toLocaleString("en-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const qty = v => Number(v || 0).toLocaleString("en-EG", {
    maximumFractionDigits: 3
  });

  const notify = msg => {
    if (typeof toast === "function") toast(msg);
    else alert(msg);
  };

  async function loadData() {
    const [stockResult, itemResult, warehouseResult] = await Promise.all([
      db.from("warehouse_stocks")
        .select("warehouse_id,item_id,quantity,average_cost")
        .eq("company_id", companyId)
        .limit(10000),

      db.from("items")
        .select("id,code,name")
        .eq("company_id", companyId)
        .limit(10000),

      db.from("warehouses")
        .select("id,code,name")
        .eq("company_id", companyId)
        .order("name")
    ]);

    if (stockResult.error) throw stockResult.error;
    if (itemResult.error) throw itemResult.error;
    if (warehouseResult.error) throw warehouseResult.error;

    const itemMap = new Map((itemResult.data || []).map(x => [x.id, x]));
    const warehouseMap = new Map((warehouseResult.data || []).map(x => [x.id, x]));

    warehouses = warehouseResult.data || [];

    rows = (stockResult.data || []).map(s => {
      const item = itemMap.get(s.item_id);
      const warehouse = warehouseMap.get(s.warehouse_id);

      return {
        item_id: s.item_id,
        warehouse_id: s.warehouse_id,
        item_code: item?.code || "",
        item_name: item?.name || "صنف غير معروف",
        warehouse_name: warehouse?.name || "مخزن غير معروف",
        quantity: Number(s.quantity || 0),
        average_cost: Number(s.average_cost || 0),
        total: Number(s.quantity || 0) * Number(s.average_cost || 0)
      };
    });
  }

  function render() {
    $("pageTitle").textContent = "أرصدة المخازن";

    $("content").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px">
        <div>
          <h2 style="margin:0">أرصدة المخازن</h2>
          <small style="color:#718096">الكميات والتكلفة والقيمة الحالية للمخزون</small>
        </div>
        <button id="sbRefresh" type="button">↻ تحديث الأرصدة</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:16px">
        <div style="background:white;padding:16px;border:1px solid #e5e7eb;border-radius:10px">
          <small>عدد الأصناف</small>
          <h2 id="sbItems" style="margin:8px 0">0</h2>
        </div>
        <div style="background:white;padding:16px;border:1px solid #e5e7eb;border-radius:10px">
          <small>إجمالي الكميات</small>
          <h2 id="sbQty" style="margin:8px 0">0</h2>
        </div>
        <div style="background:white;padding:16px;border:1px solid #e5e7eb;border-radius:10px">
          <small>قيمة المخزون</small>
          <h2 id="sbValue" style="margin:8px 0">0.00</h2>
        </div>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <select id="sbWarehouse" style="min-width:190px;padding:10px;border:1px solid #ddd;border-radius:8px">
          <option value="">كل المخازن</option>
          ${warehouses.map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("")}
        </select>
        <input id="sbSearch" placeholder="بحث بكود أو اسم الصنف..." style="flex:1;min-width:200px;padding:10px;border:1px solid #ddd;border-radius:8px">
      </div>

      <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;overflow:auto">
        <table style="width:100%;min-width:750px;border-collapse:collapse">
          <thead>
            <tr style="background:#f4f7fb;text-align:right">
              <th style="padding:12px">كود الصنف</th>
              <th style="padding:12px">اسم الصنف</th>
              <th style="padding:12px">المخزن</th>
              <th style="padding:12px">الكمية</th>
              <th style="padding:12px">متوسط التكلفة</th>
              <th style="padding:12px">إجمالي القيمة</th>
            </tr>
          </thead>
          <tbody id="sbRows"></tbody>
        </table>
        <div id="sbEmpty" style="display:none;padding:25px;text-align:center;color:#718096">
          لا توجد أرصدة مطابقة
        </div>
      </div>
    `;

    $("sbWarehouse").value = filterWarehouse;
    $("sbSearch").value = searchText;

    $("sbWarehouse").onchange = () => {
      filterWarehouse = $("sbWarehouse").value;
      drawRows();
    };

    $("sbSearch").oninput = () => {
      searchText = $("sbSearch").value.trim().toLowerCase();
      drawRows();
    };

    $("sbRefresh").onclick = async () => {
      try {
        $("sbRefresh").disabled = true;
        await loadData();
        render();
        notify("تم تحديث أرصدة المخازن.");
      } catch (e) {
        notify(e.message);
      }
    };

    drawRows();
  }

  function drawRows() {
    const filtered = rows.filter(r => {
      const warehouseMatch = !filterWarehouse || r.warehouse_id === filterWarehouse;
      const searchMatch = !searchText ||
        r.item_name.toLowerCase().includes(searchText) ||
        r.item_code.toLowerCase().includes(searchText);

      return warehouseMatch && searchMatch;
    });

    const uniqueItems = new Set(filtered.map(x => x.item_id));
    const totalQty = filtered.reduce((s, x) => s + x.quantity, 0);
    const totalValue = filtered.reduce((s, x) => s + x.total, 0);

    $("sbItems").textContent = uniqueItems.size;
    $("sbQty").textContent = qty(totalQty);
    $("sbValue").textContent = money(totalValue);

    $("sbRows").innerHTML = filtered.map(r => `
      <tr style="border-bottom:1px solid #edf0f4">
        <td style="padding:11px">${esc(r.item_code)}</td>
        <td style="padding:11px">${esc(r.item_name)}</td>
        <td style="padding:11px">${esc(r.warehouse_name)}</td>
        <td style="padding:11px">${qty(r.quantity)}</td>
        <td style="padding:11px">${money(r.average_cost)}</td>
        <td style="padding:11px;font-weight:600">${money(r.total)}</td>
      </tr>
    `).join("");

    $("sbEmpty").style.display = filtered.length ? "none" : "block";
  }

  async function openPage() {
    try {
      await loadData();
      render();
    } catch (e) {
      notify("تعذر تحميل أرصدة المخازن: " + e.message);
    }
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector("[data-stock-balances-entry]")) return;

    const transferButton = nav.querySelector("[data-stock-transfer-entry]");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.stockBalancesEntry = "1";
    button.textContent = "▥ أرصدة المخازن";

    if (transferButton) transferButton.insertAdjacentElement("afterend", button);
    else nav.appendChild(button);

    nav.addEventListener("click", event => {
      const target = event.target.closest("[data-stock-balances-entry]");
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