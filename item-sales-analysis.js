(() => {
  if (window.OPS_ITEM_SALES_ANALYSIS_LOADED) return;
  window.OPS_ITEM_SALES_ANALYSIS_LOADED = true;

  const $ = id => document.getElementById(id);
  let allRows = [];

  function getDB() {
    if (typeof db !== "undefined" && db?.rpc) return db;
    if (typeof supabaseClient !== "undefined" && supabaseClient?.rpc) return supabaseClient;
    return window.db || window.supabaseClient || null;
  }

  function getCompany() {
    if (typeof companyId !== "undefined" && companyId) return companyId;
    return window.companyId || window.currentCompanyId || null;
  }

  function dateValue(d) {
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }

  function money(v) {
    return Number(v || 0).toLocaleString("ar-EG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function quantity(v) {
    return Number(v || 0).toLocaleString("ar-EG", {
      maximumFractionDigits: 3
    });
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  function addStyles() {
    if ($("opsItemSalesStyles")) return;
    const s = document.createElement("style");
    s.id = "opsItemSalesStyles";
    s.textContent = `
      .isa{direction:rtl;color:#172033}
      .isa-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}
      .isa-head h2{margin:0;font-size:22px}
      .isa-muted{color:#778397;font-size:13px}
      .isa-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .isa input{border:1px solid #dce3ed;border-radius:8px;padding:9px;font:inherit;background:white}
      .isa button{border:0;border-radius:8px;padding:9px 15px;background:#173b68;color:white;cursor:pointer;font:inherit}
      .isa button.secondary{background:#edf2f8;color:#173b68}
      .isa-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:15px}
      .isa-card,.isa-panel{background:white;border:1px solid #e7ecf2;border-radius:12px;padding:15px}
      .isa-card small{display:block;color:#778397;margin-bottom:8px}
      .isa-card strong{font-size:21px;overflow-wrap:anywhere}
      .isa-table-wrap{overflow:auto}
      .isa table{width:100%;border-collapse:collapse;min-width:750px;font-size:13px}
      .isa th,.isa td{padding:11px 10px;text-align:right;border-bottom:1px solid #edf0f4;white-space:nowrap}
      .isa th{background:#f6f8fb;color:#68758b}
      .isa-bar{height:9px;background:#edf1f6;border-radius:20px;overflow:hidden;min-width:90px}
      .isa-bar i{display:block;height:100%;background:#3478bd;border-radius:20px}
      .isa-search{min-width:190px}
      .isa-empty{text-align:center;padding:25px;color:#778397}
      @media(max-width:750px){.isa-kpis{grid-template-columns:1fr}}
    `;
    document.head.appendChild(s);
  }

  function makeRows(rows,max) {
    if (!rows.length) {
      return `<tr><td colspan="6" class="isa-empty">لا توجد مبيعات أصناف خلال الفترة</td></tr>`;
    }

    return rows.map(r => `
      <tr>
        <td>${esc(r.item_code || "—")}</td>
        <td>${esc(r.item_name)}</td>
        <td>${quantity(r.total_quantity)}</td>
        <td>${money(r.total_sales)}</td>
        <td>${money(r.average_sale_price)}</td>
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            <span>${money(r.sales_percentage)}%</span>
            <div class="isa-bar"><i style="width:${Math.max(0,Math.min(100,Number(r.total_sales)/max*100))}%"></i></div>
          </div>
        </td>
      </tr>
    `).join("");
  }

  function exportCSV() {
    const lines = [
      ["كود الصنف","اسم الصنف","الكمية المباعة","إجمالي المبيعات","متوسط سعر البيع","نسبة المبيعات"],
      ...allRows.map(r => [
        r.item_code,r.item_name,r.total_quantity,
        r.total_sales,r.average_sale_price,r.sales_percentage
      ])
    ];

    const content = "\uFEFF" + lines.map(row =>
      row.map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(",")
    ).join("\r\n");

    const url = URL.createObjectURL(new Blob([content], {
      type:"text/csv;charset=utf-8"
    }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "تحليل-مبيعات-الأصناف.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function draw(rows) {
    allRows = rows || [];

    const totalSales = allRows.reduce((s,r) => s + Number(r.total_sales || 0), 0);
    const totalQty = allRows.reduce((s,r) => s + Number(r.total_quantity || 0), 0);
    const count = allRows.length;
    const max = Math.max(1,...allRows.map(r => Number(r.total_sales || 0)));

    $("isaResult").innerHTML = `
      <div class="isa-kpis">
        <div class="isa-card"><small>إجمالي مبيعات الأصناف</small><strong>${money(totalSales)}</strong></div>
        <div class="isa-card"><small>إجمالي الكميات المباعة</small><strong>${quantity(totalQty)}</strong></div>
        <div class="isa-card"><small>عدد الأصناف المباعة</small><strong>${count.toLocaleString("ar-EG")}</strong></div>
      </div>

      <div class="isa-panel">
        <div class="isa-tools" style="justify-content:space-between;margin-bottom:14px">
          <h3 style="margin:0">ترتيب الأصناف حسب قيمة المبيعات</h3>
          <input id="isaSearch" class="isa-search" placeholder="ابحث بكود أو اسم الصنف">
        </div>
        <div class="isa-table-wrap">
          <table>
            <thead>
              <tr>
                <th>كود الصنف</th>
                <th>اسم الصنف</th>
                <th>الكمية المباعة</th>
                <th>إجمالي المبيعات</th>
                <th>متوسط سعر البيع</th>
                <th>نسبة المبيعات</th>
              </tr>
            </thead>
            <tbody id="isaRows">${makeRows(allRows,max)}</tbody>
            <tfoot>
              <tr style="font-weight:bold;background:#f6f8fb">
                <td colspan="2">الإجمالي</td>
                <td>${quantity(totalQty)}</td>
                <td>${money(totalSales)}</td>
                <td>—</td>
                <td>${count ? "100%" : "0%"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;

    $("isaSearch").oninput = () => {
      const q = $("isaSearch").value.trim().toLowerCase();
      const filtered = allRows.filter(r =>
        String(r.item_code || "").toLowerCase().includes(q) ||
        String(r.item_name || "").toLowerCase().includes(q)
      );
      $("isaRows").innerHTML = makeRows(filtered,max);
    };

    $("isaExport").disabled = !allRows.length;
    $("isaExport").onclick = exportCSV;
  }

  async function load() {
    const dbClient = getDB();
    const cid = getCompany();
    const from = $("isaFrom").value;
    const to = $("isaTo").value;

    if (!dbClient?.rpc || !cid) {
      $("isaResult").innerHTML = `<div class="isa-empty">يجب اختيار الشركة والتأكد من اتصال قاعدة البيانات.</div>`;
      return;
    }

    if (!from || !to || from > to) {
      alert("حدد فترة زمنية صحيحة.");
      return;
    }

    $("isaResult").innerHTML = `<div class="isa-empty">جاري تحليل مبيعات الأصناف...</div>`;

    const {data,error} = await dbClient.rpc("ops_item_sales_analysis", {
      p_company_id:cid,
      p_from_date:from,
      p_to_date:to
    });

    if (error) {
      $("isaResult").innerHTML = `
        <div class="isa-panel">
          <b>تعذر تحميل التقرير</b>
          <p class="isa-muted">${esc(error.message)}</p>
        </div>`;
      return;
    }

    draw(data || []);
  }

  function open() {
    document.querySelectorAll("#nav button").forEach(b => b.classList.remove("active"));
    window.activeTab = "item_sales_analysis";
    if ($("pageTitle")) $("pageTitle").textContent = "تحليل مبيعات الأصناف";
    addStyles();

    const today = new Date();
    const first = new Date(today.getFullYear(),0,1);

    $("content").innerHTML = `
      <div class="isa">
        <div class="isa-head">
          <div>
            <h2>تحليل المبيعات حسب الأصناف</h2>
            <div class="isa-muted">الكميات وقيمة المبيعات ومتوسط سعر البيع لكل صنف</div>
          </div>
          <div class="isa-tools">
            <label>من</label>
            <input type="date" id="isaFrom" value="${dateValue(first)}">
            <label>إلى</label>
            <input type="date" id="isaTo" value="${dateValue(today)}">
            <button id="isaLoad">عرض التقرير</button>
            <button id="isaExport" class="secondary" disabled>تصدير CSV</button>
          </div>
        </div>
        <div id="isaResult"></div>
      </div>`;

    $("isaLoad").onclick = load;
    load();
  }

  function install() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-item-sales-entry="1"]')) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.itemSalesEntry = "1";
    b.textContent = "▤ تحليل مبيعات الأصناف";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);

    b.addEventListener("click",e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    },true);
  }

  window.opsOpenItemSalesAnalysis = open;
  install();
  document.addEventListener("DOMContentLoaded",install);
})();