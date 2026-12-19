(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  let warehouses = [];
  let items = [];
  let transfers = [];

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));

  const notify = msg => {
    if (typeof toast === "function") toast(msg);
    else alert(msg);
  };

  async function loadLists() {
    const [w, i] = await Promise.all([
      db.from("warehouses").select("id,code,name")
        .eq("company_id", companyId).order("name"),
      db.from("items").select("id,code,name")
        .eq("company_id", companyId).order("name")
    ]);
    if (w.error) throw w.error;
    if (i.error) throw i.error;
    warehouses = w.data || [];
    items = i.data || [];
  }

  async function loadTransfers() {
    const { data, error } = await db.from("stock_transfers")
      .select("id,transfer_number,transfer_date,status,notes,from_warehouse_id,to_warehouse_id")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;
    transfers = data || [];
  }

  function warehouseName(id) {
    return warehouses.find(x => x.id === id)?.name || "—";
  }

  function render() {
    $("pageTitle").textContent = "التحويل بين المخازن";

    const content = $("content");
    content.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px">
        <div>
          <h2 style="margin:0">التحويلات المخزنية</h2>
          <small style="color:#718096">نقل الأصناف والكميات بين مخازن الشركة</small>
        </div>
        <button id="stNew" class="primary-btn">＋ تحويل جديد</button>
      </div>

      <div style="background:white;border:1px solid #e5e7eb;border-radius:12px;padding:16px;overflow:auto">
        <table style="width:100%;border-collapse:collapse;min-width:650px">
          <thead>
            <tr style="background:#f4f7fb;text-align:right">
              <th style="padding:12px">رقم التحويل</th>
              <th style="padding:12px">التاريخ</th>
              <th style="padding:12px">من مخزن</th>
              <th style="padding:12px">إلى مخزن</th>
              <th style="padding:12px">الحالة</th>
            </tr>
          </thead>
          <tbody id="stRows"></tbody>
        </table>
        <div id="stEmpty" style="padding:25px;text-align:center;color:#718096;display:none">
          لا توجد تحويلات مخزنية حتى الآن
        </div>
      </div>
      <div id="stModal"></div>
    `;

    $("stRows").innerHTML = transfers.map(t => `
      <tr style="border-bottom:1px solid #edf0f4">
        <td style="padding:12px">${esc(t.transfer_number)}</td>
        <td style="padding:12px">${esc(t.transfer_date)}</td>
        <td style="padding:12px">${esc(warehouseName(t.from_warehouse_id))}</td>
        <td style="padding:12px">${esc(warehouseName(t.to_warehouse_id))}</td>
        <td style="padding:12px">${t.status === "posted" ? "مُرحّل" : esc(t.status)}</td>
      </tr>
    `).join("");

    $("stEmpty").style.display = transfers.length ? "none" : "block";
    $("stNew").onclick = openForm;
  }

  function openForm() {
    if (warehouses.length < 2) {
      notify("يجب تسجيل مخزنين على الأقل قبل إنشاء التحويل.");
      return;
    }

    const warehouseOptions = warehouses.map(w =>
      `<option value="${esc(w.id)}">${esc(w.code)} - ${esc(w.name)}</option>`
    ).join("");

    $("stModal").innerHTML = `
      <div id="stOverlay" style="position:fixed;inset:0;background:#0008;z-index:9999;display:flex;justify-content:center;align-items:flex-start;padding:55px 15px;overflow:auto">
        <div style="background:white;width:min(850px,100%);border-radius:14px;padding:22px;box-shadow:0 15px 50px #0003">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h3 style="margin:0">إنشاء تحويل مخزني</h3>
            <button id="stClose" type="button">✕</button>
          </div>

          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:20px 0">
            <label>المخزن الصادر
              <select id="stFrom" style="width:100%;padding:10px;margin-top:6px">${warehouseOptions}</select>
            </label>
            <label>المخزن الوارد
              <select id="stTo" style="width:100%;padding:10px;margin-top:6px">${warehouseOptions}</select>
            </label>
            <label>تاريخ التحويل
              <input id="stDate" type="date" value="${new Date().toISOString().slice(0,10)}" style="width:100%;padding:10px;margin-top:6px">
            </label>
            <label>ملاحظات
              <input id="stNotes" style="width:100%;padding:10px;margin-top:6px">
            </label>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <strong>أصناف التحويل</strong>
            <button id="stAddLine" type="button">＋ إضافة صنف</button>
          </div>

          <div style="overflow:auto">
            <table style="width:100%;min-width:600px;border-collapse:collapse">
              <thead>
                <tr style="background:#f4f7fb;text-align:right">
                  <th style="padding:8px">الصنف</th>
                  <th style="padding:8px">الكمية</th>
                  <th style="padding:8px">تكلفة الوحدة</th>
                  <th style="padding:8px">حذف</th>
                </tr>
              </thead>
              <tbody id="stLines"></tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:20px">
            <button id="stCancel" type="button">إلغاء</button>
            <button id="stSave" type="button" class="primary-btn">حفظ وترحيل التحويل</button>
          </div>
        </div>
      </div>
    `;

    $("stClose").onclick = closeForm;
    $("stCancel").onclick = closeForm;
    $("stAddLine").onclick = addLine;
    $("stFrom").onchange = refreshCosts;
    $("stLines").onclick = e => {
      if (e.target.closest("[data-remove-line]")) {
        e.target.closest("tr").remove();
      }
    };
    $("stSave").onclick = saveTransfer;

    addLine();
  }

  function closeForm() {
    $("stModal").innerHTML = "";
  }

  function addLine() {
    const options = items.map(i =>
      `<option value="${esc(i.id)}">${esc(i.code)} - ${esc(i.name)}</option>`
    ).join("");

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="padding:6px">
        <select data-item style="width:100%;padding:8px">${options}</select>
      </td>
      <td style="padding:6px">
        <input data-qty type="number" min="0.001" step="0.001" value="1" style="width:100%;padding:8px">
      </td>
      <td style="padding:6px">
        <input data-cost type="number" min="0" step="0.0001" value="0" style="width:100%;padding:8px">
      </td>
      <td style="padding:6px">
        <button type="button" data-remove-line>حذف</button>
      </td>
    `;
    $("stLines").appendChild(tr);
    refreshCosts();
  }

  async function refreshCosts() {
    const warehouseId = $("stFrom")?.value;
    if (!warehouseId) return;

    const { data, error } = await db.from("warehouse_stocks")
      .select("item_id,quantity,average_cost")
      .eq("company_id", companyId)
      .eq("warehouse_id", warehouseId);

    if (error) {
      notify(error.message);
      return;
    }

    const stocks = new Map((data || []).map(x => [x.item_id, x]));

    document.querySelectorAll("#stLines tr").forEach(tr => {
      const itemId = tr.querySelector("[data-item]")?.value;
      const stock = stocks.get(itemId);
      const cost = tr.querySelector("[data-cost]");
      if (stock && cost) cost.value = Number(stock.average_cost || 0);
    });
  }

  async function saveTransfer() {
    const from = $("stFrom").value;
    const to = $("stTo").value;
    const date = $("stDate").value;

    if (from === to) return notify("اختر مخزنين مختلفين.");
    if (!date) return notify("أدخل تاريخ التحويل.");

    const lines = [...document.querySelectorAll("#stLines tr")].map(tr => ({
      item_id: tr.querySelector("[data-item]").value,
      quantity: Number(tr.querySelector("[data-qty]").value),
      unit_cost: Number(tr.querySelector("[data-cost]").value || 0)
    }));

    if (!lines.length || lines.some(x => !x.item_id || x.quantity <= 0 || x.unit_cost < 0)) {
      return notify("راجع الأصناف والكميات والتكاليف.");
    }

    const duplicate = new Set(lines.map(x => x.item_id));
    if (duplicate.size !== lines.length) {
      return notify("لا تكرر الصنف في أكثر من سطر؛ اجمع كميته في سطر واحد.");
    }

    const button = $("stSave");
    button.disabled = true;
    button.textContent = "جارٍ الترحيل...";

    try {
      const { data, error } = await db.rpc("ops_create_stock_transfer", {
        p_company_id: companyId,
        p_from_warehouse_id: from,
        p_to_warehouse_id: to,
        p_transfer_date: date,
        p_notes: $("stNotes").value || null,
        p_lines: lines
      });

      if (error) throw error;

      closeForm();
      await loadTransfers();
      render();
      notify("تم حفظ وترحيل التحويل المخزني بنجاح.");
    } catch (error) {
      button.disabled = false;
      button.textContent = "حفظ وترحيل التحويل";
      notify(error.message || "تعذر ترحيل التحويل.");
    }
  }

  async function openPage() {
    try {
      await loadLists();
      await loadTransfers();
      render();
    } catch (error) {
      notify("تعذر تحميل شاشة التحويلات: " + error.message);
    }
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector("[data-stock-transfer-entry]")) return;

    const warehouseButton = nav.querySelector('[data-tab="warehouses"]');
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.stockTransferEntry = "1";
    button.textContent = "⇄ التحويل بين المخازن";

    if (warehouseButton) warehouseButton.insertAdjacentElement("afterend", button);
    else nav.appendChild(button);

    nav.addEventListener("click", event => {
      const target = event.target.closest("[data-stock-transfer-entry]");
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