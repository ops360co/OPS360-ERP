(() => {
"use strict";

const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));

let obBatch = null;
let obTab = "customers";
let obParties = [];
let obItems = [];
let obWarehouses = [];
let obPartyRows = [];
let obStockRows = [];

function obCompany() {
  try { return companyId; } catch (_) { return null; }
}

function obDb() {
  try { return db; } catch (_) { return null; }
}

function obMessage(message) {
  if (typeof toast === "function") toast(message);
  else alert(message);
}

async function obLoadLists() {
  const client = obDb();
  const cid = obCompany();
  if (!client || !cid) throw new Error("سجّل الدخول واختر الشركة أولاً.");

  const [p, i, w] = await Promise.all([
    client.from("parties").select("id,name,party_type,code")
      .eq("company_id",cid).order("name"),
    client.from("items").select("id,name,code")
      .eq("company_id",cid).order("name"),
    client.from("warehouses").select("id,name,code")
      .eq("company_id",cid).order("name")
  ]);

  if (p.error) throw p.error;
  if (i.error) throw i.error;
  if (w.error) throw w.error;

  obParties = p.data || [];
  obItems = i.data || [];
  obWarehouses = w.data || [];
}

async function obGetBatch() {
  const client = obDb();
  const cid = obCompany();

  const {data,error} = await client
    .from("opening_balance_batches")
    .select("*")
    .eq("company_id",cid)
    .eq("status","draft")
    .order("created_at",{ascending:false})
    .limit(1);

  if (error) throw error;

  obBatch = data?.[0] || null;

  if (!obBatch) {
    const result = await client.from("opening_balance_batches")
      .insert({
        company_id:cid,
        batch_name:"الأرصدة الافتتاحية",
        opening_date:new Date().toISOString().slice(0,10),
        source_type:"manual",
        status:"draft"
      })
      .select("*").single();

    if (result.error) throw result.error;
    obBatch = result.data;
  }
}

async function obLoadRows() {
  const client = obDb();
  const cid = obCompany();

  const [p,s] = await Promise.all([
    client.from("opening_party_balances")
      .select("*,parties(name,code,party_type)")
      .eq("company_id",cid).eq("batch_id",obBatch.id),
    client.from("opening_stock_balances")
      .select("*,items(name,code),warehouses(name)")
      .eq("company_id",cid).eq("batch_id",obBatch.id)
  ]);

  if (p.error) throw p.error;
  if (s.error) throw s.error;

  obPartyRows = p.data || [];
  obStockRows = s.data || [];
}

