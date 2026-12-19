(function () {
  if (window.__OPS_SLOW_MOVING_REPORT__) return;
  window.__OPS_SLOW_MOVING_REPORT__ = true;

  const $ = id => document.getElementById(id);
  const getDb = () => window.db || window.supabaseClient || window.supabase;
  const getCompany = () => window.companyId || window.currentCompanyId ||
    (typeof companyId !== "undefined" ? companyId : null);

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  const fmt = v => Number(v || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });

  let report = [];

  window.opsSlowMovingReport = async function () {
    const db = getDb();
    const cid = getCompany();

    if (!db || !cid) {
      alert("تعذر تحديد الشركة أو الاتصال بقاعدة البيانات.");
      return;
    }

    $("pageTitle").textContent = "الأصناف الراكدة وبطيئة الحركة";

    $("content").innerHTML = `
      <div class="smr-page" dir="rtl">
        <div class="smr-filters">
          <div>
            <label>حد الركود بالأيام</label>
            <input type="number" id="smrDays" value="90" min="1">
          </div>
          <div>
            <label>بحث عن صنف</label>
            <input id="smrSearch" placeholder="اسم الصنف أو الكود">
          </div>
          <div>
            <label>حالة الصنف</label>
            <select id="smrStatus">
              <option value="all">كل الحالات</option>
              <option value="never">لم يتم بيعه</option>
              <option value="stale">راكد</option>
              <option value="slow">بطيء الحركة</option>
              <option value="active">نشط</option>
              <option value="zero">رصيد صفر</option>
            </select>
          </div>
          <div class="smr-actions">
            <button id="smrLoad" class="smr-primary">تحديث التقرير</button>
            <button id="smrExport">تصدير CSV</button>
          </div>
        </div>

        <div class="smr-summary">
          <div class="smr-card"><span>إجمالي الأصناف</span><strong id="smrCount">0</strong></div>
          <div class="smr-card"><span>أصناف راكدة</span><strong id="smrStale">0</strong></div>
          <div class="smr-card"><span>لم يتم بيعها</span><strong id="smrNever">0</strong></div>
          <div class="smr-card"><span>قيمة المخزون الراكد</span><strong id="smrValue">0.00</strong></div>
        </div>

        <div class="smr-table-wrap">
          <table class="smr-table">
            <thead>
              <tr>
                <th>كود الصنف</th>
                <th>اسم الصنف</th>
                <th>الكمية الحالية</th>
                <th>متوسط التكلفة</th>
                <th>قيمة المخزون</th>
                <th>آخر بيع</th>
                <th>أيام دون بيع</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody id="smrRows">
              <tr><td colspan="8">جاري تحميل البيانات...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    if (!$("smrStyle")) {
      const style = document.createElement("style");
      style.id = "smrStyle";
      style.textContent = `
        .smr-page{padding:14px}
        .smr-filters{display:flex;align-items:end;flex-wrap:wrap;gap:12px;padding:14px;background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px;margin-bottom:14px}
        .smr-filters>div:not(.smr-actions){display:flex;flex-direction:column;gap:6px;min-width:160px}
        .smr-filters label{font-size:12px;color:var(--muted,#667085)}
        .smr-filters input,.smr-filters select{height:38px;padding:5px 9px;border:1px solid var(--border,#d8dee9);border-radius:7px;background:var(--card,#fff);color:inherit}
        .smr-actions{display:flex;gap:8px}
        .smr-actions button{height:38px;padding:0 14px;border:1px solid var(--border,#d8dee9);border-radius:7px;background:var(--card,#fff);color:inherit;cursor:pointer}
        .smr-actions .smr-primary{background:#1769aa;color:white;border-color:#1769aa}
        .smr-summary{display:grid;grid-template-columns:repeat(4,minmax(130px,1fr));gap:10px;margin-bottom:14px}
        .smr-card{padding:14px;background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px;display:flex;flex-direction:column;gap:8px}
        .smr-card span{font-size:12px;color:var(--muted,#667085)}
        .smr-card strong{font-size:21px}
        .smr-table-wrap{overflow:auto;max-height:calc(100vh - 320px);background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px}
        .smr-table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:12px}
        .smr-table th,.smr-table td{padding:11px 9px;text-align:right;border-bottom:1px solid var(--border,#edf0f4)}
        .smr-table th{position:sticky;top:0;background:var(--card,#f7f9fc);z-index:1}
        .smr-table tbody tr:hover{background:rgba(23,105,170,.05)}
        .smr-status{display:inline-block;padding:4px 9px;border-radius:20px;background:var(--bg-secondary,#eef2f7)}
        @media(max-width:850px){.smr-summary{grid-template-columns:repeat(2,minmax(130px,1fr))}}
      `;
      document.head.appendChild(style);
    }

    async function loadReport() {
      const days = Number($("smrDays").value);

      if (!Number.isInteger(days) || days < 1) {
        alert("أدخل عدد أيام صحيح.");
        return;
      }

      $("smrLoad").disabled = true;
      $("smrRows").innerHTML = '<tr><td colspan="8">جاري تحميل التقرير...</td></tr>';

      try {
        const [itemsResult, stockResult, salesResult] = await Promise.all([
          db.from("items")
            .select("id,code,name")
            .eq("company_id", cid)
            .order("name"),
          db.from("warehouse_stocks")
            .select("item_id,quantity,average_cost")
            .eq("company_id", cid),
          db.from("stock_movements")
            .select("item_id,movement_date,created_at")
            .eq("company_id", cid)
            .eq("movement_type", "sale")
            .gt("quantity_out", 0)
            .order("movement_date", {ascending:false})
        ]);

        if (itemsResult.error) throw itemsResult.error;
        if (stockResult.error) throw stockResult.error;
        if (salesResult.error) throw salesResult.error;

        const itemMap = new Map(
          (itemsResult.data || []).map(x => [x.id, x])
        );

        const stocks = new Map();

        (stockResult.data || []).forEach(s => {
          const old = stocks.get(s.item_id) || {quantity:0,value:0};
          const qty = Number(s.quantity || 0);
          old.quantity += qty;
          old.value += qty * Number(s.average_cost || 0);
          stocks.set(s.item_id, old);
        });

        const lastSales = new Map();

        (salesResult.data || []).forEach(s => {
          const old = lastSales.get(s.item_id);
          if (!old || s.movement_date > old) {
            lastSales.set(s.item_id, s.movement_date);
          }
        });

        const today = new Date();
        today.setHours(0,0,0,0);
        const threshold = days;

        report = [...itemMap.values()].map(item => {
          const stock = stocks.get(item.id) || {quantity:0,value:0};
          const last = lastSales.get(item.id) || null;
          const averageCost = stock.quantity ?
            stock.value / stock.quantity : 0;

          let age = null;
          if (last) {
            const date = new Date(last + "T00:00:00");
            age = Math.max(0, Math.floor((today - date) / 86400000));
          }

          let status;
          if (stock.quantity <= 0) status = "zero";
          else if (!last) status = "never";
          else if (age >= threshold) status = "stale";
          else if (age >= Math.min(30, threshold)) status = "slow";
          else status = "active";

          return {
            item_id:item.id,
            code:item.code,
            name:item.name,
            quantity:stock.quantity,
            average_cost:averageCost,
            value:stock.value,
            last_sale:last,
            days_without_sale:age,
            status
          };
        });

        render();
      } catch (e) {
        console.error("Slow moving report:", e);
        $("smrRows").innerHTML =
          `<tr><td colspan="8">${esc(e.message || "تعذر تحميل التقرير")}</td></tr>`;
      } finally {
        $("smrLoad").disabled = false;
      }
    }

    function statusName(s) {
      return ({
        never:"لم يتم بيعه",
        stale:"راكد",
        slow:"بطيء الحركة",
        active:"نشط",
        zero:"رصيد صفر"
      })[s] || s;
    }

    function render() {
      const q = $("smrSearch").value.trim().toLowerCase();
      const status = $("smrStatus").value;

      const filtered = report.filter(r => {
        const matchesText = !q ||
          String(r.code || "").toLowerCase().includes(q) ||
          String(r.name || "").toLowerCase().includes(q);

        return matchesText && (status === "all" || r.status === status);
      });

      const stale = report.filter(r => r.status === "stale");
      const never = report.filter(r => r.status === "never");

      $("smrCount").textContent = report.length.toLocaleString("en-US");
      $("smrStale").textContent = stale.length.toLocaleString("en-US");
      $("smrNever").textContent = never.length.toLocaleString("en-US");
      $("smrValue").textContent = fmt(
        [...stale,...never].reduce((s,r) => s + r.value,0)
      );

      if (!filtered.length) {
        $("smrRows").innerHTML =
          '<tr><td colspan="8">لا توجد أصناف مطابقة.</td></tr>';
        return;
      }

      $("smrRows").innerHTML = filtered.map(r => `
        <tr>
          <td>${esc(r.code)}</td>
          <td>${esc(r.name)}</td>
          <td>${fmt(r.quantity)}</td>
          <td>${fmt(r.average_cost)}</td>
          <td>${fmt(r.value)}</td>
          <td>${esc(r.last_sale || "لا يوجد")}</td>
          <td>${r.days_without_sale === null ? "لم يسبق البيع" : r.days_without_sale}</td>
          <td><span class="smr-status">${statusName(r.status)}</span></td>
        </tr>
      `).join("");
    }

    function exportCsv() {
      const q = $("smrSearch").value.trim().toLowerCase();
      const status = $("smrStatus").value;

      const filtered = report.filter(r => {
        const matchesText = !q ||
          String(r.code || "").toLowerCase().includes(q) ||
          String(r.name || "").toLowerCase().includes(q);
        return matchesText && (status === "all" || r.status === status);
      });

      if (!filtered.length) {
        alert("لا توجد بيانات للتصدير.");
        return;
      }

      const headers = [
        "كود الصنف","اسم الصنف","الكمية الحالية",
        "متوسط التكلفة","قيمة المخزون","آخر بيع",
        "أيام دون بيع","الحالة"
      ];

      const fields = [
        "code","name","quantity","average_cost",
        "value","last_sale","days_without_sale","status"
      ];

      const cell = v => '"' + String(v ?? "").replace(/"/g,'""') + '"';

      const csv = "\uFEFF" + [
        headers.map(cell).join(","),
        ...filtered.map(r => fields.map(f => cell(
          f === "status" ? statusName(r[f]) : r[f]
        )).join(","))
      ].join("\r\n");

      const blob = new Blob([csv],{type:"text/csv;charset=utf-8;"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "الأصناف-الراكدة-وبطيئة-الحركة.csv";
      a.click();
      URL.revokeObjectURL(url);
    }

    $("smrLoad").onclick = loadReport;
    $("smrSearch").oninput = render;
    $("smrStatus").onchange = render;
    $("smrExport").onclick = exportCsv;

    await loadReport();
  };

  function addNavigation() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector('[data-smr-entry="1"]')) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.smrEntry = "1";
    button.textContent = "▤ الأصناف الراكدة وبطيئة الحركة";

    const anchor = nav.querySelector('[data-ipr-entry="1"]') ||
      nav.querySelector('[data-ivr-entry="1"]') ||
      nav.querySelector('[data-tab="stock_movements"]');

    if (anchor && anchor.parentElement !== nav) {
      anchor.parentElement.appendChild(button);
    } else {
      nav.appendChild(button);
    }

    button.addEventListener("click", function(e) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(b => b.classList.remove("active"));
      button.classList.add("active");
      window.opsSlowMovingReport();
    }, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }

  window.addEventListener("load", addNavigation);
})();