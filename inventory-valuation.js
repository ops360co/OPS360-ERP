(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let report = [];
  let page = 1;
  const pageSize = 10;

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));

  const money = v => Number(v || 0).toLocaleString("en-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const quantity = v => Number(v || 0).toLocaleString("en-EG", {
    maximumFractionDigits: 3
  });

  async function loadReport() {
    const [s, i, w] = await Promise.all([
      db.from("warehouse_stocks")
        .select("warehouse_id,item_id,quantity,average_cost")
        .eq("company_id", companyId)
        .limit(10000),
      db.from("items")
        .select("id,code,name")
        .eq("company_id", companyId)
        .limit(10000),
      db.from("warehouses")
        .select("id,name,code")
        .eq("company_id", companyId)
        .limit(10000)
    ]);

    if (s.error) throw s.error;
    if (i.error) throw i.error;
    if (w.error) throw w.error;

    const itemMap = new Map((i.data || []).map(x => [x.id, x]));
    const warehouseMap = new Map((w.data || []).map(x => [x.id, x]));
    const grouped = new Map();

    for (const stock of s.data || []) {
      const item = itemMap.get(stock.item_id);
      if (!item) continue;

      const qty = Number(stock.quantity || 0);
      const cost = Number(stock.average_cost || 0);

      if (!grouped.has(stock.item_id)) {
        grouped.set(stock.item_id, {
          item_id: stock.item_id,
          code: item.code,
          name: item.name,
          total_quantity: 0,
          total_value: 0,
          warehouses: []
        });
      }

      const row = grouped.get(stock.item_id);
      const value = qty * cost;

      row.total_quantity += qty;
      row.total_value += value;

      row.warehouses.push({
        name: warehouseMap.get(stock.warehouse_id)?.name || "غير معروف",
        quantity: qty,
        cost,
        value
      });
    }

    report = [...grouped.values()].sort((a, b) =>
      String(a.name).localeCompare(String(b.name), "ar")
    );
  }

  function render() {
    $("pageTitle").textContent = "تقييم المخزون";

    $("content").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px">
        <div>
          <h2 style="margin:0">تقرير تقييم المخزون</h2>
          <small style="color:#718096">القيمة الدفترية وفق متوسط تكلفة كل مخزن</small>
        </div>
        <button id="ivRefresh" type="button">↻ تحديث</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:16px">
        <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;padding:15px">
          <small>عدد الأصناف</small>
          <h2 id="ivItems">0</h2>
        </div>
        <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;padding:15px">
          <small>إجمالي الكميات</small>
          <h2 id="ivQty">0</h2>
        </div>
        <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;padding:15px">
          <small>إجمالي قيمة المخزون</small>
          <h2 id="ivValue">0.00</h2>
        </div>
      </div>

      <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;padding:14px;margin-bottom:14px">
        <input id="ivSearch" placeholder="ابحث بكود الصنف أو اسمه..." style="width:100%;padding:10px;border:1px solid #ddd;border-radius:8px">
      </div>

      <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;overflow:auto">
        <table style="width:100%;min-width:800px;border-collapse:collapse">
          <thead>
            <tr style="background:#f4f7fb;text-align:right">
              <th style="padding:11px">كود الصنف</th>
              <th style="padding:11px">اسم الصنف</th>
              <th style="padding:11px">إجمالي الكمية</th>
              <th style="padding:11px">متوسط التكلفة المرجح</th>
              <th style="padding:11px">قيمة المخزون</th>
              <th style="padding:11px">التفاصيل</th>
            </tr>
          </thead>
          <tbody id="ivRows"></tbody>
        </table>
        <div id="ivEmpty" style="display:none;padding:22px;text-align:center;color:#718096">
          لا توجد أصناف مطابقة
        </div>
      </div>

      <div id="ivPagination" style="display:flex;justify-content:center;align-items:center;gap:12px;padding:15px"></div>
      <div id="ivDetails"></div>
    `;

    $("ivSearch").oninput = () => {
      page = 1;
      draw();
    };

    $("ivRefresh").onclick = async () => {
      try {
        await loadReport();
        page = 1;
        draw();
        notify("تم تحديث تقرير تقييم المخزون.");
      } catch (e) {
        notify(e.message);
      }
    };

    $("ivRows").onclick = event => {
      const button = event.target.closest("[data-details]");
      if (!button) return;
      showDetails(button.dataset.details);
    };

    draw();
  }

  function notify(message) {
    if (typeof toast === "function") toast(message);
    else alert(message);
  }

  function draw() {
    const search = $("ivSearch").value.trim().toLowerCase();

    const filtered = report.filter(r =>
      String(r.code || "").toLowerCase().includes(search) ||
      String(r.name || "").toLowerCase().includes(search)
    );

    const totalQty = filtered.reduce((s, r) => s + r.total_quantity, 0);
    const totalValue = filtered.reduce((s, r) => s + r.total_value, 0);

    $("ivItems").textContent = filtered.length;
    $("ivQty").textContent = quantity(totalQty);
    $("ivValue").textContent = money(totalValue);

    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    page = Math.min(page, pages);
    const start = (page - 1) * pageSize;
    const visible = filtered.slice(start, start + pageSize);

    $("ivRows").innerHTML = visible.map(r => {
      const average = r.total_quantity > 0
        ? r.total_value / r.total_quantity
        : 0;

      return `
        <tr style="border-bottom:1px solid #edf0f4">
          <td style="padding:11px">${esc(r.code)}</td>
          <td style="padding:11px">${esc(r.name)}</td>
          <td style="padding:11px">${quantity(r.total_quantity)}</td>
          <td style="padding:11px">${money(average)}</td>
          <td style="padding:11px;font-weight:600">${money(r.total_value)}</td>
          <td style="padding:11px">
            <button type="button" data-details="${esc(r.item_id)}">تفاصيل المخازن</button>
          </td>
        </tr>
      `;
    }).join("");

    $("ivEmpty").style.display = filtered.length ? "none" : "block";

    $("ivPagination").innerHTML = `
      <button id="ivPrev" ${page <= 1 ? "disabled" : ""}>السابق</button>
      <span>صفحة ${page} من ${pages}</span>
      <button id="ivNext" ${page >= pages ? "disabled" : ""}>التالي</button>
    `;

    $("ivPrev").onclick = () => { page--; draw(); };
    $("ivNext").onclick = () => { page++; draw(); };
  }

  function showDetails(itemId) {
    const item = report.find(r => r.item_id === itemId);
    if (!item) return;

    $("ivDetails").innerHTML = `
      <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;padding:15px;margin-top:15px;overflow:auto">
        <h3 style="margin-top:0">توزيع ${esc(item.name)} على المخازن</h3>
        <table style="width:100%;min-width:550px;border-collapse:collapse">
          <thead>
            <tr style="background:#f4f7fb;text-align:right">
              <th style="padding:10px">المخزن</th>
              <th style="padding:10px">الكمية</th>
              <th style="padding:10px">متوسط التكلفة</th>
              <th style="padding:10px">القيمة</th>
            </tr>
          </thead>
          <tbody>
            ${item.warehouses.map(w => `
              <tr style="border-bottom:1px solid #edf0f4">
                <td style="padding:10px">${esc(w.name)}</td>
                <td style="padding:10px">${quantity(w.quantity)}</td>
                <td style="padding:10px">${money(w.cost)}</td>
                <td style="padding:10px">${money(w.value)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  async function openPage() {
    try {
      await loadReport();
      render();
    } catch (e) {
      notify("تعذر تحميل تقييم المخزون: " + e.message);
    }
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector("[data-inventory-valuation]")) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.inventoryValuation = "1";
    button.textContent = "▤ تقييم المخزون";

    const movement = nav.querySelector("[data-stock-movement-report]");
    if (movement) movement.insertAdjacentElement("afterend", button);
    else nav.appendChild(button);

    nav.addEventListener("click", event => {
      const target = event.target.closest("[data-inventory-valuation]");
      if (!target) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      nav.querySelectorAll("button").forEach(b => b.classList.remove("active"));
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