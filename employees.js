(() => {
"use strict";

let employeeRows = [];
let employeeEditingId = null;

const $e = id => document.getElementById(id);
const escE = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[c]));

function employeeMessage(message) {
  if (typeof toast === "function") toast(message);
  else alert(message);
}

function employeeStatus(value) {
  return ({
    active: "على رأس العمل",
    inactive: "متوقف",
    on_leave: "إجازة"
  })[value] || value || "-";
}

async function employeeLoad() {
  if (!companyId) return;

  const {data, error} = await db
    .from("employees")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", {ascending:false})
    .limit(500);

  if (error) {
    employeeMessage("تعذر تحميل الموظفين: " + error.message);
    return;
  }

  employeeRows = data || [];
  employeeDrawTable();
}

function employeeOpen() {
  const content = $e("content");
  if (!content) return;

  if ($e("pageTitle")) $e("pageTitle").textContent = "الموظفون";

  content.innerHTML = `
    <style>
      .ops-emp-page{padding:14px;direction:rtl}
      .ops-emp-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:15px}
      .ops-emp-head h2{margin:0 0 5px;font-size:19px}
      .ops-emp-muted{color:#8491a5;font-size:12px}
      .ops-emp-tools{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:13px}
      .ops-emp-tools input{flex:1;min-width:180px}
      .ops-emp-page input,.ops-emp-page select,.ops-emp-page textarea{padding:10px;border:1px solid #dce2eb;border-radius:7px;width:100%;box-sizing:border-box;background:#fff;color:#263248}
      .ops-emp-page button{cursor:pointer;border:0;border-radius:7px;padding:10px 15px}
      .ops-emp-primary{background:#1769aa;color:white}
      .ops-emp-secondary{background:#edf1f6;color:#263248}
      .ops-emp-panel{background:white;border:1px solid #e5e9f0;border-radius:10px;padding:14px;margin-bottom:14px}
      .ops-emp-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
      .ops-emp-form label{display:flex;flex-direction:column;gap:6px;font-size:12px;color:#526078}
      .ops-emp-form .wide{grid-column:1/-1}
      .ops-emp-table-wrap{overflow-x:auto}
      .ops-emp-table{width:100%;border-collapse:collapse;min-width:760px}
      .ops-emp-table th,.ops-emp-table td{padding:11px 9px;text-align:right;border-bottom:1px solid #edf0f4;font-size:12px}
      .ops-emp-table th{background:#f6f8fb;color:#526078}
      .ops-emp-actions{display:flex;gap:6px}
      .ops-emp-actions button{padding:6px 9px}
      .ops-emp-count{font-size:12px;color:#718096;margin-bottom:9px}
      @media(max-width:700px){.ops-emp-form{grid-template-columns:1fr 1fr}}
    </style>

    <div class="ops-emp-page">
      <div class="ops-emp-head">
        <div>
          <h2>إدارة الموظفين</h2>
          <div class="ops-emp-muted">ملفات موظفي الشركة الحالية</div>
        </div>
        <button class="ops-emp-primary" id="empAdd">＋ إضافة موظف</button>
      </div>

      <div class="ops-emp-panel" id="empFormPanel" hidden>
        <h3 id="empFormTitle">إضافة موظف</h3>
        <form id="empForm">
          <div class="ops-emp-form">
            <label>كود الموظف
              <input name="employee_code" readonly placeholder="يُنشأ تلقائياً عند الحفظ" maxlength="40">
            </label>
            <label>اسم الموظف
              <input name="full_name" required maxlength="150">
            </label>
            <label>رقم الهاتف
              <input name="phone" maxlength="30">
            </label>
            <label>المسمى الوظيفي
              <input name="job_title" maxlength="100">
            </label>
            <label>القسم
              <input name="department" maxlength="100">
            </label>
            <label>تاريخ التعيين
              <input name="hire_date" type="date">
            </label>
            <label>الراتب
              <input name="salary" type="number" min="0" step="0.01" value="0">
            </label>
            <label>الحالة الوظيفية
              <select name="employment_status">
                <option value="active">على رأس العمل</option>
                <option value="inactive">متوقف</option>
                <option value="on_leave">إجازة</option>
              </select>
            </label>
            <label class="wide">ملاحظات
              <textarea name="notes" rows="2"></textarea>
            </label>
          </div>
          <div style="display:flex;gap:8px;margin-top:14px">
            <button class="ops-emp-primary" type="submit">حفظ الموظف</button>
            <button class="ops-emp-secondary" type="button" id="empCancel">إلغاء</button>
          </div>
        </form>
      </div>

      <div class="ops-emp-tools">
        <input id="empSearch" placeholder="ابحث بالاسم أو الكود أو الهاتف أو الوظيفة...">
        <button class="ops-emp-secondary" id="empRefresh">↻ تحديث</button>
      </div>

      <div class="ops-emp-panel">
        <div class="ops-emp-count" id="empCount"></div>
        <div class="ops-emp-table-wrap" id="empTable"></div>
      </div>
    </div>
  `;

  $e("empAdd").onclick = () => employeeShowForm();
  $e("empCancel").onclick = employeeHideForm;
  $e("empRefresh").onclick = employeeLoad;
  $e("empSearch").oninput = employeeDrawTable;
  $e("empForm").onsubmit = employeeSave;

  employeeLoad();
}

