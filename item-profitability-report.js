(function () {
  if (window.__OPS_ITEM_PROFITABILITY_REPORT__) return;
  window.__OPS_ITEM_PROFITABILITY_REPORT__ = true;

  const $ = id => document.getElementById(id);
  const client = () => window.db || window.supabaseClient || window.supabase;
  const company = () => window.companyId || window.currentCompanyId ||
    (typeof companyId !== "undefined" ? companyId : null);

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));

  const fmt = v => Number(v || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  let report = [];

  window.opsItemProfitabilityReport = async function () {
    const db = client();
    const cid = company();

    if (!db || !cid) {
      alert("تعذر تحديد الشركة أو الاتصال بقاعدة البيانات.");
      return;
    }

    $("pageTitle").textContent = "تحليل ربحية الأصناف";

    $("content").innerHTML = `
      <div class="ipr-page" dir="rtl">
        <div class="ipr-filters">
          <div>
            <label>من تاريخ</label>
            <input type="date" id="iprFrom">
          </div>
          <div>
            <label>إلى تاريخ</label>
            <input type="date" id="iprTo">
          </div>
          <div>
            <label>بحث باسم أو كود الصنف</label>
            <input id="iprSearch" placeholder="اكتب اسم الصنف أو الكود">
          </div>
          <div class="ipr-actions">
            <button id="iprLoad" class="ipr-primary">عرض التقرير</button>
            <button id="iprExport">تصدير CSV</button>
          </div>
        </div>

        <div class="ipr-summary">
          <div class="ipr-card">
            <span>عدد الأصناف المباعة</span>
            <strong id="iprCount">0</strong>
          </div>
          <div class="ipr-card">
            <span>إجمالي المبيعات</span>
            <strong id="iprSales">0.00</strong>
          </div>
          <div class="ipr-card">
            <span>تكلفة البضاعة المباعة</span>
            <strong id="iprCost">0.00</strong>
          </div>
          <div class="ipr-card">
            <span>مجمل الربح</span>
            <strong id="iprProfit">0.00</strong>
          </div>
          <div class="ipr-card">
            <span>هامش الربح الإجمالي</span>
            <strong id="iprMargin">0.00%</strong>
          </div>
        </div>

        <div class="ipr-table-wrap">
          <table class="ipr-table">
            <thead>
              <tr>
                <th>كود الصنف</th>
                <th>اسم الصنف</th>
                <th>كمية المبيعات</th>
                <th>قيمة المبيعات</th>
                <th>تكلفة المبيعات</th>
                <th>مجمل الربح</th>
                <th>هامش الربح</th>
                <th>نسبة المساهمة</th>
              </tr>
            </thead>
            <tbody id="iprRows">
              <tr><td colspan="8">حدد الفترة واضغط عرض التقرير.</td></tr>
            </tbody>
          </table>
        </div>
        <div id="iprMessage" class="ipr-message"></div>
      </div>
    `;

    if (!$("iprStyle")) {
      const style = document.createElement("style");
      style.id = "iprStyle";
      style.textContent = `
        .ipr-page{padding:14px}
        .ipr-filters{display:flex;flex-wrap:wrap;align-items:end;gap:12px;background:var(--card,#fff);padding:14px;border:1px solid var(--border,#e5e9f0);border-radius:10px;margin-bottom:14px}
        .ipr-filters>div:not(.ipr-actions){display:flex;flex-direction:column;gap:6px;min-width:160px}
        .ipr-filters label{font-size:12px;color:var(--muted,#667085)}
        .ipr-filters input{height:38px;padding:5px 9px;border:1px solid var(--border,#d8dee9);border-radius:7px;background:var(--card,#fff);color:inherit}
        .ipr-actions{display:flex;gap:8px}
        .ipr-actions button{height:38px;padding:0 14px;border:1px solid var(--border,#d8dee9);border-radius:7px;cursor:pointer;background:var(--card,#fff);color:inherit}
        .ipr-actions .ipr-primary{background:#1769aa;color:white;border-color:#1769aa}
        .ipr-summary{display:grid;grid-template-columns:repeat(5,minmax(130px,1fr));gap:10px;margin-bottom:14px}
        .ipr-card{padding:14px;background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px;display:flex;flex-direction:column;gap:9px;min-width:0}
        .ipr-card span{font-size:12px;color:var(--muted,#667085)}
        .ipr-card strong{font-size:19px;overflow-wrap:anywhere}
        .ipr-table-wrap{overflow:auto;max-height:calc(100vh - 340px);background:var(--card,#fff);border:1px solid var(--border,#e5e9f0);border-radius:10px}
        .ipr-table{width:100%;border-collapse:collapse;white-space:nowrap;font-size:12px}
        .ipr-table th,.ipr-table td{padding:11px 9px;text-align:right;border-bottom:1px solid var(--border,#edf0f4)}
        .ipr-table th{position:sticky;top:0;background:var(--card,#f7f9fc);z-index:1}
        .ipr-table tbody tr:hover{background:rgba(23,105,170,.05)}
        .ipr-message{margin-top:10px;font-size:12px;color:var(--muted,#667085)}
        @media(max-width:1000px){.ipr-summary{grid-template-columns:repeat(2,minmax(130px,1fr))}}
      `;
      document.head.appendChild(style);
    }

    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    $("iprFrom").value = first.toISOString().slice(0,10);
    $("iprTo").value = now.toISOString().slice(0,10);

    async function loadReport() {
      const from = $("iprFrom").value;
      const to = $("iprTo").value;

      if (!from || !to || from > to) {
        alert("حدد فترة زمنية صحيحة.");
        return;
      }

      $("iprLoad").disabled = true;
      $("iprRows").innerHTML = '<tr><td colspan="8">جاري تحميل التقرير...</td></tr>';

      try {
        const { data: docs, error: docsError } = await db
          .from("documents")
          .select("id,document_date,document_type,status")
          .eq("company_id", cid)
          .eq("document_type", "sale")
          .eq("status", "posted")
          .gte("document_date", from)
          .lte("document_date", to);

        if (docsError) throw docsError;

        const docIds = (docs || []).map(d => d.id);

        if (!docIds.length) {
          report = [];
          render();
          $("iprMessage").textContent = "لا توجد فواتير مبيعات مرحلة خلال الفترة.";
          return;
        }

        const { data: lines, error: linesError } = await db
          .from("document_lines")
          .select("*")
          .eq("company_id", cid)
          .in("document_id", docIds);

        if (linesError) throw linesError;

        const itemIds = [...new Set((lines || []).map(x => x.item_id).filter(Boolean))];

        if (!itemIds.length) {
          report = [];
          render();
          $("iprMessage").textContent = "لا توجد أصناف مرتبطة بفواتير المبيعات.";
          return;
        }

        const { data: items, error: itemsError } = await db
          .from("items")
          .select("id,code,name")
          .eq("company_id", cid)
          .in("id", itemIds);

        if (itemsError) throw itemsError;

        const { data: movements, error: movementsError } = await db
          .from("stock_movements")
          .select("item_id,quantity_out,unit_cost,document_id,movement_date")
          .eq("company_id", cid)
          .eq("movement_type", "sale")
          .in("document_id", docIds);

        if (movementsError) throw movementsError;

        const itemMap = new Map((items || []).map(x => [x.id, x]));
        const costMap = new Map();

        (movements || []).forEach(m => {
          const key = `${m.document_id}:${m.item_id}`;
          const old = costMap.get(key) || { qty: 0, cost: 0 };
          const qty = Number(m.quantity_out || 0);
          old.qty += qty;
          old.cost += qty * Number(m.unit_cost || 0);
          costMap.set(key, old);
        });

        const totals = new Map();

        (lines || []).forEach(line => {
          const item = itemMap.get(line.item_id);
          if (!item) return;

          const qty = Number(line.quantity ?? line.qty ?? 0);
          const lineTotal = Number(
            line.total ?? line.net_total ?? line.line_total ??
            line.subtotal ?? (qty * Number(line.unit_price ?? line.sale_price ?? line.price ?? 0))
          );

          const key = `${line.document_id}:${line.item_id}`;
          const cost = costMap.get(key);
          const itemCost = cost ? cost.cost : null;

          const current = totals.get(line.item_id) || {
            item_id: line.item_id,
            item_code: item.code,
            item_name: item.name,
            quantity: 0,
            sales: 0,
            cost: 0,
            costMissing: false
          };

          current.quantity += qty;
          current.sales += lineTotal;

          if (itemCost === null || (cost && cost.qty < qty)) {
            current.costMissing = true;
          } else {
            current.cost += itemCost;
          }

          totals.set(line.item_id, current);
        });

        report = [...totals.values()].map(r => {
          const profit = r.costMissing ? null : r.sales - r.cost;
          return {
            ...r,
            cost: r.costMissing ? null : r.cost,
            profit,
            margin: profit === null || !r.sales ? null : profit / r.sales * 100
          };
        }).sort((a,b) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity));

        render();
        $("iprMessage").textContent =
          "ملاحظة: الأصناف التي لم تتوفر لها تكلفة مرتبطة بحركات الصرف تظهر تكلفتها وربحها غير محددين، لتجنب عرض أرباح غير دقيقة.";

      } catch (e) {
        console.error("Item profitability report:", e);
        report = [];
        render();
        $("iprMessage").textContent = "خطأ: " + (e.message || "تعذر تحميل التقرير");
      } finally {
        $("iprLoad").disabled = false;
      }
    }

    function render() {
      const filtered = report.filter(r => {
        const q = $("iprSearch").value.trim().toLowerCase();
        return !q || String(r.item_code || "").toLowerCase().includes(q) ||
          String(r.item_name || "").toLowerCase().includes(q);
      });

      const sales = filtered.reduce((s,r) => s + r.sales, 0);
      const cost = filtered.reduce((s,r) => s + (r.cost ?? 0), 0);
      const profit = filtered.reduce((s,r) => s + (r.profit ?? 0), 0);
      const missing = filtered.some(r => r.costMissing);

      $("iprCount").textContent = filtered.length.toLocaleString("en-US");
      $("iprSales").textContent = fmt(sales);
      $("iprCost").textContent = missing ? "غير مكتملة" : fmt(cost);
      $("iprProfit").textContent = missing ? "غير مكتمل" : fmt(profit);
      $("iprMargin").textContent = missing || !sales ? "غير مكتمل" :
        (profit / sales * 100).toFixed(2) + "%";

      if (!filtered.length) {
        $("iprRows").innerHTML = '<tr><td colspan="8">لا توجد بيانات.</td></tr>';
        return;
      }

      $("iprRows").innerHTML = filtered.map(r => {
        const share = profit && r.profit !== null ? r.profit / profit * 100 : null;
        return `
          <tr>
            <td>${esc(r.item_code)}</td>
            <td>${esc(r.item_name)}</td>
            <td>${fmt(r.quantity)}</td>
            <td>${fmt(r.sales)}</td>
            <td>${r.cost === null ? "غير متاح" : fmt(r.cost)}</td>
            <td>${r.profit === null ? "غير متاح" : fmt(r.profit)}</td>
            <td>${r.margin === null ? "غير متاح" : r.margin.toFixed(2) + "%"}</td>
            <td>${share === null ? "-" : share.toFixed(2) + "%"}</td>
          </tr>`;
      }).join("");
    }

    function exportCsv() {
      if (!report.length) {
        alert("لا توجد بيانات للتصدير.");
        return;
      }

      const headers = [
        "كود الصنف","اسم الصنف","كمية المبيعات","قيمة المبيعات",
        "تكلفة المبيعات","مجمل الربح","هامش الربح"
      ];

      const fields = [
        "item_code","item_name","quantity","sales","cost","profit","margin"
      ];

      const cell = v => '"' + String(v ?? "غير متاح").replace(/"/g,'""') + '"';

      const csv = "\uFEFF" + [
        headers.map(cell).join(","),
        ...report.map(r => fields.map(f => cell(
          f === "margin" && r[f] !== null ? r[f].toFixed(2) + "%" : r[f]
        )).join(","))
      ].join("\r\n");

      const blob = new Blob([csv], {type:"text/csv;charset=utf-8;"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ارباح-الأصناف-${$("iprFrom").value}-${$("iprTo").value}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }

    $("iprLoad").onclick = loadReport;
    $("iprSearch").oninput = render;
    $("iprExport").onclick = exportCsv;

    await loadReport();
  };

  function addNavigation() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector('[data-ipr-entry="1"]')) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.iprEntry = "1";
    button.textContent = "▤ تحليل ربحية الأصناف";

    const anchor = nav.querySelector('[data-ivr-entry="1"]') ||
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
      window.opsItemProfitabilityReport();
    }, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }

  window.addEventListener("load", addNavigation);
})();