function obShell() {
  const content = $("content");
  if (!content) throw new Error("لم يتم العثور على مساحة عرض البرنامج: content");

  if ($("pageTitle")) $("pageTitle").textContent = "الأرصدة الافتتاحية";

  content.innerHTML = `
  <style>
    .ob-wrap{direction:rtl;color:var(--text,#172033);padding:4px}
    .ob-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:18px}
    .ob-title{font-size:22px;font-weight:800}
    .ob-sub{color:var(--muted,#778196);font-size:13px;margin-top:5px}
    .ob-card{background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:13px;padding:16px;margin-bottom:15px}
    .ob-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
    .ob-btn{border:0;border-radius:8px;padding:10px 15px;cursor:pointer;font-weight:700;background:#edf2f8;color:#23324b}
    .ob-btn.primary{background:#1769d2;color:white}
    .ob-btn.active{background:#142b50;color:white}
    .ob-btn.danger{background:#fff0f0;color:#b42318}
    .ob-grid{display:grid;grid-template-columns:repeat(4,minmax(130px,1fr));gap:12px}
    .ob-field label{display:block;font-size:12px;font-weight:700;margin-bottom:6px}
    .ob-field input,.ob-field select{width:100%;height:39px;border:1px solid #d8deea;border-radius:8px;padding:7px 10px;background:white;color:#172033}
    .ob-table-wrap{overflow:auto}
    .ob-table{width:100%;border-collapse:collapse;min-width:650px}
    .ob-table th,.ob-table td{padding:11px 9px;border-bottom:1px solid #edf0f5;text-align:right;font-size:13px}
    .ob-table th{background:#f5f7fb;font-weight:800}
    .ob-empty{text-align:center;padding:25px;color:#8791a2}
    .ob-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:15px}
    .ob-stat{background:#f5f8fd;border-radius:10px;padding:14px}
    .ob-stat strong{display:block;font-size:20px;margin-top:6px}
    .ob-note{font-size:12px;color:#788397;margin-top:10px;line-height:1.7}
    .ob-import{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
    @media(max-width:800px){.ob-grid{grid-template-columns:repeat(2,minmax(120px,1fr))}.ob-stats{grid-template-columns:1fr}}
    @media(max-width:480px){.ob-grid{grid-template-columns:1fr}}
  </style>

  <div class="ob-wrap">
    <div class="ob-head">
      <div>
        <div class="ob-title">الأرصدة الافتتاحية</div>
        <div class="ob-sub">إدخال ومراجعة أرصدة العملاء والموردين والمخزون قبل الترحيل.</div>
      </div>
      <button class="ob-btn primary" id="obRefresh">تحديث البيانات</button>
    </div>

    <div class="ob-stats">
      <div class="ob-stat">أرصدة الأطراف<strong id="obPartyCount">0</strong></div>
      <div class="ob-stat">أصناف المخزون<strong id="obStockCount">0</strong></div>
      <div class="ob-stat">إجمالي تكلفة المخزون<strong id="obStockTotal">0.00</strong></div>
    </div>

    <div class="ob-card">
      <div class="ob-tabs">
        <button class="ob-btn active" data-obtab="customers">العملاء</button>
        <button class="ob-btn" data-obtab="suppliers">الموردون</button>
        <button class="ob-btn" data-obtab="stock">المخزون</button>
        <button class="ob-btn" data-obtab="import">استيراد Excel</button>
      </div>
      <div id="obPanel"></div>
    </div>

    <div class="ob-card">
      <div style="font-weight:800;margin-bottom:10px">حالة الدفعة</div>
      <div id="obBatchInfo" class="ob-sub"></div>
      <div class="ob-note">كل البيانات تحفظ كمسودة. لا يتم إنشاء قيود يومية أو حركات مخزون فعلية قبل تنفيذ واعتماد مرحلة الترحيل.</div>
    </div>
  </div>`;

  content.querySelectorAll("[data-obtab]").forEach(btn => {
    btn.addEventListener("click", () => {
      obTab = btn.dataset.obtab;
      obDrawPanel();
    });
  });

  $("obRefresh").onclick = () => obRefresh();
}

function obOptions(list, label) {
  return `<option value="">اختر ${label}</option>` +
    list.map(x => `<option value="${esc(x.id)}">${esc(x.name)}${x.code ? " - "+esc(x.code):""}</option>`).join("");
}

