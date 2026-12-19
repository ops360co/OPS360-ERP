(function () {
  if (window.OPSCostCentersLoaded) return;
  window.OPSCostCentersLoaded = true;

  const $ = id => document.getElementById(id);
  let centers = [];
  let editingId = null;

  function getCompany() {
    return typeof companyId !== "undefined" ? companyId : null;
  }

  function msg(t) {
    if (typeof toast === "function") toast(t);
    else alert(t);
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  async function load() {
    if (!getCompany() || typeof db === "undefined") return;

    const { data, error } = await db
      .from("cost_centers")
      .select("*")
      .eq("company_id", getCompany())
      .order("code");

    if (error) return msg(error.message);

    centers = data || [];
    render();
  }

  function parentOptions(currentId, selectedId) {
    return centers
      .filter(c => c.id !== currentId && c.is_active)
      .map(c => `
        <option value="${c.id}" ${c.id === selectedId ? "selected" : ""}>
          ${esc(c.code)} - ${esc(c.name)}
        </option>
      `).join("");
  }

  function render() {
    const content = $("content");
    if (!content) return;

    const active = centers.filter(c => c.is_active).length;
    const inactive = centers.length - active;

    content.innerHTML = `
      <div class="ops-cc">
        <div class="ops-cc-cards">
          <div class="ops-cc-card">
            <small>إجمالي مراكز التكلفة</small>
            <strong>${centers.length}</strong>
          </div>
          <div class="ops-cc-card">
            <small>مراكز نشطة</small>
            <strong>${active}</strong>
          </div>
          <div class="ops-cc-card">
            <small>مراكز غير نشطة</small>
            <strong>${inactive}</strong>
          </div>
        </div>

        <div class="ops-cc-panel">
          <div class="ops-cc-toolbar">
            <div>
              <h3>دليل مراكز التكلفة</h3>
              <p>إدارة الفروع والأنشطة والمشروعات ومراكز تحميل المصروفات.</p>
            </div>
            <button id="opsCcAdd">إضافة مركز تكلفة</button>
          </div>

          <div class="ops-cc-search">
            <input id="opsCcSearch" placeholder="ابحث بالكود أو الاسم...">
          </div>

          <div class="ops-cc-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>الكود</th>
                  <th>اسم مركز التكلفة</th>
                  <th>المركز الرئيسي</th>
                  <th>الوصف</th>
                  <th>الحالة</th>
                  <th>الإجراءات</th>
                </tr>
              </thead>
              <tbody id="opsCcRows"></tbody>
            </table>
          </div>
        </div>
      </div>`;

    $("opsCcAdd").onclick = () => openForm();

    $("opsCcSearch").oninput = () => drawRows($("opsCcSearch").value);

    drawRows("");
  }

  function drawRows(search) {
    const q = String(search || "").trim().toLowerCase();

    const filtered = centers.filter(c =>
      String(c.code || "").toLowerCase().includes(q) ||
      String(c.name || "").toLowerCase().includes(q) ||
      String(c.description || "").toLowerCase().includes(q)
    );

    $("opsCcRows").innerHTML = filtered.map(c => {
      const parent = centers.find(x => x.id === c.parent_id);

      return `
        <tr>
          <td>${esc(c.code)}</td>
          <td>${esc(c.name)}</td>
          <td>${parent ? esc(parent.name) : "—"}</td>
          <td>${esc(c.description || "—")}</td>
          <td>
            <span class="${c.is_active ? "ops-cc-active" : "ops-cc-inactive"}">
              ${c.is_active ? "نشط" : "غير نشط"}
            </span>
          </td>
          <td>
            <button class="ops-cc-edit" data-edit="${c.id}">تعديل</button>
            <button class="ops-cc-toggle" data-toggle="${c.id}">
              ${c.is_active ? "إيقاف" : "تفعيل"}
            </button>
          </td>
        </tr>`;
    }).join("") || `<tr><td colspan="6">لا توجد مراكز تكلفة</td></tr>`;

    $("opsCcRows").querySelectorAll("[data-edit]").forEach(b => {
      b.onclick = () => openForm(b.dataset.edit);
    });

    $("opsCcRows").querySelectorAll("[data-toggle]").forEach(b => {
      b.onclick = () => toggleCenter(b.dataset.toggle);
    });
  }

  function openForm(id = null) {
    editingId = id;
    const row = centers.find(c => c.id === id);

    document.getElementById("opsCcModal")?.remove();

    const modal = document.createElement("div");
    modal.id = "opsCcModal";
    modal.className = "ops-cc-modal";

    modal.innerHTML = `
      <div class="ops-cc-dialog">
        <div class="ops-cc-head">
          <h3>${row ? "تعديل مركز تكلفة" : "إضافة مركز تكلفة جديد"}</h3>
          <button id="opsCcClose">×</button>
        </div>

        <div class="ops-cc-form">
          <label>
            كود المركز
            <input value="${esc(row?.code || "يُنشأ تلقائياً")}" disabled>
          </label>

          <label>
            اسم مركز التكلفة
            <input id="opsCcName" value="${esc(row?.name || "")}" required>
          </label>

          <label>
            المركز الرئيسي
            <select id="opsCcParent">
              <option value="">بدون مركز رئيسي</option>
              ${parentOptions(id, row?.parent_id)}
            </select>
          </label>

          <label>
            الحالة
            <select id="opsCcStatus">
              <option value="true" ${row?.is_active !== false ? "selected" : ""}>نشط</option>
              <option value="false" ${row?.is_active === false ? "selected" : ""}>غير نشط</option>
            </select>
          </label>

          <label class="ops-cc-wide">
            الوصف
            <textarea id="opsCcDescription" rows="3">${esc(row?.description || "")}</textarea>
          </label>
        </div>

        <div class="ops-cc-actions">
          <button id="opsCcCancel" class="secondary">إلغاء</button>
          <button id="opsCcSave">حفظ</button>
        </div>
      </div>`;

    document.body.appendChild(modal);

    const close = () => modal.remove();

    $("opsCcClose").onclick = close;
    $("opsCcCancel").onclick = close;

    $("opsCcSave").onclick = async () => {
      const name = $("opsCcName").value.trim();
      const parentId = $("opsCcParent").value || null;

      if (!name) return msg("اكتب اسم مركز التكلفة");

      if (parentId && parentId === id) {
        return msg("لا يمكن اختيار المركز نفسه كمركز رئيسي");
      }

      if (parentId && isDescendant(parentId, id)) {
        return msg("لا يمكن إنشاء علاقة دائرية بين مراكز التكلفة");
      }

      const record = {
        company_id: getCompany(),
        name,
        parent_id: parentId,
        description: $("opsCcDescription").value.trim() || null,
        is_active: $("opsCcStatus").value === "true"
      };

      const button = $("opsCcSave");
      button.disabled = true;
      button.textContent = "جارٍ الحفظ...";

      let result;

      if (id) {
        result = await db.from("cost_centers")
          .update(record)
          .eq("id", id)
          .eq("company_id", getCompany());
      } else {
        record.code = "";
        result = await db.from("cost_centers").insert(record);
      }

      if (result.error) {
        button.disabled = false;
        button.textContent = "حفظ";
        return msg(result.error.message);
      }

      close();
      msg("تم حفظ مركز التكلفة بنجاح");
      await load();
    };
  }

  function isDescendant(candidateId, parentId) {
    if (!parentId) return false;

    let current = centers.find(c => c.id === candidateId);
    const visited = new Set();

    while (current && current.parent_id) {
      if (current.parent_id === parentId) return true;
      if (visited.has(current.id)) break;
      visited.add(current.id);
      current = centers.find(c => c.id === current.parent_id);
    }

    return false;
  }

  async function toggleCenter(id) {
    const row = centers.find(c => c.id === id);
    if (!row) return;

    if (row.is_active) {
      const children = centers.filter(c => c.parent_id === id && c.is_active);
      if (children.length) {
        return msg("لا يمكن إيقاف مركز له مراكز فرعية نشطة");
      }
    }

    const { error } = await db.from("cost_centers")
      .update({ is_active: !row.is_active })
      .eq("id", id)
      .eq("company_id", getCompany());

    if (error) return msg(error.message);

    msg(row.is_active ? "تم إيقاف المركز" : "تم تفعيل المركز");
    await load();
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-cost-centers-entry="1"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.costCentersEntry = "1";
    btn.textContent = "▦ مراكز التكلفة";
    nav.appendChild(btn);

    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");

      if ($("pageTitle")) $("pageTitle").textContent = "مراكز التكلفة";
      load();
    }, true);
  }

  const css = document.createElement("style");
  css.textContent = `
    .ops-cc{display:flex;flex-direction:column;gap:14px}
    .ops-cc-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
    .ops-cc-card,.ops-cc-panel{background:var(--card-bg,#fff);border:1px solid var(--border-color,#e5e7eb);border-radius:10px;padding:14px}
    .ops-cc-card small{display:block;color:#64748b;margin-bottom:8px}
    .ops-cc-card strong{font-size:23px}
    .ops-cc-toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px}
    .ops-cc-toolbar h3{margin:0 0 5px}
    .ops-cc-toolbar p{margin:0;color:#64748b;font-size:12px}
    .ops-cc button{border:0;border-radius:7px;padding:8px 12px;cursor:pointer;background:#174a7e;color:white}
    .ops-cc-search{margin:14px 0}
    .ops-cc-search input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #d7dde5;border-radius:7px}
    .ops-cc-table-wrap{overflow:auto}
    .ops-cc table{width:100%;border-collapse:collapse;white-space:nowrap}
    .ops-cc th,.ops-cc td{padding:10px;text-align:right;border-bottom:1px solid #e5e7eb}
    .ops-cc th{background:#f8fafc}
    .ops-cc-edit{margin-left:5px}
    .ops-cc-toggle{background:#64748b!important}
    .ops-cc-active,.ops-cc-inactive{padding:4px 8px;border-radius:5px;font-size:12px}
    .ops-cc-active{background:#dcfce7;color:#166534}
    .ops-cc-inactive{background:#f1f5f9;color:#64748b}
    .ops-cc-modal{position:fixed;inset:0;z-index:99998;background:#0008;display:flex;justify-content:center;align-items:flex-start;padding:8vh 15px 20px;overflow:auto}
    .ops-cc-dialog{background:white;color:#172033;width:min(650px,100%);border-radius:12px;padding:18px;box-shadow:0 15px 45px #0003}
    .ops-cc-head,.ops-cc-actions{display:flex;justify-content:space-between;align-items:center;gap:10px}
    .ops-cc-head h3{margin:0 0 16px}
    .ops-cc-head button{background:transparent;color:#172033;font-size:24px;padding:0 8px}
    .ops-cc-form{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .ops-cc-form label{display:flex;flex-direction:column;gap:6px;font-size:13px}
    .ops-cc-form input,.ops-cc-form select,.ops-cc-form textarea{box-sizing:border-box;width:100%;padding:9px;border:1px solid #d7dde5;border-radius:7px;background:white;color:#172033}
    .ops-cc-wide{grid-column:1/-1}
    .ops-cc-actions{justify-content:flex-end;margin-top:16px}
    .ops-cc-actions .secondary{background:#e8edf3;color:#172033}
    @media(max-width:650px){.ops-cc-cards{grid-template-columns:1fr 1fr}.ops-cc-form{grid-template-columns:1fr}}
  `;
  document.head.appendChild(css);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }
})();
