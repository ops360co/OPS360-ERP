(() => {
  if (window.OPS_ITEM_PROFITABILITY_LOADED) return;
  window.OPS_ITEM_PROFITABILITY_LOADED = true;

  const $ = id => document.getElementById(id);
  let rows = [];

  function dbClient() {
    if (typeof db !== "undefined" && db?.rpc) return db;
    if (typeof supabaseClient !== "undefined" && supabaseClient?.rpc) return supabaseClient;
    return window.db || window.supabaseClient;
  }

  function company() {
    if (typeof companyId !== "undefined" && companyId) return companyId;
    return window.companyId || window.currentCompanyId;
  }

  const today = new Date();
  const dateText = d =>
    `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;

  const money = v => v == null ? "غير متاح" :
    Number(v).toLocaleString("ar-EG",{minimumFractionDigits:2,maximumFractionDigits:2});

  const qty = v => Number(v || 0).toLocaleString("ar-EG",{maximumFractionDigits:3});

  const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  function styles() {
    if ($("ipStyles")) return;
    const s = document.createElement("style");
    s.id = "ipStyles";
    s.textContent = `
      .ip{direction:rtl;color:#172033}
      .ip-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:15px}
      .ip-head h2{margin:0;font-size:21px}
      .ip-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .ip input{padding:9px;border:1px solid #dce3ed;border-radius:8px;font:inherit}
      .ip button{padding:9px 14px;border:0;border-radius:8px;background:#173b68;color:white;cursor:pointer;font:inherit}
      .ip button.secondary{background:#edf2f8;color:#173b68}
      .ip-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}
      .ip-card,.ip-panel{background:white;border:1px solid #e7ecf2;border-radius:11px;padding:14px}
      .ip-card small{display:block;color:#778397;margin-bottom:8px}
      .ip-card strong{font-size:20px;overflow-wrap:anywhere}
      .ip-panel{overflow:auto}
      .ip table{width:100%;border-collapse:collapse;min-width:1050px;font-size:13px}
      .ip th,.ip td{padding:11px 9px;text-align:right;border-bottom:1px solid #edf0f4;white-space:nowrap}
      .ip th{background:#f6f8fb;color:#68758b}
      .ip .warning{color:#b45309;font-weight:600}
      .ip .positive{color:#15803d;font-weight:600}
      .ip .negative{color:#b91c1c;font-weight:600}
      .ip-note{margin:12px 0;color:#778397;font-size:12px;line-height:1.8}
      @media(max-width:900px){.ip-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:520px){.ip-kpis{grid-template-columns:1fr}}
    `;
    document.head.appendChild(s);
  }

  function draw(data) {
    rows = data || [];
    const sales = rows.reduce((a,r)=>a+Number(r.sales_amount||0),0);
    const knownCost = rows.reduce((a,r)=>a+Number(r.cost_amount||0),0);
    const profitRows = rows.filter(r=>r.gross_profit!=null);
    const profit = profitRows.reduce((a,r)=>a+Number(r.gross_profit||0),0);
    const coverage = rows.length
      ? rows.reduce((a,r)=>a+Number(r.cost_coverage||0),0)/rows.length
      : 0;

    $("ipResult").innerHTML = `
      <div class="ip-kpis">
        <div class="ip-card"><small>إجمالي المبيعات</small><strong>${money(sales)}</strong></div>
        <div class="ip-card"><small>التكلفة المسجلة</small><strong>${money(knownCost)}</strong></div>
        <div class="ip-card"><small>مجمل الربح للأصناف مكتملة التكلفة</small><strong>${money(profit)}</strong></div>
        <div class="ip-card"><small>متوسط تغطية التكلفة</small><strong>${money(coverage)}%</strong></div>
      </div>
      <div class="ip-panel">
        <div class="ip-tools" style="justify-content:space-between;margin-bottom:12px">
          <h3 style="margin:0">ربحية الأصناف</h3>
          <input id="ipSearch" placeholder="ابحث عن صنف">
        </div>
        <table>
          <thead>
            <tr>
              <th>الكود</th><th>الصنف</th><th>الكمية المباعة</th>
              <th>المبيعات</th><th>كمية التكلفة</th><th>التكلفة</th>
              <th>مجمل الربح</th><th>هامش الربح</th><th>تغطية التكلفة</th>
            </tr>
          </thead>
          <tbody id="ipRows"></tbody>
        </table>
        <p class="ip-note">
          الربح والهامش يظهران فقط عند اكتمال تغطية تكلفة الكمية المباعة.
          الأصناف ذات التكلفة الناقصة لا تُعرض لها أرباح تقديرية.
        </p>
      </div>
    `;

    function renderRows(list) {
      $("ipRows").innerHTML = list.length ? list.map(r => {
        const profitClass = r.gross_profit == null ? "warning" :
          Number(r.gross_profit) >= 0 ? "positive" : "negative";
        return `<tr>
          <td>${esc(r.item_code)}</td>
          <td>${esc(r.item_name)}</td>
          <td>${qty(r.sold_quantity)}</td>
          <td>${money(r.sales_amount)}</td>
          <td>${qty(r.cost_quantity)}</td>
          <td>${money(r.cost_amount)}</td>
          <td class="${profitClass}">${money(r.gross_profit)}</td>
          <td>${r.profit_margin == null ? "غير متاح" : money(r.profit_margin)+"%"}</td>
          <td>${money(r.cost_coverage)}%</td>
        </tr>`;
      }).join("") : `<tr><td colspan="9" style="text-align:center;padding:25px">لا توجد بيانات</td></tr>`;
    }

    renderRows(rows);
    $("ipSearch").oninput = () => {
      const q = $("ipSearch").value.trim().toLowerCase();
      renderRows(rows.filter(r =>
        String(r.item_code||"").toLowerCase().includes(q) ||
        String(r.item_name||"").toLowerCase().includes(q)
      ));
    };
  }

  async function load() {
    const client = dbClient();
    const cid = company();
    const from = $("ipFrom").value;
    const to = $("ipTo").value;

    if (!client?.rpc || !cid) {
      $("ipResult").innerHTML = "لا توجد شركة محددة أو اتصال بقاعدة البيانات.";
      return;
    }
    if (!from || !to || from > to) {
      alert("حدد فترة زمنية صحيحة.");
      return;
    }

    $("ipResult").innerHTML = "جاري تحميل تقرير الربحية...";
    const {data,error} = await client.rpc("ops_item_profitability_report",{
      p_company_id:cid,
      p_from_date:from,
      p_to_date:to
    });

    if (error) {
      $("ipResult").innerHTML = `<div class="ip-panel">تعذر تحميل التقرير: ${esc(error.message)}</div>`;
      return;
    }
    draw(data);
  }

  function open() {
    styles();
    if ($("pageTitle")) $("pageTitle").textContent = "ربحية الأصناف";
    document.querySelectorAll("#nav button").forEach(b=>b.classList.remove("active"));

    const yearStart = new Date(today.getFullYear(),0,1);
    $("content").innerHTML = `
      <div class="ip">
        <div class="ip-head">
          <div>
            <h2>تقرير ربحية الأصناف</h2>
            <div style="color:#778397;font-size:13px">تحليل الإيراد والتكلفة الفعلية من حركات المخزون</div>
          </div>
          <div class="ip-tools">
            <label>من</label><input type="date" id="ipFrom" value="${dateText(yearStart)}">
            <label>إلى</label><input type="date" id="ipTo" value="${dateText(today)}">
            <button id="ipLoad">عرض التقرير</button>
          </div>
        </div>
        <div id="ipResult"></div>
      </div>`;
    $("ipLoad").onclick = load;
    load();
  }

  function install() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-item-profit-entry="1"]')) return;
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.itemProfitEntry = "1";
    b.textContent = "▤ ربحية الأصناف";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);
    b.addEventListener("click",e=>{
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    },true);
  }

  window.opsOpenItemProfitability = open;
  install();
  document.addEventListener("DOMContentLoaded",install);
})();