function obDrawPanel() {
  document.querySelectorAll("[data-obtab]").forEach(b =>
    b.classList.toggle("active",b.dataset.obtab===obTab)
  );

  const panel = $("obPanel");
  if (!panel) return;

  if (obTab === "customers" || obTab === "suppliers") {
    const isCustomer = obTab === "customers";
    const allowed = obParties.filter(p =>
      isCustomer ? ["customer","both"].includes(p.party_type)
                 : ["supplier","both"].includes(p.party_type)
    );
    const rows = obPartyRows.filter(r =>
      isCustomer ? ["customer","both"].includes(r.parties?.party_type)
                 : ["supplier","both"].includes(r.parties?.party_type)
    );

    panel.innerHTML = `
      <div class="ob-grid">
        <div class="ob-field"><label>الطرف</label><select id="obParty">${obOptions(allowed,"الطرف")}</select></div>
        <div class="ob-field"><label>طبيعة الرصيد</label>
          <select id="obSide"><option value="debit">مدين</option><option value="credit">دائن</option></select>
        </div>
        <div class="ob-field"><label>قيمة الرصيد</label><input id="obAmount" type="number" min="0" step="0.01" placeholder="0.00"></div>
        <div class="ob-field"><label>ملاحظات</label><input id="obPartyNote" placeholder="اختياري"></div>
      </div>
      <div style="margin-top:13px"><button class="ob-btn primary" id="obAddParty">إضافة الرصيد</button></div>
      <div class="ob-table-wrap" style="margin-top:18px">
        <table class="ob-table"><thead><tr><th>الطرف</th><th>الكود</th><th>مدين / دائن</th><th>القيمة</th><th>ملاحظات</th><th></th></tr></thead>
        <tbody>${rows.length ? rows.map(r=>`
          <tr><td>${esc(r.parties?.name)}</td><td>${esc(r.parties?.code)}</td>
          <td>${r.balance_side==="debit"?"مدين":"دائن"}</td>
          <td>${Number(r.amount).toFixed(2)}</td><td>${esc(r.notes)}</td>
          <td><button class="ob-btn danger" data-obdelparty="${esc(r.id)}">حذف</button></td></tr>
        `).join("") : `<tr><td colspan="6" class="ob-empty">لا توجد أرصدة مضافة</td></tr>`}</tbody></table>
      </div>`;

    $("obAddParty").onclick = () => obAddParty();
    panel.querySelectorAll("[data-obdelparty]").forEach(b =>
      b.onclick = () => obDelete("opening_party_balances",b.dataset.obdelparty)
    );
  }

  if (obTab === "stock") {
    panel.innerHTML = `
      <div class="ob-grid">
        <div class="ob-field"><label>الصنف</label><select id="obItem">${obOptions(obItems,"الصنف")}</select></div>
        <div class="ob-field"><label>المخزن</label><select id="obWarehouse">${obOptions(obWarehouses,"المخزن")}</select></div>
        <div class="ob-field"><label>الكمية</label><input id="obQty" type="number" min="0" step="0.001" placeholder="0"></div>
        <div class="ob-field"><label>تكلفة الوحدة</label><input id="obCost" type="number" min="0" step="0.0001" placeholder="0.00"></div>
      </div>
      <div style="margin-top:13px"><button class="ob-btn primary" id="obAddStock">إضافة رصيد مخزون</button></div>
      <div class="ob-table-wrap" style="margin-top:18px">
        <table class="ob-table"><thead><tr><th>الصنف</th><th>المخزن</th><th>الكمية</th><th>تكلفة الوحدة</th><th>الإجمالي</th><th></th></tr></thead>
        <tbody>${obStockRows.length ? obStockRows.map(r=>`
          <tr><td>${esc(r.items?.name)}</td><td>${esc(r.warehouses?.name)}</td>
          <td>${Number(r.quantity).toFixed(3)}</td><td>${Number(r.unit_cost).toFixed(4)}</td>
          <td>${Number(r.total_cost).toFixed(2)}</td>
          <td><button class="ob-btn danger" data-obdelstock="${esc(r.id)}">حذف</button></td></tr>
        `).join("") : `<tr><td colspan="6" class="ob-empty">لا توجد أرصدة مخزون مضافة</td></tr>`}</tbody></table>
      </div>`;
    $("obAddStock").onclick = () => obAddStock();
    panel.querySelectorAll("[data-obdelstock]").forEach(b =>
      b.onclick = () => obDelete("opening_stock_balances",b.dataset.obdelstock)
    );
  }

  if (obTab === "import") {
    panel.innerHTML = `
      <div style="font-weight:800;margin-bottom:8px">استيراد ملف Excel</div>
      <div class="ob-import">
        <input id="obExcelFile" type="file" accept=".xlsx,.xls,.csv">
        <button class="ob-btn primary" id="obImportBtn">قراءة واستيراد الملف</button>
      </div>
      <div class="ob-note">
        يجب أن يحتوي الملف على أوراق باسم العملاء أو الموردين أو المخزون.
        <br>العملاء والموردون: اسم الطرف، الرصيد، نوع الرصيد (مدين أو دائن).
        <br>المخزون: الصنف، المخزن، الكمية، تكلفة الوحدة.
        <br>يجب أن تكون الأطراف والأصناف والمخازن معرفة مسبقاً في البرنامج.
      </div>
      <div id="obImportResult" style="margin-top:14px"></div>`;
    $("obImportBtn").onclick = () => obImportExcel();
  }
}

