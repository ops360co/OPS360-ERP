(() => {
  if (window.OPS_INVENTORY_AGING_LOADED) return;
  window.OPS_INVENTORY_AGING_LOADED = true;

  const $ = id => document.getElementById(id);
  let rows = [];

  function getDB() {
    if (typeof db !== "undefined" && db?.rpc) return db;
    if (typeof supabaseClient !== "undefined" && supabaseClient?.rpc) return supabaseClient;
    return window.db || window.supabaseClient || null;
  }

  function getCompany() {
    if (typeof companyId !== "undefined" && companyId) return companyId;
    return window.companyId || window.currentCompanyId || null;
  }

  const today = new Date();
  const dateText = d =>
    `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;

  const money = v => Number(v || 0).toLocaleString("ar-EG", {
    minimumFractionDigits:2,maximumFractionDigits:2
  });
  const qty = v => Number(v || 0).toLocaleString("ar-EG", {
    maximumFractionDigits:3
  });
  const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  function styles() {
    if ($("iaStyles")) return;
    const s = document.createElement("style");
    s.id = "iaStyles";
    s.textContent = `
      .ia{direction:rtl;color:#172033}
      .ia-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:15px}
      .ia-head h2{margin:0;font-size:21px}
      .ia-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .ia input{padding:9px;border:1px solid #dce3ed;border-radius:8px;font:inherit}
      .ia button{padding:9px 14px;border:0;border-radius:8px;background:#173b68;color:white;cursor:pointer;font:inherit}
      .ia button.secondary{background:#edf2f8;color:#173b68}
      .ia-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:14px}
      .ia-card,.ia-panel{background:white;border:1px solid #e7ecf2;border-radius:11px;padding:14px}
      .ia-card small{display:block;color:#778397;margin-bottom:8px}
      .ia-card strong{font-size:20px;overflow-wrap:anywhere}
      .ia-panel{overflow:auto}
      .ia table{width:100%;border-collapse:collapse;min-width:1000px;font-size:13px}
      .ia th,.ia td{padding:10px 9px;text-align:right;border-bottom:1px solid #edf0f4;white-space:nowrap}
      .ia th{background:#f6f8fb;color:#68758b}
      .ia .age-head{background:#eaf1f9;color:#173b68;text-align:center}
      .ia .note{font-size:12px;color:#778397;line-height:1.8;margin-top:12px}
      @media(max-width:700px){.ia-kpis{grid-template-columns:1fr}}
    `;
    document.head.appendChild(s);
  }

  function draw(data) {
    rows = data || [];
    const totalQty = rows.reduce((s,r)=>s+Number(r.total_quantity||0),0);
    const totalValue = rows.reduce((s,r)=>s+Number(r.total_value||0),0);
    const oldValue = rows.reduce((s,r)=>s+Number(r.value_over_90||0),0);

    $("iaResult").innerHTML = `
      <div class="ia-kpis">
        <div class="ia-card"><small>إجمالي كمية المخزون</small><strong>${qty(totalQty)}</strong></div>
        <div class="ia-card"><small>إجمالي قيمة المخزون</small><strong>${money(totalValue)}</strong></div>
        <div class="ia-card"><small>قيمة المخزون الأقدم من 90 يومًا</small><strong>${money(oldValue)}</strong></div>
      </div>
      <div class="ia-panel">
        <div class="ia-tools" style="justify-content:space-between;margin-bottom:12px">
          <h3 style="margin:0">تفاصيل أعمار المخزون</h3>
          <div class="ia-tools">
            <input id="iaSearch" placeholder="ابحث عن صنف">
            <button id="iaExport" class="secondary">تصدير CSV</button>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th rowspan="2">كود الصنف</th>
              <th rowspan="2">اسم الصنف</th>
              <th colspan="2" class="age-head">0–30 يوم</th>
              <th colspan="2" class="age-head">31–60 يوم</th>
              <th colspan="2" class="age-head">61–90 يوم</th>
              <th colspan="2" class="age-head">أكثر من 90 يوم</th>
              <th colspan="2" class="age-head">الإجمالي</th>
            </tr>
            <tr>
              <th>الكمية</th><th>القيمة</th>
              <th>الكمية</th><th>القيمة</th>
              <th>الكمية</th><th>القيمة</th>
              <th>الكمية</th><th>القيمة</th>
              <th>الكمية</th><th>القيمة</th>
            </tr>
          </thead>
          <tbody id="iaRows"></tbody>
        </table>
        <div class="note">
          يتم توزيع الكميات المتبقية على دفعات الدخول وفق FIFO، وتقييمها بتكلفة الوحدة المسجلة في حركة الدخول.
          تاريخ التقرير يحدد نهاية الفترة التي يتم احتساب الحركات حتىها.
        </div>
      </div>
    `;

    function render(list) {
      $("iaRows").innerHTML = list.length ? list.map(r=>`
        <tr>
          <td>${esc(r.item_code)}</td>
          <td>${esc(r.item_name)}</td>
          <td>${qty(r.quantity_0_30)}</td><td>${money(r.value_0_30)}</td>
          <td>${qty(r.quantity_31_60)}</td><td>${money(r.value_31_60)}</td>
          <td>${qty(r.quantity_61_90)}</td><td>${money(r.value_61_90)}</td>
          <td>${qty(r.quantity_over_90)}</td><td>${money(r.value_over_90)}</td>
          <td><b>${qty(r.total_quantity)}</b></td><td><b>${money(r.total_value)}</b></td>
        </tr>
      `).join("") : `<tr><td colspan="12" style="text-align:center;padding:25px">لا توجد أرصدة مخزون في التاريخ المحدد</td></tr>`;
    }

    render(rows);
    $("iaSearch").oninput = () => {
      const q = $("iaSearch").value.trim().toLowerCase();
      render(rows.filter(r =>
        String(r.item_code||"").toLowerCase().includes(q) ||
        String(r.item_name||"").toLowerCase().includes(q)
      ));
    };

    $("iaExport").onclick = () => {
      const header = [
        "كود الصنف","اسم الصنف",
        "كمية 0-30","قيمة 0-30",
        "كمية 31-60","قيمة 31-60",
        "كمية 61-90","قيمة 61-90",
        "كمية أكثر من 90","قيمة أكثر من 90",
        "إجمالي الكمية","إجمالي القيمة"
      ];
      const data = [
        header,
        ...rows.map(r=>[
          r.item_code,r.item_name,
          r.quantity_0_30,r.value_0_30,
          r.quantity_31_60,r.value_31_60,
          r.quantity_61_90,r.value_61_90,
          r.quantity_over_90,r.value_over_90,
          r.total_quantity,r.total_value
        ])
      ];
      const csv = "\uFEFF"+data.map(row=>
        row.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")
      ).join("\r\n");
      const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
      const a = document.createElement("a");
      a.href=url;
      a.download="تقرير-أعمار-المخزون.csv";
      a.click();
      URL.revokeObjectURL(url);
    };
  }

  async function load() {
    const client = getDB();
    const cid = getCompany();
    const asOf = $("iaDate").value;

    if (!client?.rpc || !cid) {
      $("iaResult").innerHTML = "لا توجد شركة محددة أو اتصال بقاعدة البيانات.";
      return;
    }
    if (!asOf) {
      alert("حدد تاريخ التقرير.");
      return;
    }

    $("iaResult").innerHTML = "جاري إعداد تقرير أعمار المخزون...";
    const {data,error} = await client.rpc("ops_inventory_aging_report",{
      p_company_id:cid,
      p_as_of_date:asOf
    });

    if (error) {
      $("iaResult").innerHTML = `<div class="ia-panel">تعذر تحميل التقرير: ${esc(error.message)}</div>`;
      return;
    }
    draw(data);
  }

  function open() {
    styles();
    if ($("pageTitle")) $("pageTitle").textContent = "أعمار المخزون";
    document.querySelectorAll("#nav button").forEach(b=>b.classList.remove("active"));

    $("content").innerHTML = `
      <div class="ia">
        <div class="ia-head">
          <div>
            <h2>تقرير أعمار المخزون</h2>
            <div style="color:#778397;font-size:13px">توزيع المخزون المتبقي حسب عمر دفعات الدخول</div>
          </div>
          <div class="ia-tools">
            <label>حتى تاريخ</label>
            <input type="date" id="iaDate" value="${dateText(today)}">
            <button id="iaLoad">عرض التقرير</button>
          </div>
        </div>
        <div id="iaResult"></div>
      </div>
    `;
    $("iaLoad").onclick = load;
    load();
  }

  function install() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-inventory-aging-entry="1"]')) return;
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.inventoryAgingEntry = "1";
    b.textContent = "▤ تقرير أعمار المخزون";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);
    b.addEventListener("click",e=>{
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    },true);
  }

  window.opsOpenInventoryAging = open;
  install();
  document.addEventListener("DOMContentLoaded",install);
})();