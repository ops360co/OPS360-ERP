(function () {
  if (window.OPSFixedAssetDisposalsLoaded) return;
  window.OPSFixedAssetDisposalsLoaded = true;

  const $ = id => document.getElementById(id);
  let assets = [];
  let accounts = [];
  let history = [];

  function company() {
    return typeof companyId !== "undefined" ? companyId : null;
  }

  function notify(message) {
    if (typeof toast === "function") toast(message);
    else alert(message);
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  function money(value) {
    return Number(value || 0).toLocaleString("ar-EG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function accountOptions(type, selected = "") {
    return accounts
      .filter(a => a.account_type === type)
      .map(a => `<option value="${a.id}" ${a.id === selected ? "selected" : ""}>
        ${esc(a.code)} - ${esc(a.name)}
      </option>`).join("");
  }

  async function loadData() {
    if (!company() || typeof db === "undefined") return;

    const [a, c, h] = await Promise.all([
      db.from("fixed_assets")
        .select("*")
        .eq("company_id", company())
        .in("status", ["active", "fully_depreciated"])
        .order("created_at", { ascending: false }),

      db.from("accounts")
        .select("id,code,name,account_type")
        .eq("company_id", company())
        .order("code"),

      db.from("fixed_asset_disposals")
        .select("*")
        .eq("company_id", company())
        .order("disposal_date", { ascending: false })
    ]);

    if (a.error) return notify(a.error.message);
    if (c.error) return notify(c.error.message);
    if (h.error) return notify(h.error.message);

    assets = a.data || [];
    accounts = c.data || [];
    history = h.data || [];
    render();
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-fixed-disposal-entry="1"]')) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.fixedDisposalEntry = "1";
    button.textContent = "⇥ بيع واستبعاد الأصول";
    nav.appendChild(button);

    button.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(b => b.classList.remove("active"));
      button.classList.add("active");

      const title = $("pageTitle");
      if (title) title.textContent = "بيع واستبعاد الأصول";

      loadData();
    }, true);
  }

  function render() {
    const content = $("content");
    if (!content) return;

    const totalCost = history.reduce((s, x) => s + Number(x.net_book_value || 0), 0);
    const totalGain = history.reduce((s, x) => s + Math.max(Number(x.gain_loss || 0), 0), 0);
    const totalLoss = history.reduce((s, x) => s + Math.abs(Math.min(Number(x.gain_loss || 0), 0)), 0);

    content.innerHTML = `
      <div class="ops-fa-disposal">
        <div class="ops-fa-cards">
          <div class="card"><small>أصول قابلة للاستبعاد</small><h2>${assets.length}</h2></div>
          <div class="card"><small>عمليات الاستبعاد السابقة</small><h2>${history.length}</h2></div>
          <div class="card"><small>إجمالي المكاسب</small><h2>${money(totalGain)}</h2></div>
          <div class="card"><small>إجمالي الخسائر</small><h2>${money(totalLoss)}</h2></div>
        </div>

        <div class="ops-fa-panel">
          <h3>الأصول المتاحة للبيع أو الاستبعاد</h3>
          <div class="ops-fa-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>كود الأصل</th>
                  <th>اسم الأصل</th>
                  <th>تاريخ الشراء</th>
                  <th>تكلفة الأصل</th>
                  <th>مجمع الإهلاك</th>
                  <th>صافي القيمة الدفترية</th>
                  <th>الإجراء</th>
                </tr>
              </thead>
              <tbody>
                ${assets.map(a => {
                  const cost = Number(a.purchase_cost || 0);
                  const dep = Number(a.accumulated_depreciation || 0);
                  return `<tr>
                    <td>${esc(a.asset_code)}</td>
                    <td>${esc(a.asset_name)}</td>
                    <td>${esc(a.purchase_date)}</td>
                    <td>${money(cost)}</td>
                    <td>${money(dep)}</td>
                    <td>${money(Math.max(cost - dep, 0))}</td>
                    <td><button class="ops-fa-action" data-dispose="${a.id}">بيع / استبعاد</button></td>
                  </tr>`;
                }).join("") || `<tr><td colspan="7">لا توجد أصول متاحة للاستبعاد</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>

        <div class="ops-fa-panel">
          <h3>سجل عمليات البيع والاستبعاد</h3>
          <div class="ops-fa-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الأصل</th>
                  <th>النوع</th>
                  <th>متحصلات البيع</th>
                  <th>القيمة الدفترية</th>
                  <th>المكسب / الخسارة</th>
                  <th>قيد اليومية</th>
                </tr>
              </thead>
              <tbody>
                ${history.map(h => {
                  const asset = h.asset_id;
                  const gain = Number(h.gain_loss || 0);
                  return `<tr>
                    <td>${esc(h.disposal_date)}</td>
                    <td>${esc(assetName(asset))}</td>
                    <td>${h.disposal_method === "sale" ? "بيع" : "تخريد"}</td>
                    <td>${money(h.proceeds)}</td>
                    <td>${money(h.net_book_value)}</td>
                    <td>${gain >= 0 ? "مكسب " : "خسارة "}${money(Math.abs(gain))}</td>
                    <td>${esc(h.journal_entry_id || "—")}</td>
                  </tr>`;
                }).join("") || `<tr><td colspan="7">لا توجد عمليات مسجلة</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    content.querySelectorAll("[data-dispose]").forEach(btn => {
      btn.addEventListener("click", () => openDisposal(btn.dataset.dispose));
    });
  }

  function assetName(id) {
    const a = assets.find(x => x.id === id);
    if (a) return a.asset_name;
    return history.find(x => x.asset_id === id)?.asset_id || "أصل مستبعد";
  }

  function openDisposal(id) {
    const asset = assets.find(a => a.id === id);
    if (!asset) return;

    const cost = Number(asset.purchase_cost || 0);
    const accumulated = Number(asset.accumulated_depreciation || 0);
    const bookValue = Math.max(cost - accumulated, 0);

    document.getElementById("opsFaDisposalModal")?.remove();

    const modal = document.createElement("div");
    modal.id = "opsFaDisposalModal";
    modal.className = "ops-fa-modal";
    modal.innerHTML = `
      <div class="ops-fa-dialog">
        <div class="ops-fa-modal-head">
          <h3>بيع أو استبعاد أصل ثابت</h3>
          <button type="button" id="opsFaClose">×</button>
        </div>

        <div class="ops-fa-summary">
          <div><small>الأصل</small><strong>${esc(asset.asset_name)}</strong></div>
          <div><small>تكلفة الأصل</small><strong>${money(cost)}</strong></div>
          <div><small>مجمع الإهلاك</small><strong>${money(accumulated)}</strong></div>
          <div><small>القيمة الدفترية</small><strong>${money(bookValue)}</strong></div>
        </div>

        <div class="ops-fa-form">
          <label>نوع العملية
            <select id="opsFaMethod">
              <option value="sale">بيع الأصل</option>
              <option value="scrap">تخريد / استبعاد بدون بيع</option>
            </select>
          </label>

          <label>تاريخ العملية
            <input id="opsFaDate" type="date" value="${new Date().toISOString().slice(0,10)}">
          </label>

          <label>قيمة البيع / المتحصلات
            <input id="opsFaProceeds" type="number" min="0" step="0.01" value="0">
          </label>

          <label>حساب التحصيل
            <select id="opsFaProceedsAccount">
              <option value="">اختر حساب التحصيل</option>
              ${accountOptions("asset")}
            </select>
          </label>

          <label>حساب مكاسب بيع الأصول
            <select id="opsFaGain">
              <option value="">اختر حساب المكاسب</option>
              ${accountOptions("revenue")}
            </select>
          </label>

          <label>حساب خسائر بيع الأصول
            <select id="opsFaLoss">
              <option value="">اختر حساب الخسائر</option>
              ${accountOptions("expense")}
            </select>
          </label>

          <label class="ops-fa-wide">ملاحظات
            <textarea id="opsFaNotes" rows="2"></textarea>
          </label>
        </div>

        <div class="ops-fa-result" id="opsFaResult">
          أدخل قيمة البيع لاحتساب المكسب أو الخسارة.
        </div>

        <div class="ops-fa-actions">
          <button type="button" id="opsFaCancel">إلغاء</button>
          <button type="button" id="opsFaSave">تأكيد العملية وترحيل القيد</button>
        </div>
      </div>`;

    document.body.appendChild(modal);

    const close = () => modal.remove();
    $("opsFaClose").onclick = close;
    $("opsFaCancel").onclick = close;

    const updateResult = () => {
      const proceeds = Math.max(Number($("opsFaProceeds").value || 0), 0);
      const difference = proceeds - bookValue;
      $("opsFaResult").textContent = difference > 0
        ? `مكسب بيع متوقع: ${money(difference)}`
        : difference < 0
          ? `خسارة بيع متوقعة: ${money(Math.abs(difference))}`
          : "لا يوجد مكسب أو خسارة.";
    };

    $("opsFaProceeds").addEventListener("input", updateResult);

    $("opsFaMethod").addEventListener("change", () => {
      if ($("opsFaMethod").value === "scrap") {
        $("opsFaProceeds").value = "0";
        $("opsFaProceeds").disabled = true;
        $("opsFaProceedsAccount").disabled = true;
      } else {
        $("opsFaProceeds").disabled = false;
        $("opsFaProceedsAccount").disabled = false;
      }
      updateResult();
    });

    $("opsFaSave").onclick = async () => {
      const method = $("opsFaMethod").value;
      const proceeds = Number($("opsFaProceeds").value || 0);
      const difference = proceeds - bookValue;

      if (proceeds > 0 && !$("opsFaProceedsAccount").value) {
        return notify("اختر حساب التحصيل أولاً");
      }
      if (difference > 0 && !$("opsFaGain").value) {
        return notify("اختر حساب مكاسب بيع الأصول");
      }
      if (difference < 0 && !$("opsFaLoss").value) {
        return notify("اختر حساب خسائر بيع الأصول");
      }

      const button = $("opsFaSave");
      button.disabled = true;
      button.textContent = "جارٍ الترحيل...";

      const { data, error } = await db.rpc("ops_dispose_fixed_asset", {
        p_company_id: company(),
        p_asset_id: asset.id,
        p_disposal_date: $("opsFaDate").value,
        p_proceeds: proceeds,
        p_proceeds_account_id: proceeds > 0 ? $("opsFaProceedsAccount").value : null,
        p_gain_account_id: difference > 0 ? $("opsFaGain").value : null,
        p_loss_account_id: difference < 0 ? $("opsFaLoss").value : null,
        p_disposal_method: method,
        p_notes: $("opsFaNotes").value || null
      });

      if (error) {
        button.disabled = false;
        button.textContent = "تأكيد العملية وترحيل القيد";
        return notify(error.message);
      }

      close();
      notify("تم تسجيل العملية وترحيل قيد اليومية بنجاح");
      await loadData();
    };
  }

  const style = document.createElement("style");
  style.textContent = `
    .ops-fa-disposal{display:flex;flex-direction:column;gap:14px}
    .ops-fa-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
    .ops-fa-cards .card,.ops-fa-panel{background:var(--card-bg,#fff);border:1px solid var(--border-color,#e5e7eb);border-radius:10px;padding:14px}
    .ops-fa-cards small,.ops-fa-summary small{display:block;color:#64748b;margin-bottom:6px}
    .ops-fa-cards h2{margin:0;font-size:22px}
    .ops-fa-panel h3{margin:0 0 12px;font-size:16px}
    .ops-fa-table-wrap{overflow:auto}
    .ops-fa-table-wrap table{width:100%;border-collapse:collapse;white-space:nowrap}
    .ops-fa-table-wrap th,.ops-fa-table-wrap td{padding:10px;border-bottom:1px solid #e5e7eb;text-align:right}
    .ops-fa-table-wrap th{background:#f8fafc}
    .ops-fa-action,.ops-fa-actions button{border:0;border-radius:7px;padding:8px 13px;cursor:pointer;background:#174a7e;color:white}
    .ops-fa-modal{position:fixed;inset:0;z-index:99999;background:#0008;display:flex;justify-content:center;align-items:flex-start;padding:7vh 16px 20px;overflow:auto}
    .ops-fa-dialog{width:min(720px,100%);background:white;color:#172033;border-radius:12px;padding:18px;box-shadow:0 15px 45px #0003}
    .ops-fa-modal-head,.ops-fa-actions{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .ops-fa-modal-head h3{margin:0 0 15px}
    .ops-fa-modal-head button{border:0;background:transparent;font-size:25px;cursor:pointer}
    .ops-fa-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;background:#f4f7fb;padding:12px;border-radius:8px;margin-bottom:14px}
    .ops-fa-summary strong{font-size:13px}
    .ops-fa-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
    .ops-fa-form label{display:flex;flex-direction:column;gap:6px;font-size:13px}
    .ops-fa-form input,.ops-fa-form select,.ops-fa-form textarea{width:100%;box-sizing:border-box;border:1px solid #d7dde5;border-radius:7px;padding:9px;background:white;color:#172033}
    .ops-fa-wide{grid-column:1/-1}
    .ops-fa-result{margin:14px 0;padding:11px;background:#eef5ff;border-radius:8px;font-weight:600}
    .ops-fa-actions{justify-content:flex-end}
    .ops-fa-actions button:first-child{background:#e8edf3;color:#172033}
    .ops-fa-actions button:disabled{opacity:.6;cursor:wait}
    @media(max-width:700px){.ops-fa-cards{grid-template-columns:repeat(2,1fr)}.ops-fa-summary{grid-template-columns:repeat(2,1fr)}.ops-fa-form{grid-template-columns:1fr}}
  `;
  document.head.appendChild(style);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }
})();