async function obAddParty() {
  try {
    const partyId = $("obParty").value;
    const amount = Number($("obAmount").value);
    if (!partyId || !Number.isFinite(amount) || amount <= 0)
      throw new Error("اختر الطرف وأدخل رصيداً أكبر من صفر.");

    const result = await obDb().from("opening_party_balances").insert({
      company_id:obCompany(), batch_id:obBatch.id,
      party_id:partyId, balance_side:$("obSide").value,
      amount, notes:$("obPartyNote").value.trim() || null
    });
    if (result.error) throw result.error;
    await obRefresh(false);
    obMessage("تم حفظ رصيد الطرف.");
  } catch(e) { obMessage(e.message); }
}

async function obAddStock() {
  try {
    const itemId = $("obItem").value;
    const warehouseId = $("obWarehouse").value;
    const quantity = Number($("obQty").value);
    const unitCost = Number($("obCost").value);

    if (!itemId || !warehouseId || !Number.isFinite(quantity) ||
        quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0)
      throw new Error("راجع الصنف والمخزن والكمية والتكلفة.");

    const result = await obDb().from("opening_stock_balances").insert({
      company_id:obCompany(), batch_id:obBatch.id,
      item_id:itemId, warehouse_id:warehouseId,
      quantity, unit_cost:unitCost
    });
    if (result.error) throw result.error;
    await obRefresh(false);
    obMessage("تم حفظ رصيد المخزون.");
  } catch(e) { obMessage(e.message); }
}

async function obDelete(table,id) {
  if (!confirm("هل تريد حذف هذا السطر من المسودة؟")) return;
  const result = await obDb().from(table).delete()
    .eq("id",id).eq("company_id",obCompany())
    .eq("batch_id",obBatch.id);
  if (result.error) return obMessage(result.error.message);
  await obRefresh(false);
}

function obNorm(v) {
  return String(v ?? "").trim().toLowerCase()
    .replace(/[أإآ]/g,"ا").replace(/ى/g,"ي").replace(/\s+/g," ");
}

function obCell(row, names) {
  const keys = Object.keys(row);
  for (const name of names) {
    const found = keys.find(k => obNorm(k) === obNorm(name));
    if (found !== undefined) return row[found];
  }
  return undefined;
}

