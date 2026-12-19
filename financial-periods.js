(() => {
  if (window.opsFinancialPeriodsLoaded) return;
  window.opsFinancialPeriodsLoaded = true;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));

  const notify = message => {
    if (typeof toast === "function") toast(message);
    else alert(message);
  };

  function addNavigation() {
    const nav = document.getElementById("nav");
    if (!nav || nav.querySelector('[data-financial-period-entry]')) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.financialPeriodEntry = "1";
    button.textContent = "▦ الفترات المالية";
    nav.appendChild(button);
  }

  async function loadPeriods() {
    const { data, error } = await db.rpc("ops_list_financial_periods", {
      p_company_id: companyId
    });

    if (error) throw error;
    return data || [];
  }

  function renderPage() {
    if (!companyId) {
      notify("اختر الشركة أولاً");
      return;
    }

    document.querySelectorAll("#nav button").forEach(b => {
      b.classList.toggle("active", b.dataset.financialPeriodEntry === "1");
    });

    document.getElementById("pageTitle").textContent = "الفترات المالية";

    document.getElementById("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>إدارة الفترات المالية</h2>
          <p class="muted">إنشاء الفترات ومتابعة الإقفال المحاسبي</p>
        </div>
        <button id="fpRefresh" type="button">تحديث البيانات</button>
      </div>

      <div class="panel" style="padding:16px;margin-bottom:16px">
        <h3>إنشاء فترة مالية جديدة</h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">
          <label>اسم الفترة
            <input id="fpName" type="text" placeholder="مثال: السنة المالية 2027">
          </label>
          <label>من تاريخ
            <input id="fpStart" type="date">
          </label>
          <label>إلى تاريخ
            <input id="fpEnd" type="date">
          </label>
        </div>
        <label style="display:block;margin-top:12px">ملاحظات
          <input id="fpNotes" type="text" placeholder="ملاحظات اختيارية">
        </label>
        <button id="fpCreate" type="button" style="margin-top:12px">إنشاء الفترة</button>
        <div id="fpMessage" style="margin-top:10px"></div>
      </div>

      <div class="panel" style="padding:16px">
        <h3>الفترات المالية المسجلة</h3>
        <div id="fpTable">جارٍ تحميل الفترات...</div>
      </div>
    `;

    document.getElementById("fpRefresh").onclick = refresh;
    document.getElementById("fpCreate").onclick = createPeriod;

    refresh();
  }

  async function refresh() {
    const target = document.getElementById("fpTable");
    if (!target) return;

    target.textContent = "جارٍ تحميل الفترات...";

    try {
      const periods = await loadPeriods();

      if (!periods.length) {
        target.innerHTML = '<p class="muted">لا توجد فترات مالية مسجلة حتى الآن.</p>';
        return;
      }

      target.innerHTML = `
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse">
            <thead>
              <tr>
                <th>اسم الفترة</th>
                <th>من تاريخ</th>
                <th>إلى تاريخ</th>
                <th>الحالة</th>
                <th>تاريخ الإقفال</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              ${periods.map(p => `
                <tr>
                  <td>${esc(p.period_name)}</td>
                  <td>${esc(p.start_date)}</td>
                  <td>${esc(p.end_date)}</td>
                  <td>${p.status === "closed" ? "مقفولة" : "مفتوحة"}</td>
                  <td>${p.closed_at ? esc(new Date(p.closed_at).toLocaleString("ar-EG")) : "—"}</td>
                  <td>
                    ${p.status === "open"
                      ? `<button type="button" data-fp-close="${esc(p.id)}">إقفال وترحيل الأرباح</button>`
                      : '<span>تم الإقفال</span>'}
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;

      target.querySelectorAll("[data-fp-close]").forEach(button => {
        button.onclick = () => closePeriod(button.dataset.fpClose);
      });

    } catch (error) {
      target.textContent = "تعذر تحميل الفترات: " + error.message;
    }
  }

  async function createPeriod() {
    const name = document.getElementById("fpName").value.trim();
    const start = document.getElementById("fpStart").value;
    const end = document.getElementById("fpEnd").value;
    const notes = document.getElementById("fpNotes").value.trim();
    const message = document.getElementById("fpMessage");

    if (!name || !start || !end) {
      message.textContent = "أكمل اسم الفترة وتاريخ البداية والنهاية.";
      return;
    }

    if (end < start) {
      message.textContent = "تاريخ النهاية يجب أن يكون بعد تاريخ البداية.";
      return;
    }

    const button = document.getElementById("fpCreate");
    button.disabled = true;
    message.textContent = "جارٍ إنشاء الفترة...";

    try {
      const { error } = await db.rpc("ops_create_financial_period", {
        p_company_id: companyId,
        p_period_name: name,
        p_start_date: start,
        p_end_date: end,
        p_notes: notes || null
      });

      if (error) throw error;

      message.textContent = "تم إنشاء الفترة المالية.";
      document.getElementById("fpName").value = "";
      document.getElementById("fpStart").value = "";
      document.getElementById("fpEnd").value = "";
      document.getElementById("fpNotes").value = "";

      await refresh();
    } catch (error) {
      message.textContent = "تعذر إنشاء الفترة: " + error.message;
    } finally {
      button.disabled = false;
    }
  }

  async function closePeriod(periodId) {
    if (!confirm("هل تريد إقفال هذه الفترة المالية؟ لن يمكن تعديل قيودها بعد الإقفال.")) return;

    try {
      const { data, error } = await db.rpc("ops_post_financial_closing", {
        p_company_id: companyId,
        p_period_id: periodId
      });

      if (error) throw error;

      notify(data?.success ? "تم إقفال الفترة المالية بنجاح." : "لم يتم تأكيد الإقفال.");
      await refresh();
    } catch (error) {
      notify("تعذر إقفال الفترة: " + error.message);
    }
  }

  function open() {
    renderPage();
  }

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-financial-period-entry]");
    if (!button) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    open();
  }, true);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation, { once:true });
  } else {
    addNavigation();
  }

  window.opsOpenFinancialPeriods = open;
})();