function employeeShowForm(row=null) {
  employeeEditingId = row?.id || null;
  const form = $e("empForm");
  form.reset();

  $e("empFormTitle").textContent = row ? "تعديل بيانات الموظف" : "إضافة موظف";

  if (row) {
    Object.keys(row).forEach(key => {
      const field = form.elements.namedItem(key);
      if (field) field.value = row[key] ?? "";
    });
  }

  $e("empFormPanel").hidden = false;
  $e("empFormPanel").scrollIntoView({behavior:"smooth",block:"start"});
}

function employeeHideForm() {
  $e("empFormPanel").hidden = true;
  employeeEditingId = null;
}

async function employeeSave(event) {
  event.preventDefault();

  const form = $e("empForm");
  const data = new FormData(form);

  const code = String(data.get("employee_code") || "").trim();
  const name = String(data.get("full_name") || "").trim();

  if (!name) {
    employeeMessage("أدخل كود الموظف واسمه.");
    return;
  }

  const payload = {
    company_id: companyId,
    employee_code: code || null,
    full_name: name,
    phone: String(data.get("phone") || "").trim() || null,
    job_title: String(data.get("job_title") || "").trim() || null,
    department: String(data.get("department") || "").trim() || null,
    hire_date: data.get("hire_date") || null,
    salary: Number(data.get("salary") || 0),
    employment_status: data.get("employment_status") || "active",
    notes: String(data.get("notes") || "").trim() || null,
    updated_at: new Date().toISOString()
  };

  let query;

  if (employeeEditingId) {
    query = db.from("employees")
      .update(payload)
      .eq("id", employeeEditingId)
      .eq("company_id", companyId);
  } else {
    query = db.from("employees").insert(payload);
  }

  const {error} = await query;

  if (error) {
    employeeMessage("تعذر حفظ الموظف: " + error.message);
    return;
  }

  employeeMessage("تم حفظ بيانات الموظف.");
  employeeHideForm();
  await employeeLoad();
}

function employeeDrawTable() {
  const search = ($e("empSearch")?.value || "").trim().toLowerCase();

  const rows = employeeRows.filter(row =>
    [row.employee_code,row.full_name,row.phone,row.job_title,row.department]
      .some(value => String(value || "").toLowerCase().includes(search))
  );

  $e("empCount").textContent = "عدد الموظفين: " + rows.length;

  if (!rows.length) {
    $e("empTable").innerHTML = '<p class="ops-emp-muted">لا توجد سجلات مطابقة.</p>';
    return;
  }

  $e("empTable").innerHTML = `
    <table class="ops-emp-table">
      <thead>
        <tr>
          <th>الكود</th><th>اسم الموظف</th><th>الهاتف</th>
          <th>الوظيفة</th><th>القسم</th><th>الراتب</th>
          <th>الحالة</th><th>الإجراءات</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(row => `
          <tr>
            <td>${escE(row.employee_code)}</td>
            <td>${escE(row.full_name)}</td>
            <td>${escE(row.phone || "-")}</td>
            <td>${escE(row.job_title || "-")}</td>
            <td>${escE(row.department || "-")}</td>
            <td>${Number(row.salary || 0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
            <td>${escE(employeeStatus(row.employment_status))}</td>
            <td>
              <div class="ops-emp-actions">
                <button class="ops-emp-secondary" data-emp-edit="${escE(row.id)}">تعديل</button>
                <button class="ops-emp-secondary" data-emp-delete="${escE(row.id)}">حذف</button>
              </div>
            </td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;

  $e("empTable").querySelectorAll("[data-emp-edit]").forEach(button => {
    button.onclick = () => {
      const row = employeeRows.find(item => item.id === button.dataset.empEdit);
      if (row) employeeShowForm(row);
    };
  });

  $e("empTable").querySelectorAll("[data-emp-delete]").forEach(button => {
    button.onclick = async () => {
      const row = employeeRows.find(item => item.id === button.dataset.empDelete);
      if (!row || !confirm("هل تريد حذف الموظف " + row.full_name + "؟")) return;

      const {error} = await db.from("employees")
        .delete()
        .eq("id", row.id)
        .eq("company_id", companyId);

      if (error) {
        employeeMessage("تعذر حذف الموظف: " + error.message);
        return;
      }

      employeeMessage("تم حذف الموظف.");
      await employeeLoad();
    };
  });
}

// اعتراض الضغط قبل معالج التنقل العام في app.js
const nav = document.getElementById("nav");

if (nav) {
  nav.addEventListener("click", event => {
    const button = event.target.closest("[data-employee-entry]");
    if (!button) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    nav.querySelectorAll("button").forEach(item => item.classList.remove("active"));
    button.classList.add("active");

    employeeOpen();
  }, true);
}

})();