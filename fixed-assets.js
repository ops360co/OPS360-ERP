(() => {
  if (window.OPSFixedAssetsLoaded) return;
  window.OPSFixedAssetsLoaded = true;

  let assets = [];
  let accounts = [];
  let editingId = null;
  let searchText = "";
  let currentPage = 1;
  const pageSize = 10;

  const $ = id => document.getElementById(id);

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;",
    '"':"&quot;", "'":"&#39;"
  })[c]);

  const money = value => Number(value || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const notify = message => {
    if (typeof toast === "function") toast(message);
    else alert(message);
  };

  function getCompany() {
    return typeof companyId !== "undefined" ? companyId : null;
  }

  function getDB() {
    return typeof db !== "undefined" ? db : null;
  }

  async function loadData() {
    const database = getDB();
    const company = getCompany();

    if (!database || !company) {
      notify("يجب اختيار الشركة أولاً");
      return;
    }

    const [assetResult, accountResult] = await Promise.all([
      database.from("fixed_assets")
        .select("*")
        .eq("company_id", company)
        .order("created_at", { ascending: false }),

      database.from("accounts")
        .select("id,code,name,account_type,nature,is_active")
        .eq("company_id", company)
        .eq("is_active", true)
        .order("code")
    ]);

    if (assetResult.error) {
      notify("تعذر تحميل الأصول: " + assetResult.error.message);
      return;
    }

    if (accountResult.error) {
      notify("تعذر تحميل الحسابات: " + accountResult.error.message);
      return;
    }

    assets = assetResult.data || [];
    accounts = accountResult.data || [];
    render();
  }

  function accountOptions(type, selected = "") {
    return accounts
      .filter(a => a.account_type === type)
      .map(a => `
        <option value="${esc(a.id)}" ${a.id === selected ? "selected" : ""}>
          ${esc(a.code)} - ${esc(a.name)}
        </option>
      `).join("");
  }

  function assetNet(asset) {
    return Math.max(
      0,
      Number(asset.purchase_cost || 0) -
      Number(asset.accumulated_depreciation || 0)
    );
  }

  function render() {
    const content = $("content");
    if (!content) return;

    const filtered = assets.filter(a => [
      a.asset_code,
      a.asset_name,
      a.category,
      a.status
    ].join(" ").toLowerCase().includes(searchText.toLowerCase()));

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    currentPage = Math.min(currentPage, totalPages);

    const visible = filtered.slice(
      (currentPage - 1) * pageSize,
      currentPage * pageSize
    );

    const totalCost = assets.reduce(
      (s, a) => s + Number(a.purchase_cost || 0), 0
    );

    const totalDepreciation = assets.reduce(
      (s, a) => s + Number(a.accumulated_depreciation || 0), 0
    );

    const totalNet = assets.reduce((s, a) => s + assetNet(a), 0);

    content.innerHTML = `
      <div class="fa-page">
        <div class="fa-header">
          <div>
            <h2>إدارة الأصول الثابتة</h2>
            <p>تسجيل الأصول ومتابعة تكلفتها والإهلاك والقيمة الدفترية</p>
          </div>
          <div class="fa-actions">
            <button id="faDepreciation">تشغيل الإهلاك الشهري</button>
            <button id="faAdd">إضافة أصل جديد</button>
          </div>
        </div>

        <div class="fa-stats">
          <div><small>عدد الأصول</small><strong>${assets.length}</strong></div>
          <div><small>إجمالي التكلفة</small><strong>${money(totalCost)}</strong></div>
          <div><small>مجمع الإهلاك</small><strong>${money(totalDepreciation)}</strong></div>
          <div><small>صافي القيمة الدفترية</small><strong>${money(totalNet)}</strong></div>
        </div>

        <input id="faSearch" class="fa-search"
          placeholder="ابحث بكود الأصل أو الاسم أو التصنيف..."
          value="${esc(searchText)}">

        <div class="fa-table-wrap">
          <table class="fa-table">
            <thead>
              <tr>
                <th>كود الأصل</th>
                <th>اسم الأصل</th>
                <th>التصنيف</th>
                <th>تاريخ الشراء</th>
                <th>التكلفة</th>
                <th>مجمع الإهلاك</th>
                <th>صافي القيمة</th>
                <th>الحالة</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              ${visible.map(a => `
                <tr>
                  <td>${esc(a.asset_code)}</td>
                  <td>${esc(a.asset_name)}</td>
                  <td>${esc(a.category || "—")}</td>
                  <td>${esc(a.purchase_date)}</td>
                  <td>${money(a.purchase_cost)}</td>
                  <td>${money(a.accumulated_depreciation)}</td>
                  <td>${money(assetNet(a))}</td>
                  <td>${a.status === "active" ? "نشط" :
                    a.status === "fully_depreciated" ? "مستهلك بالكامل" :
                    "مستبعد"}</td>
                  <td>
                    <button class="fa-edit" data-edit="${esc(a.id)}">تعديل</button>
                    <button class="fa-history" data-history="${esc(a.id)}">الإهلاك</button>
                  </td>
                </tr>
              `).join("") || `
                <tr><td colspan="9">لا توجد أصول مسجلة</td></tr>
              `}
            </tbody>
          </table>
        </div>

        <div class="fa-pagination">
          <button id="faPrev" ${currentPage <= 1 ? "disabled" : ""}>السابق</button>
          <span>صفحة ${currentPage} من ${totalPages}</span>
          <button id="faNext" ${currentPage >= totalPages ? "disabled" : ""}>التالي</button>
        </div>

        <div id="faModal" class="fa-modal hidden"></div>
        <div id="faHistoryModal" class="fa-modal hidden"></div>
      </div>
    `;

    $("faAdd").onclick = () => openForm();
    $("faDepreciation").onclick = openDepreciation;
    $("faPrev").onclick = () => { currentPage--; render(); };
    $("faNext").onclick = () => { currentPage++; render(); };

    $("faSearch").oninput = e => {
      searchText = e.target.value;
      currentPage = 1;
      render();
      $("faSearch").focus();
      $("faSearch").setSelectionRange(searchText.length, searchText.length);
    };

    document.querySelectorAll("[data-edit]").forEach(btn => {
      btn.onclick = () => openForm(
        assets.find(a => a.id === btn.dataset.edit)
      );
    });

    document.querySelectorAll("[data-history]").forEach(btn => {
      btn.onclick = () => showHistory(btn.dataset.history);
    });
  }

  function openForm(asset = null) {
    editingId = asset?.id || null;

    const modal = $("faModal");
    modal.classList.remove("hidden");

    modal.innerHTML = `
      <div class="fa-dialog">
        <div class="fa-dialog-head">
          <h3>${asset ? "تعديل أصل ثابت" : "إضافة أصل ثابت"}</h3>
          <button id="faClose">إغلاق</button>
        </div>

        <form id="faForm">
          <div class="fa-form-grid">
            <label>كود الأصل
              <input value="${esc(asset?.asset_code || "يولد تلقائيًا")}" disabled>
            </label>

            <label>اسم الأصل
              <input name="asset_name" required maxlength="200"
                value="${esc(asset?.asset_name || "")}">
            </label>

            <label>التصنيف
              <input name="category"
                value="${esc(asset?.category || "")}"
                placeholder="أثاث، أجهزة، سيارات...">
            </label>

            <label>تاريخ الشراء
              <input name="purchase_date" type="date" required
                value="${esc(asset?.purchase_date || new Date().toISOString().slice(0,10))}">
            </label>

            <label>تكلفة الشراء
              <input name="purchase_cost" type="number" min="0.01"
                step="0.01" required
                value="${esc(asset?.purchase_cost ?? "")}">
            </label>

            <label>القيمة التخريدية
              <input name="salvage_value" type="number" min="0"
                step="0.01" required
                value="${esc(asset?.salvage_value ?? 0)}">
            </label>

            <label>العمر الإنتاجي بالشهور
              <input name="useful_life_months" type="number" min="1"
                step="1" required
                value="${esc(asset?.useful_life_months ?? 60)}">
            </label>

            <label>حساب الأصل
              <select name="asset_account_id" required>
                <option value="">اختر الحساب</option>
                ${accountOptions("asset", asset?.asset_account_id)}
              </select>
            </label>

            <label>حساب مصروف الإهلاك
              <select name="depreciation_expense_account_id" required>
                <option value="">اختر الحساب</option>
                ${accountOptions("expense", asset?.depreciation_expense_account_id)}
              </select>
            </label>

            <label>حساب مجمع الإهلاك
              <select name="accumulated_depreciation_account_id" required>
                <option value="">اختر الحساب</option>
                ${accountOptions("asset", asset?.accumulated_depreciation_account_id)}
              </select>
            </label>

            <label class="fa-wide">ملاحظات
              <textarea name="notes">${esc(asset?.notes || "")}</textarea>
            </label>
          </div>

          ${asset ? `
            <p class="fa-warning">
              تعديل بيانات الأصل لا يغيّر قيود الإهلاك السابقة.
            </p>
          ` : ""}

          <div class="fa-dialog-actions">
            <button type="submit">حفظ الأصل</button>
            <button type="button" id="faCancel">إلغاء</button>
          </div>
        </form>
      </div>
    `;

    $("faClose").onclick = closeForm;
    $("faCancel").onclick = closeForm;

    $("faForm").onsubmit = saveAsset;
  }

  function closeForm() {
    $("faModal")?.classList.add("hidden");
  }

  async function saveAsset(event) {
    event.preventDefault();

    const form = $("faForm");
    const data = Object.fromEntries(new FormData(form).entries());

    const cost = Number(data.purchase_cost);
    const salvage = Number(data.salvage_value);
    const life = Number(data.useful_life_months);

    if (!data.asset_name.trim()) {
      notify("اكتب اسم الأصل");
      return;
    }

    if (cost <= 0 || salvage < 0 || salvage > cost || life <= 0) {
      notify("راجع تكلفة الأصل والقيمة التخريدية والعمر الإنتاجي");
      return;
    }

    const company = getCompany();
    const database = getDB();

    const record = {
      company_id: company,
      asset_name: data.asset_name.trim(),
      category: data.category || null,
      purchase_date: data.purchase_date,
      purchase_cost: cost,
      salvage_value: salvage,
      useful_life_months: life,
      asset_account_id: data.asset_account_id,
      depreciation_expense_account_id: data.depreciation_expense_account_id,
      accumulated_depreciation_account_id: data.accumulated_depreciation_account_id,
      notes: data.notes || null
    };

    let query;

    if (editingId) {
      const original = assets.find(a => a.id === editingId);

      if (original && original.accumulated_depreciation > 0) {
        if (
          cost - salvage < Number(original.accumulated_depreciation)
        ) {
          notify("القيمة القابلة للإهلاك لا يمكن أن تقل عن مجمع الإهلاك السابق");
          return;
        }
      }

      query = database.from("fixed_assets")
        .update(record)
        .eq("id", editingId)
        .eq("company_id", company);
    } else {
      record.asset_code = "";
      query = database.from("fixed_assets").insert(record);
    }

    const { error } = await query;

    if (error) {
      notify("تعذر حفظ الأصل: " + error.message);
      return;
    }

    closeForm();
    notify("تم حفظ الأصل بنجاح");
    await loadData();
  }

  async function openDepreciation() {
    const modal = $("faModal");
    modal.classList.remove("hidden");

    modal.innerHTML = `
      <div class="fa-dialog fa-small-dialog">
        <div class="fa-dialog-head">
          <h3>تشغيل الإهلاك الشهري</h3>
          <button id="faClose">إغلاق</button>
        </div>

        <label>فترة الإهلاك
          <input id="faPeriod" type="month"
            value="${new Date().toISOString().slice(0,7)}" required>
        </label>

        <p class="fa-warning">
          سيتم إنشاء قيود الإهلاك للأصول النشطة التي لم يسجل لها إهلاك عن الشهر المختار.
          لا يمكن التراجع عن القيود المرحلة من هذه الشاشة.
        </p>

        <div class="fa-dialog-actions">
          <button id="faRunDepreciation">ترحيل الإهلاك</button>
          <button id="faCancel">إلغاء</button>
        </div>
      </div>
    `;

    $("faClose").onclick = closeForm;
    $("faCancel").onclick = closeForm;

    $("faRunDepreciation").onclick = async () => {
      const period = $("faPeriod").value;

      if (!period) {
        notify("اختر شهر الإهلاك");
        return;
      }

      const button = $("faRunDepreciation");
      button.disabled = true;
      button.textContent = "جارٍ الترحيل...";

      const { data, error } = await getDB().rpc(
        "ops_post_fixed_asset_depreciation",
        {
          p_company_id: getCompany(),
          p_period_date: period + "-01"
        }
      );

      if (error) {
        button.disabled = false;
        button.textContent = "ترحيل الإهلاك";
        notify("تعذر ترحيل الإهلاك: " + error.message);
        return;
      }

      closeForm();
      notify("تم إنشاء قيود إهلاك عدد " + Number(data || 0) + " أصل");
      await loadData();
    };
  }

  async function showHistory(assetId) {
    const asset = assets.find(a => a.id === assetId);
    if (!asset) return;

    const { data, error } = await getDB()
      .from("fixed_asset_depreciations")
      .select("*")
      .eq("company_id", getCompany())
      .eq("asset_id", assetId)
      .order("period_date", { ascending: false });

    if (error) {
      notify("تعذر تحميل سجل الإهلاك: " + error.message);
      return;
    }

    const modal = $("faHistoryModal");
    modal.classList.remove("hidden");

    modal.innerHTML = `
      <div class="fa-dialog">
        <div class="fa-dialog-head">
          <div>
            <h3>سجل إهلاك الأصل</h3>
            <small>${esc(asset.asset_code)} - ${esc(asset.asset_name)}</small>
          </div>
          <button id="faHistoryClose">إغلاق</button>
        </div>

        <div class="fa-table-wrap">
          <table class="fa-table">
            <thead>
              <tr>
                <th>الفترة</th>
                <th>الإهلاك</th>
                <th>قبل الإهلاك</th>
                <th>بعد الإهلاك</th>
                <th>القيد</th>
              </tr>
            </thead>
            <tbody>
              ${(data || []).map(d => `
                <tr>
                  <td>${esc(d.period_date)}</td>
                  <td>${money(d.depreciation_amount)}</td>
                  <td>${money(d.accumulated_before)}</td>
                  <td>${money(d.accumulated_after)}</td>
                  <td>${esc(d.journal_entry_id || "—")}</td>
                </tr>
              `).join("") || `
                <tr><td colspan="5">لا توجد سجلات إهلاك لهذا الأصل</td></tr>
              `}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $("faHistoryClose").onclick = () =>
      modal.classList.add("hidden");
  }

  function addStyles() {
    if ($("faStyles")) return;

    const style = document.createElement("style");
    style.id = "faStyles";
    style.textContent = `
      .fa-page{direction:rtl;color:var(--text,#263449)}
      .fa-header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}
      .fa-header h2{margin:0 0 6px}
      .fa-header p{margin:0;color:#718096}
      .fa-actions{display:flex;gap:8px;flex-wrap:wrap}
      .fa-page button{border:0;border-radius:8px;padding:9px 14px;background:#173b67;color:#fff;cursor:pointer}
      .fa-page button:disabled{opacity:.4;cursor:not-allowed}
      .fa-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:16px 0}
      .fa-stats div{background:var(--card,#fff);border:1px solid #e5eaf0;border-radius:10px;padding:14px}
      .fa-stats small{display:block;color:#718096;margin-bottom:8px}
      .fa-stats strong{font-size:19px}
      .fa-search{width:100%;box-sizing:border-box;padding:11px;border:1px solid #dce3ec;border-radius:8px;margin-bottom:12px}
      .fa-table-wrap{overflow:auto;background:var(--card,#fff);border-radius:10px}
      .fa-table{width:100%;border-collapse:collapse;white-space:nowrap}
      .fa-table th,.fa-table td{padding:10px;border-bottom:1px solid #e8edf2;text-align:right;font-size:13px}
      .fa-table th{background:#f2f5f9}
      .fa-table td button{padding:6px 10px;margin:2px;font-size:12px}
      .fa-pagination{display:flex;justify-content:center;align-items:center;gap:18px;padding:16px}
      .fa-modal{position:fixed;inset:0;background:#0008;z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:6vh 12px 20px;overflow:auto}
      .fa-modal.hidden{display:none}
      .fa-dialog{width:min(850px,100%);background:var(--card,#fff);color:var(--text,#263449);border-radius:12px;padding:20px;box-shadow:0 12px 40px #0003}
      .fa-small-dialog{width:min(460px,100%)}
      .fa-dialog-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;gap:12px}
      .fa-dialog-head h3{margin:0}
      .fa-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .fa-dialog label{display:flex;flex-direction:column;gap:6px;font-size:13px}
      .fa-dialog input,.fa-dialog select,.fa-dialog textarea{width:100%;box-sizing:border-box;padding:10px;border:1px solid #dce3ec;border-radius:7px;background:var(--input,#fff);color:inherit}
      .fa-dialog textarea{min-height:75px}
      .fa-wide{grid-column:1/-1}
      .fa-dialog-actions{display:flex;gap:8px;margin-top:18px}
      .fa-dialog-actions button:last-child{background:#64748b}
      .fa-warning{padding:10px;background:#fff7e6;border-radius:8px;color:#805b16;font-size:13px;line-height:1.7}
      @media(max-width:700px){.fa-header{align-items:flex-start;flex-direction:column}.fa-form-grid{grid-template-columns:1fr}.fa-wide{grid-column:auto}}
    `;
    document.head.appendChild(style);
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector("[data-fixed-assets-entry]")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.fixedAssetsEntry = "1";
    btn.textContent = "▣ الأصول الثابتة";
    nav.appendChild(btn);

    nav.addEventListener("click", event => {
      const target = event.target.closest("[data-fixed-assets-entry]");
      if (!target) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      document.querySelectorAll("#nav button").forEach(b =>
        b.classList.remove("active")
      );
      target.classList.add("active");

      if (typeof activeTab !== "undefined") {
        activeTab = "fixed_assets";
      }

      if ($("pageTitle")) {
        $("pageTitle").textContent = "إدارة الأصول الثابتة";
      }

      loadData();
    }, true);
  }

  function init() {
    addStyles();
    addNavigation();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
