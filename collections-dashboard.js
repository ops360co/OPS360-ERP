(() => {
  if (window.OPS_COLLECTIONS_DASHBOARD_LOADED) return;
  window.OPS_COLLECTIONS_DASHBOARD_LOADED = true;

  const $ = id => document.getElementById(id);

  function getClient() {
    if (typeof db !== "undefined" && db?.rpc) return db;
    if (typeof supabaseClient !== "undefined" && supabaseClient?.rpc) return supabaseClient;
    if (window.db?.rpc) return window.db;
    if (window.supabaseClient?.rpc) return window.supabaseClient;
    return null;
  }

  function getCompanyId() {
    if (typeof companyId !== "undefined" && companyId) return companyId;
    return window.companyId || window.currentCompanyId || null;
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  function money(v) {
    return Number(v || 0).toLocaleString("ar-EG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function localDate() {
    const d = new Date();
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0")
    ].join("-");
  }

  function field(row, names) {
    for (const n of names) {
      if (row[n] !== undefined && row[n] !== null) return Number(row[n]) || 0;
    }
    return 0;
  }

  function normalize(row) {
    return {
      id: row.party_id || row.id,
      code: row.party_code || row.code || "",
      name: row.party_name || row.name || "طرف بدون اسم",
      type: String(row.account_type || row.party_type || "").toLowerCase(),
      current: field(row, ["current_amount","current_due","not_due","current"]),
      d1: field(row, ["days_1_30","due_1_30","age_1_30","bucket_1_30"]),
      d2: field(row, ["days_31_60","due_31_60","age_31_60","bucket_31_60"]),
      d3: field(row, ["days_61_90","due_61_90","age_61_90","bucket_61_90"]),
      d4: field(row, ["over_90","over_90_days","due_over_90","age_over_90","bucket_over_90"]),
      total: field(row, ["total_due","balance_due","total_balance"])
    };
  }

  let rows = [];
  let selected = null;

  function addStyles() {
    if ($("opsCollectionsStyles")) return;
    const s = document.createElement("style");
    s.id = "opsCollectionsStyles";
    s.textContent = `
      .oc-wrap{direction:rtl;color:#172033;font-family:inherit}
      .oc-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:18px}
      .oc-head h2{margin:0;font-size:22px}
      .oc-muted{color:#778197;font-size:13px}
      .oc-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .oc-btn{border:0;border-radius:8px;padding:9px 15px;cursor:pointer;background:#173b68;color:white;font:inherit}
      .oc-btn.light{background:#edf2f8;color:#173b68}
      .oc-input{border:1px solid #dce2eb;border-radius:8px;padding:9px 12px;font:inherit;background:white}
      .oc-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
      .oc-card{background:white;border:1px solid #e8edf3;border-radius:12px;padding:16px;min-width:0}
      .oc-card .cap{font-size:13px;color:#778197;margin-bottom:9px}
      .oc-card .num{font-size:22px;font-weight:700;color:#172d4c;overflow-wrap:anywhere}
      .oc-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px}
      .oc-panel{background:white;border:1px solid #e8edf3;border-radius:12px;padding:15px;min-width:0}
      .oc-panel h3{font-size:16px;margin:0 0 13px}
      .oc-table-wrap{overflow:auto}
      .oc-table{width:100%;border-collapse:collapse;min-width:520px;font-size:13px}
      .oc-table th,.oc-table td{padding:11px 9px;border-bottom:1px solid #edf0f4;text-align:right;white-space:nowrap}
      .oc-table th{background:#f7f9fc;color:#69758b;font-weight:600}
      .oc-table tr[data-party]{cursor:pointer}
      .oc-table tr[data-party]:hover{background:#f3f7fc}
      .oc-bar-row{display:grid;grid-template-columns:95px 1fr 90px;gap:9px;align-items:center;margin:13px 0;font-size:13px}
      .oc-bar{height:10px;background:#edf1f6;border-radius:20px;overflow:hidden}
      .oc-bar i{display:block;height:100%;background:#3478bd;border-radius:20px}
      .oc-detail{background:#f7f9fc;border:1px solid #e5eaf1;border-radius:10px;padding:14px;margin-top:14px}
      .oc-detail-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
      .oc-detail-grid div{background:white;border-radius:8px;padding:10px}
      .oc-detail-grid small{display:block;color:#778197;margin-bottom:6px}
      .oc-empty{padding:25px;text-align:center;color:#8791a3}
      @media(max-width:900px){.oc-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.oc-grid{grid-template-columns:1fr}}
      @media(max-width:560px){.oc-kpis{grid-template-columns:1fr 1fr}.oc-detail-grid{grid-template-columns:1fr 1fr}.oc-card .num{font-size:18px}}
    `;
    document.head.appendChild(s);
  }

  function renderTable(list, title) {
    if (!list.length) return `<div class="oc-empty">لا توجد أرصدة مستحقة حاليًا</div>`;
    return `
      <div class="oc-table-wrap">
        <table class="oc-table">
          <thead><tr><th>كود الطرف</th><th>اسم الطرف</th><th>الرصيد المستحق</th></tr></thead>
          <tbody>
            ${list.map(p => `
              <tr data-party="${esc(p.id)}">
                <td>${esc(p.code)}</td>
                <td>${esc(p.name)}</td>
                <td><b>${money(p.total)}</b></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>`;
  }

  function showDetails(p) {
    selected = p;
    const box = $("ocSelectedDetails");
    if (!box) return;
    box.innerHTML = `
      <div class="oc-detail">
        <b>${esc(p.name)}</b>
        <span class="oc-muted"> — ${p.type === "supplier" ? "مورد" : "عميل"}</span>
        <div class="oc-detail-grid" style="margin-top:12px">
          <div><small>غير مستحق</small><b>${money(p.current)}</b></div>
          <div><small>1 إلى 30 يوم</small><b>${money(p.d1)}</b></div>
          <div><small>31 إلى 60 يوم</small><b>${money(p.d2)}</b></div>
          <div><small>61 إلى 90 يوم</small><b>${money(p.d3)}</b></div>
          <div><small>أكثر من 90 يوم</small><b>${money(p.d4)}</b></div>
        </div>
        <div style="margin-top:12px">إجمالي الرصيد المستحق: <b>${money(p.total)}</b></div>
      </div>`;
  }

  function draw(data, asOf) {
    rows = data.map(normalize).filter(p => p.total > 0);
    const customers = rows.filter(p => p.type === "customer");
    const suppliers = rows.filter(p => p.type === "supplier");

    const sum = (list, key) => list.reduce((a,p) => a + p[key], 0);
    const overdue = p => p.d1 + p.d2 + p.d3 + p.d4;

    const customerTotal = sum(customers, "total");
    const supplierTotal = sum(suppliers, "total");
    const overdueTotal = rows.reduce((a,p) => a + overdue(p), 0);
    const total = customerTotal + supplierTotal;

    const topCustomers = [...customers].sort((a,b) => b.total-a.total).slice(0,10);
    const topSuppliers = [...suppliers].sort((a,b) => b.total-a.total).slice(0,10);

    const aging = [
      ["غير مستحق", sum(rows,"current")],
      ["1–30 يوم", sum(rows,"d1")],
      ["31–60 يوم", sum(rows,"d2")],
      ["61–90 يوم", sum(rows,"d3")],
      ["أكثر من 90 يوم", sum(rows,"d4")]
    ];
    const max = Math.max(1, ...aging.map(x => x[1]));

    $("content").innerHTML = `
      <div class="oc-wrap">
        <div class="oc-head">
          <div>
            <h2>لوحة متابعة التحصيل والمدفوعات</h2>
            <div class="oc-muted">متابعة أرصدة العملاء والموردين وأعمار الديون</div>
          </div>
          <div class="oc-actions">
            <label class="oc-muted">حتى تاريخ</label>
            <input class="oc-input" type="date" id="ocAsOf" value="${esc(asOf)}">
            <button class="oc-btn" id="ocRefresh">تحديث البيانات</button>
          </div>
        </div>

        <div class="oc-kpis">
          <div class="oc-card"><div class="cap">إجمالي مديونيات العملاء</div><div class="num">${money(customerTotal)}</div></div>
          <div class="oc-card"><div class="cap">إجمالي مستحقات الموردين</div><div class="num">${money(supplierTotal)}</div></div>
          <div class="oc-card"><div class="cap">إجمالي المبالغ المتأخرة</div><div class="num">${money(overdueTotal)}</div></div>
          <div class="oc-card"><div class="cap">إجمالي الأرصدة المستحقة</div><div class="num">${money(total)}</div></div>
        </div>

        <div class="oc-grid">
          <div class="oc-panel">
            <h3>أكبر 10 عملاء مديونية</h3>
            ${renderTable(topCustomers,"العملاء")}
          </div>
          <div class="oc-panel">
            <h3>أكبر 10 موردين مستحقات</h3>
            ${renderTable(topSuppliers,"الموردون")}
          </div>
        </div>

        <div class="oc-panel">
          <h3>توزيع الأرصدة حسب عمر الدين</h3>
          ${aging.map(([name,value]) => `
            <div class="oc-bar-row">
              <span>${name}</span>
              <div class="oc-bar"><i style="width:${Math.min(100,value/max*100)}%"></i></div>
              <b>${money(value)}</b>
            </div>
          `).join("")}
        </div>
        <div id="ocSelectedDetails"></div>
      </div>
    `;

    $("ocRefresh").onclick = () => load($("ocAsOf").value);
    document.querySelectorAll("#content tr[data-party]").forEach(tr => {
      tr.onclick = () => {
        const p = rows.find(x => String(x.id) === tr.dataset.party);
        if (p) showDetails(p);
      };
    });
  }

  async function load(asOf = localDate()) {
    const client = getClient();
    const cid = getCompanyId();

    if (!client) {
      $("content").innerHTML = `<div class="oc-empty">تعذر الوصول إلى اتصال قاعدة البيانات. راجع اسم متغير اتصال Supabase في التطبيق.</div>`;
      return;
    }
    if (!cid) {
      $("content").innerHTML = `<div class="oc-empty">يجب اختيار شركة أولًا لعرض لوحة التحصيل والمدفوعات.</div>`;
      return;
    }

    $("content").innerHTML = `<div class="oc-empty">جاري تحميل بيانات التحصيل والمدفوعات...</div>`;

    const { data, error } = await client.rpc("ops_party_aging_report", {
      p_company_id: cid,
      p_as_of_date: asOf
    });

    if (error) {
      $("content").innerHTML = `
        <div class="oc-panel">
          <b>تعذر تحميل التقرير</b>
          <p class="oc-muted">${esc(error.message)}</p>
        </div>`;
      return;
    }
    addStyles();
    draw(data || [], asOf);
  }

  function open() {
    const nav = $("nav");
    if (nav) {
      document.querySelectorAll("#nav button").forEach(b => b.classList.remove("active"));
    }
    window.activeTab = "collections_dashboard";
    const title = $("pageTitle");
    if (title) title.textContent = "متابعة التحصيل والمدفوعات";
    load();
  }

  function installNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-collections-entry="1"]')) return;

    const b = document.createElement("button");
    b.type = "button";
    b.dataset.collectionsEntry = "1";
    b.textContent = "▤ متابعة التحصيل والمدفوعات";
    b.style.cssText = "width:100%;text-align:right";
    nav.appendChild(b);

    b.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      open();
    }, true);
  }

  window.opsOpenCollectionsDashboard = open;
  installNavigation();
  document.addEventListener("DOMContentLoaded", installNavigation);
})();