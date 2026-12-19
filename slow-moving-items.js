(() => {
  if (window.OPS_SLOW_ITEMS_LOADED) return;
  window.OPS_SLOW_ITEMS_LOADED = true;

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
    minimumFractionDigits:2,
    maximumFractionDigits:2
  });

  const qty = v => Number(v || 0).toLocaleString("ar-EG", {
    maximumFractionDigits:3
  });

  const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  function styles() {
    if ($("smiStyles")) return;
    const s = document.createElement("style");
    s.id = "smiStyles";
    s.textContent = `
      .smi{direction:rtl;color:#172033}
      .smi-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:15px}
      .smi-head h2{margin:0;font-size:21px}
      .smi-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .smi input,.smi select{padding:9px;border:1px solid #dce3ed;border-radius:8px;background:white;font:inherit}
      .smi button{padding:9px 14px;border:0;border-radius:8px;background:#173b68;color:white;cursor:pointer;font:inherit}
      .smi button.secondary{background:#edf2f8;color:#173b68}
      .smi-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}
      .smi-card,.smi-panel{background:white;border:1px solid #e7ecf2;border-radius:11px;padding:14px}
      .smi-card small{display:block;color:#778397;margin-bottom:8px}
      .smi-card strong{font-size:20px;overflow-wrap:anywhere}
      .smi-panel{overflow:auto}
      .smi table{width:100%;border-collapse:collapse;min-width:900px;font-size:13px}
      .smi th,.smi td{padding:11px 9px;text-align:right;border-bottom:1px solid #edf0f4;white-space:nowrap}
      .smi th{background:#f6f8fb;color:#68758b}
      .smi .status{padding:4px 8px;border-radius:20px;background:#edf2f8}
      .smi .stale{background:#fff0e8;color:#b45309}
      .smi .slow{background:#fff8df;color:#946200}
      .smi .active{background:#e8f7ee;color:#15803d}
      .smi .empty{background:#edf2f8;color:#64748b}
      @media(max-width:850px){.smi-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:500px){.smi-kpis{grid-template-columns:1fr}}
    `;
    document.head.appendChild(s);
  }

  function statusClass(value) {
    if (value === "راكد" || value === "راكد - لم يسبق بيعه") return "stale";
    if (value === "بطيء الحركة") return "slow";
    if (value === "نشط") return "active";
    return "empty";
  }

  function exportCSV() {
    const data = [
      ["كود الصنف","اسم الصنف","رصيد المخزون","متوسط التكلفة","قيمة المخزون","آخر بيع","أيام بدون بيع","التصنيف"],
      ...rows.map(r=>[
        r.item_code,r.item_name,r.stock_quantity,r.average_cost,
        r.stock_value,r.last_sale_date || "لم يسبق بيعه",
        r.days_without_sale ?? "",r.classification
      ])
    ];

    const csv = "\uFEFF" + data.map(row=>
      row.map(v=>`"${String(v ?? "").replace(/"/g,'""')}"`).join(",")
    ).join("\r\n");

    const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a = document.createElement("a");
    a.href = url;
    a.download = "تقرير-الأصناف-الراكدة.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function draw(data) {
    rows = data || [];

    const stale = rows.filter(r=>String(r.classification).startsWith("راكد"));
    const slow = rows.filter(r=>r.classification==="بطيء الحركة");
    const active = rows.filter(r=>r.classification==="نشط");
    const staleValue = stale.reduce((s,r)=>s+Number(r.stock_value||0),0);
    const totalValue = rows.reduce((s,r)=>s+Number(r.stock_value||0),0);

    $("smiResult").innerHTML = `
      <div class="smi-kpis">
        <div class="smi-card"><small>الأصناف الراكدة</small><strong>${stale.length.toLocaleString("ar-EG")}</strong></div>
        <div class="smi-card"><small>الأصناف بطيئة الحركة</small><strong>${slow.length.toLocaleString("ar-EG")}</strong></div>
        <div class="smi-card"><small>قيمة مخزون الأصناف الراكدة</small><strong>${money(staleValue)}</strong></div>
        <div class="smi-card"><small>إجمالي قيمة المخزون</small><strong>${money(totalValue)}</strong></div>
      </div>

      <div class="smi-panel">
        <div class="smi-tools" style="justify-content:space-between;margin-bottom:13px">
          <h3 style="margin:0">تفاصيل حركة الأصناف</h3>
          <div class="smi-tools">
            <input id="smiSearch" placeholder="ابحث عن صنف">
            <select id="smiFilter">
              <option value="">كل التصنيفات</option>
              <option value="راكد">راكد</option>
              <option value="بطيء الحركة">بطيء الحركة</option>
              <option value="نشط">نشط</option>
              <option value="بدون مخزون">بدون مخزون</option>
            </select>
            <button id="smiExport" class="secondary">تصدير CSV</button>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>كود الصنف</th>
              <th>اسم الصنف</th>
              <th>الرصيد</th>
              <th>متوسط التكلفة</th>
              <th>قيمة المخزون</th>
              <th>آخر بيع</th>
              <th>أيام بدون بيع</th>
              <th>التصنيف</th>
            </tr>
          </thead>
          <tbody id="smiRows"></tbody>
        </table>
      </div>
    `;

    function filterRows() {
      const q = $("smiSearch").value.trim().toLowerCase();
      const f = $("smiFilter").value;
      const filtered = rows.filter(r=>{
        const matchText =
          String(r.item_code||"").toLowerCase().includes(q) ||
          String(r.item_name||"").toLowerCase().includes(q);
        const matchStatus = !f ||
          (f==="راكد" ? String(r.classification).startsWith("راكد") :
           r.classification===f);
        return matchText && matchStatus;
      });

      $("smiRows").innerHTML = filtered.length ? filtered.map(r=>`
        <tr>
          <td>${esc(r.item_code)}</td>
          <td>${esc(r.item_name)}</td>
          <td>${qty(r.stock_quantity)}</td>
          <td>${money(r.average_cost)}</td>
          <td>${money(r.stock_value)}</td>
          <td>${esc(r.last_sale_date || "لم يسبق بيعه")}</td>
          <td>${r.days_without_sale == null ? "—" : Number(r.days_without_sale).toLocaleString("ar-EG")}</td>
          <td><span class="status ${statusClass(r.classification)}">${esc(r.classification)}</span></td>
        </tr>
      `).join("") : `<tr><td colspan="8" style="text-align:center;padding:25px">لا توجد نتائج</td></tr>`;
    }

    $("smiSearch").oninput = filterRows;
    $("smiFilter").onchange = filterRows;
    $("smiExport").onclick = exportCSV;
    filterRows();
  }

  async function load() {
    const client = getDB();
    const cid = getCompany();
    const asOf = $("smiDate").value;
    const slowDays = Number($("smiSlow").value);
    const staleDays = Number($("smiStale").value);

    if (!client?.rpc || !cid) {
      $("smiResult").innerHTML = "لا توجد شركة محددة أو اتصال بقاعدة البيانات.";
      return;
    }

    if (!asOf || slowDays < 1 || staleDays <= slowDays) {
      alert("حدد تاريخًا صحيحًا، واجعل فترة الركود أكبر من فترة بطء الحركة.");
      return;
    }

    $("smiResult").innerHTML = "جاري تحميل التقرير...";

    const {data,error} = await client.rpc("ops_slow_moving_items_report",{
      p_company_id:cid,
      p_as_of_date:asOf,
      p_slow_days:slowDays,
      p_stagnant_days:staleDays
    });

    if (error) {
      $("smiResult").innerHTML = `<div class="smi-panel">تعذر تحميل التقرير: ${esc(error.message)}</div>`;
      return;
    }

    draw(data);
  }

  function open() {
    styles();
    if ($("pageTitle")) $("pageTitle").textContent = "الأصناف الراكدة وبطيئة الحركة";
    document.querySelectorAll("#nav button").forEach(b=>b.classList.remove("active"));

    $("content").innerHTML = `
      <div class="smi">
        <div class="smi-head">
          <div>
            <h2>الأصناف الراكدة وبطيئة الحركة</h2>
            <div style="color:#778397;font-size:13px">متابعة المخزون الذي لم يتحرك خلال الفترة المحددة</div>
          </div>
          <div class="smi-tools">
            <label>حتى تاريخ</label>
            <input type="date" id="smiDate" value="${dateText(today)}">
            <label>بطيء بعد</label>
            <input type="number" id="smiSlow" min="1" value="30" style="width:75px">
            <label>راكد بعد</label>
            <input type="number" id="smiStale" min="2" value="90" style="width:75px">
            <button id="smiLoad">عرض التقرير</button>
          </div>
        </div>
        <div id="smiResult"></div>
      </div>
    `;

    $("smiLoad").onclick = load;
    load();
  }

  function install() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-slow-items-entry="1"]')) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.slowItemsEntry = "1";
    b.textContent = "▤ الأصناف الراكدة وبطيئة الحركة";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);

    b.addEventListener("click",e=>{
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    },true);
  }

  window.opsOpenSlowMovingItems = open;
  install();
  document.addEventListener("DOMContentLoaded",install);
})();