async function obImportExcel() {
  const file = $("obExcelFile")?.files?.[0];
  if (!file) return obMessage("اختر ملف Excel أولاً.");
  if (!window.XLSX) return obMessage("مكتبة Excel غير محملة. أعد تشغيل البرنامج.");

  const resultBox = $("obImportResult");
  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer,{type:"array"});
    let imported = 0, skipped = 0, errors = [];

    for (const sheetName of workbook.SheetNames) {
      const key = obNorm(sheetName);
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName],{defval:""});

      if (key.includes("عميل") || key.includes("العملاء") ||
          key.includes("مورد") || key.includes("الموردين")) {
        const isCustomer = key.includes("عميل") || key.includes("العملاء");
        for (const row of rows) {
          const name = String(obCell(row,["اسم الطرف","الطرف","الاسم","اسم العميل","اسم المورد"]) ?? "").trim();
          const amount = Number(obCell(row,["الرصيد","قيمة الرصيد","المبلغ"]) ?? 0);
          const sideRaw = obNorm(obCell(row,["نوع الرصيد","طبيعة الرصيد","النوع"]) ?? "مدين");
          if (!name || !Number.isFinite(amount) || amount <= 0) { skipped++; continue; }

          const party = obParties.find(p => obNorm(p.name) === obNorm(name) &&
            (isCustomer ? ["customer","both"].includes(p.party_type)
                        : ["supplier","both"].includes(p.party_type)));
          if (!party) { errors.push("الطرف غير مسجل: "+name); skipped++; continue; }

          const side = sideRaw.includes("دائن") || sideRaw.includes("credit") ? "credit" : "debit";
          const save = await obDb().from("opening_party_balances").insert({
            company_id:obCompany(),batch_id:obBatch.id,
            party_id:party.id,balance_side:side,amount
          });
          if (save.error) { errors.push(name+": "+save.error.message); skipped++; }
          else imported++;
        }
      } else if (key.includes("مخزون") || key.includes("اصناف") || key.includes("الأصناف")) {
        for (const row of rows) {
          const itemName = String(obCell(row,["الصنف","اسم الصنف","اسم المنتج"]) ?? "").trim();
          const warehouseName = String(obCell(row,["المخزن","اسم المخزن"]) ?? "").trim();
          const quantity = Number(obCell(row,["الكمية","الرصيد","كمية الرصيد"]) ?? 0);
          const unitCost = Number(obCell(row,["تكلفة الوحدة","التكلفة","تكلفة","سعر التكلفة"]) ?? 0);

          const item = obItems.find(x => obNorm(x.name) === obNorm(itemName) ||
            (x.code && obNorm(x.code) === obNorm(itemName)));
          const warehouse = obWarehouses.find(x => obNorm(x.name) === obNorm(warehouseName) ||
            (x.code && obNorm(x.code) === obNorm(warehouseName)));

          if (!item || !warehouse || !Number.isFinite(quantity) ||
              quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0) {
            errors.push("راجع الصنف أو المخزن أو الكمية أو التكلفة: "+itemName);
            skipped++; continue;
          }

          const save = await obDb().from("opening_stock_balances").insert({
            company_id:obCompany(),batch_id:obBatch.id,
            item_id:item.id,warehouse_id:warehouse.id,
            quantity,unit_cost:unitCost
          });
          if (save.error) { errors.push(itemName+": "+save.error.message); skipped++; }
          else imported++;
        }
      } else {
        errors.push("اسم الورقة غير معروف: "+sheetName);
      }
    }

    await obRefresh(false);
    resultBox.innerHTML = `
      <div style="padding:13px;background:#f1f8f3;border-radius:9px">
        تمت إضافة ${imported} سطر، وتم تجاوز ${skipped} سطر.
      </div>
      ${errors.length ? `<div style="margin-top:10px;color:#b42318;font-size:13px">${errors.map(esc).join("<br>")}</div>` : ""}`;
  } catch(e) {
    resultBox.textContent = e.message;
  }
}

async function obRefresh(reloadLists=true) {
  try {
    if (reloadLists) await obLoadLists();
    await obGetBatch();
    await obLoadRows();
    obShell();
    obDrawPanel();

    $("obPartyCount").textContent = obPartyRows.length;
    $("obStockCount").textContent = obStockRows.length;
    $("obStockTotal").textContent = obStockRows.reduce((s,r)=>s+Number(r.total_cost||0),0).toFixed(2);
    $("obBatchInfo").textContent =
      `الدفعة: ${obBatch.batch_name} | التاريخ: ${obBatch.opening_date} | الحالة: مسودة`;
  } catch(e) {
    obMessage(e.message || "تعذر تحميل الأرصدة الافتتاحية.");
  }
}

function obOpen() {
  obTab = "customers";
  obRefresh(true);
}

function obAddNavigation() {
  const nav = $("nav");
  if (!nav) return;

  let btn = nav.querySelector('[data-ob-entry="1"]');

  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.obEntry = "1";
    btn.innerHTML = "▤ الأرصدة الافتتاحية";

    const group = nav.querySelector('[data-menu-group="inventory"]');
    (group || nav).appendChild(btn);
  }

  if (btn.dataset.obBound === "1") return;
  btn.dataset.obBound = "1";

  btn.addEventListener("click", e => {
    e.preventDefault();
    e.stopImmediatePropagation();
    obOpen();
  }, true);
}

window.opsOpenOpeningBalances = obOpen;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded",obAddNavigation);
} else {
  obAddNavigation();
}
})();