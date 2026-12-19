(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let warehouses = [];
  let items = [];
  let stocks = [];
  let countRows = [];

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));

  const num = v => Number(v || 0);
  const fmt = v => num(v).toLocaleString("en-EG", {
    maximumFractionDigits: 3
  });

  const notify = msg => {
    if (typeof toast === "function") toast(msg);
    else alert(msg);
  };

  async function loadLists() {
    const [w, i] = await Promise.all([
      db.from("warehouses")
        .select("id,code,name")
        .eq("company_id", companyId)
        .order("name"),

      db.from("items")
        .select("id,code,name")
        .eq("company_id", companyId)
        .order("name")
    ]);

    if (w.error) throw w.error;
    if (i.error) throw i.error;

    warehouses = w.data || [];
    items = i.data || [];
  }

  async function loadStock(warehouseId) {
    const { data, error } = await db.from("warehouse_stocks")
      .select("item_id,quantity,average_cost")
      .eq("company_id", companyId)
      .eq("warehouse_id", warehouseId);

    if (error) throw error;
    stocks = data || [];

    const stockMap = new Map(stocks.map(s => [s.item_id, s]));

    countRows = items.map(item => {
      const stock = stockMap.get(item.id);
      return {
        item_id: item.id,
        code: item.code,
        name: item.name,
        system_quantity: num(stock?.quantity),
        counted_quantity: num(stock?.quantity),
        average_cost: num(stock?.average_cost),
        changed: false
      };
    });
  }

  function render() {
    $("pageTitle").textContent = "الجرد الفعلي";

    $("content").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px">
        <div>
          <h2 style="margin:0">الجرد الفعلي للمخزون</h2>
          <small style="color:#718096">مطابقة رصيد النظام مع الكمية الموجودة فعليًا</small>
        </div>
        <button id="scReload" type="button">↻ تحديث</button>
      </div>

      <div style="background:white;border:1px solid #e5e7eb;border-radius:12px;padding:16px;margin-bottom:14px">
        <label>المخزن المراد جرده</label>
        <select id="scWarehouse" style="display:block;width:100%;max-width:420px;padding:11px;margin-top:8px;border:1px solid #ddd;border-radius:8px">
          <option value="">اختر المخزن</option>
          ${warehouses.map(w => `<option value="${esc(w.id)}">${esc(w.code)} - ${esc(w.name)}</option>`).join("")}
        </select>
        <p style="font-size:12px;color:#718096;margin-bottom:0">
          أدخل الكميات الفعلية في العمود المخصص. لا يتم تعديل الأرصدة قبل الاعتماد.
        </p>
      </div>

      <div id="scWork" style="display:none">
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
          <input id="scSearch" placeholder="ابحث عن صنف..." style="flex:1;min-width:200px;padding:10px;border:1px solid #ddd;border-radius:8px">
          <button id="scAll" type="button">إظهار كل الأصناف</button>
          <button id="scDifferences" type="button">الأصناف ذات الفرق فقط</button>
        </div>

        <div style="background:white;border:1px solid #e5e7eb;border-radius:10px;overflow:auto">
          <table style="width:100%;min-width:780px;border-collapse:collapse">
            <thead>
              <tr style="background:#f4f7fb;text-align:right">
                <th style="padding:10px">الكود</th>
                <th style="padding:10px">الصنف</th>
                <th style="padding:10px">رصيد النظام</th>
                <th style="padding:10px">الجرد الفعلي</th>
                <th style="padding:10px">الفرق</th>
                <th style="padding:10px">متوسط التكلفة</th>
              </tr>
            </thead>
            <tbody id="scRows"></tbody>
          </table>
          <div id="scEmpty" style="display:none;padding:20px;text-align:center;color:#718096">
            لا توجد أصناف مطابقة
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;background:white;border:1px solid #e5e7eb;border-radius:10px;padding:14px;margin-top:14px">
          <div id="scSummary">لا توجد فروق</div>
          <button id="scPost" type="button" class="primary-btn">اعتماد وتسوية الفروق</button>
        </div>
      </div>
    `;

    $("scWarehouse").onchange = async () => {
      const id = $("scWarehouse").value;
      if (!id) {
        $("scWork").style.display = "none";
        return;
      }

      try {
        await loadStock(id);
        $("scWork").style.display = "block";
        drawRows();
      } catch (e) {
        notify("تعذر تحميل أرصدة المخزن: " + e.message);
      }
    };

    $("scSearch").oninput = drawRows;
    $("scAll").onclick = () => {
      $("scSearch").value = "";
      drawRows();
    };
    $("scDifferences").onclick = () => drawRows(true);

    $("scReload").onclick = async () => {
      const id = $("scWarehouse").value;
      if (!id) return notify("اختر المخزن أولاً.");
      try {
        await loadStock(id);
        drawRows();
        notify("تم تحديث الأرصدة.");
      } catch (e) {
        notify(e.message);
      }
    };

    $("scPost").onclick = postCount;
  }

  function drawRows(onlyDifferences = false) {
    const search = ($("scSearch")?.value || "").trim().toLowerCase();

    const filtered = countRows.filter(r => {
      const matchesSearch =
        String(r.code || "").toLowerCase().includes(search) ||
        String(r.name || "").toLowerCase().includes(search);

      const hasDifference = Math.abs(r.counted_quantity - r.system_quantity) > 0.0001;

      return matchesSearch && (!onlyDifferences || hasDifference);
    });

    $("scRows").innerHTML = filtered.map(r => {
      const diff = r.counted_quantity - r.system_quantity;
      const color = diff > 0 ? "#15803d" : diff < 0 ? "#dc2626" : "#64748b";

      return `
        <tr data-item-row="${esc(r.item_id)}" style="border-bottom:1px solid #edf0f4">
          <td style="padding:9px">${esc(r.code)}</td>
          <td style="padding:9px">${esc(r.name)}</td>
          <td style="padding:9px">${fmt(r.system_quantity)}</td>
          <td style="padding:7px">
            <input data-count="${esc(r.item_id)}" type="number"
              min="0" step="0.001" value="${r.counted_quantity}"
              style="width:110px;padding:8px;border:1px solid #ddd;border-radius:6px">
          </td>
          <td style="padding:9px;color:${color};font-weight:600">${diff > 0 ? "+" : ""}${fmt(diff)}</td>
          <td style="padding:9px">${fmt(r.average_cost)}</td>
        </tr>
      `;
    }).join("");

    $("scEmpty").style.display = filtered.length ? "none" : "block";

    document.querySelectorAll("[data-count]").forEach(input => {
      input.oninput = () => {
        const row = countRows.find(r => r.item_id === input.dataset.count);
        if (!row) return;

        row.counted_quantity = num(input.value);
        drawRows(onlyDifferences);
      };
    });

    const differences = countRows.filter(r =>
      Math.abs(r.counted_quantity - r.system_quantity) > 0.0001
    );

    const increase = differences.filter(r =>
      r.counted_quantity > r.system_quantity
    ).length;

    const decrease = differences.filter(r =>
      r.counted_quantity < r.system_quantity
    ).length;

    $("scSummary").textContent =
      `عدد الأصناف ذات الفرق: ${differences.length} | زيادة: ${increase} | عجز: ${decrease}`;

    $("scPost").disabled = differences.length === 0;
  }

  async function postCount() {
    const warehouseId = $("scWarehouse").value;
    if (!warehouseId) return notify("اختر المخزن.");

    const differences = countRows.filter(r =>
      Math.abs(r.counted_quantity - r.system_quantity) > 0.0001
    );

    if (!differences.length) return notify("لا توجد فروق لاعتمادها.");

    if (differences.some(r => !Number.isFinite(r.counted_quantity) || r.counted_quantity < 0)) {
      return notify("راجع الكميات الفعلية قبل الاعتماد.");
    }

    if (!confirm(
      `سيتم اعتماد تسوية ${differences.length} صنف دفعة واحدة. هل تريد المتابعة؟`
    )) return;

    const button = $("scPost");
    button.disabled = true;
    button.textContent = "جارٍ اعتماد الجرد بالكامل...";

    try {
      const lines = differences.map(row => ({
        item_id: row.item_id,
        counted_quantity: row.counted_quantity,
        unit_cost: row.average_cost
      }));

      const { data, error } = await db.rpc("ops_adjust_stock_batch", {
        p_company_id: companyId,
        p_warehouse_id: warehouseId,
        p_adjustment_date: new Date().toISOString().slice(0, 10),
        p_lines: lines
      });

      if (error) throw error;

      await loadStock(warehouseId);
      drawRows();

      notify(`تم اعتماد الجرد بنجاح. عدد الأصناف التي تمت مراجعتها: ${data}`);
    } catch (e) {
      notify("لم يتم اعتماد الجرد. لم تُرحّل أي تسوية من هذه العملية: " + e.message);
    } finally {
      button.disabled = false;
      button.textContent = "اعتماد وتسوية الفروق";
    }
  }
  async function openPage() {
    try {
      await loadLists();
      render();
    } catch (e) {
      notify("تعذر فتح شاشة الجرد: " + e.message);
    }
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector("[data-stock-count-entry]")) return;

    const balanceButton = nav.querySelector("[data-stock-balances-entry]");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.stockCountEntry = "1";
    button.textContent = "▤ الجرد الفعلي";

    if (balanceButton) balanceButton.insertAdjacentElement("afterend", button);
    else nav.appendChild(button);

    nav.addEventListener("click", event => {
      const target = event.target.closest("[data-stock-count-entry]");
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