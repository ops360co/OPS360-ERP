(() => {
  if (window.OPSBackupCenterLoaded) return;
  window.OPSBackupCenterLoaded = true;

  const TABLES = [
    "accounts",
    "warehouses",
    "parties",
    "items",
    "employees",
    "sales_reps",
    "cost_centers",
    "financial_periods",
    "opening_balance_batches",
    "opening_party_balances",
    "opening_stock_balances",
    "documents",
    "document_lines",
    "vouchers",
    "journal_entries",
    "journal_lines",
    "stock_movements",
    "warehouse_stocks",
    "stock_transfers",
    "stock_transfer_lines",
    "fixed_assets",
    "fixed_asset_depreciations",
    "fixed_asset_disposals",
    "cost_center_budgets",
    "cost_center_budget_lines",
    "audit_logs"
  ];

  const $ = id => document.getElementById(id);

  function getDB() {
    if (typeof db !== "undefined") return db;
    return window.db;
  }

  function getCompany() {
    if (typeof companyId !== "undefined") return companyId;
    return window.companyId;
  }

  function notify(message) {
    if (typeof toast === "function") toast(message);
    else alert(message);
  }

  function addButton() {
    const nav = $("nav");
    if (!nav || nav.querySelector("[data-backup-center]")) return;

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.backupCenter = "1";
    button.textContent = "▣ النسخ الاحتياطي";
    nav.appendChild(button);
  }

  function openPage() {
    const title = $("pageTitle");
    const content = $("content");

    if (!title || !content) return;

    title.textContent = "مركز النسخ الاحتياطي";

    content.innerHTML = `
      <div class="page-card">
        <h2>مركز النسخ الاحتياطي</h2>
        <p>حماية بيانات الشركة وإنشاء نسخة احتياطية مستقلة.</p>

        <div class="closing-summary-grid">
          <div class="summary-card">
            <span>نسخة احتياطية</span>
            <strong>تصدير جميع بيانات الشركة</strong>
            <button id="backupCreate" type="button">
              إنشاء نسخة احتياطية
            </button>
          </div>
        </div>

        <div id="backupProgress" style="margin-top:18px"></div>
        <div id="backupLog" style="margin-top:12px"></div>

        <div style="margin-top:20px;padding:14px;background:#fff3cd;border-radius:8px">
          <strong>تنبيه مهم:</strong>
          الاستعادة غير مفعلة مؤقتًا حتى يتم تجهيز آلية آمنة تحافظ على
          القيود المحاسبية وحركات المخزون ولا تعيد ترحيل الفواتير والسندات.
          احتفظ بالنسخ الاحتياطية في مكان آمن.
        </div>
      </div>
    `;

    $("backupCreate").onclick = createBackup;
  }

  function showProgress(message) {
    const box = $("backupProgress");
    if (box) box.textContent = message;
  }

  function showLog(lines) {
    const box = $("backupLog");
    if (!box) return;

    box.innerHTML = lines.map(line =>
      `<div style="padding:5px;border-bottom:1px solid #eee">${escapeHtml(line)}</div>`
    ).join("");
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  async function readAllRows(client, table, activeCompany) {
    let all = [];
    let start = 0;
    const pageSize = 1000;

    while (true) {
      const { data, error } = await client
        .from(table)
        .select("*")
        .eq("company_id", activeCompany)
        .range(start, start + pageSize - 1);

      if (error) {
        throw new Error(error.message || String(error));
      }

      if (!Array.isArray(data)) {
        throw new Error("لم تُرجع قاعدة البيانات قائمة سجلات صالحة.");
      }

      all.push(...data);

      if (data.length < pageSize) break;
      start += pageSize;
    }

    return all;
  }

  async function createBackup() {
    const client = getDB();
    const activeCompany = getCompany();

    if (!client || !activeCompany) {
      notify("بيانات الشركة أو الاتصال بقاعدة البيانات غير متاح.");
      return;
    }

    const button = $("backupCreate");
    if (!button) return;

    button.disabled = true;

    const log = [];
    const tablesData = {};
    const rowCounts = {};
    let totalRows = 0;

    try {
      showProgress("بدأ فحص ونسخ بيانات الشركة...");

      for (let index = 0; index < TABLES.length; index++) {
        const table = TABLES[index];

        showProgress(
          `جاري نسخ الجدول ${index + 1} من ${TABLES.length}: ${table}`
        );

        try {
          const rows = await readAllRows(client, table, activeCompany);

          tablesData[table] = rows;
          rowCounts[table] = rows.length;
          totalRows += rows.length;

          log.push(`${table}: تم نسخ ${rows.length} سجل`);
          showLog(log);
        } catch (error) {
          log.push(`${table}: فشل النسخ - ${error.message}`);
          showLog(log);

          throw new Error(
            `توقف النسخ لأن الجدول ${table} لم يتم نسخه بنجاح. ${error.message}`
          );
        }
      }

      const backup = {
        product: "OPS360 ERP",
        format_version: 2,
        backup_status: "complete",
        backup_date: new Date().toISOString(),
        company_id: activeCompany,
        table_count: TABLES.length,
        total_rows: totalRows,
        table_names: [...TABLES],
        row_counts: rowCounts,
        tables: tablesData
      };

      showProgress("جاري تجهيز ملف النسخة الاحتياطية...");

      const json = JSON.stringify(backup, null, 2);
      const blob = new Blob(
        ["\uFEFF", json],
        { type: "application/json;charset=utf-8" }
      );

      if (!blob.size) {
        throw new Error("ملف النسخة الاحتياطية فارغ.");
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const date = new Date().toISOString().replace(/[:.]/g, "-");

      link.href = url;
      link.download = `OPS360-Backup-${date}.json`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 10000);

      showProgress(
        `اكتمل تجهيز النسخة: ${TABLES.length} جدول، بإجمالي ${totalRows} سجل.`
      );

      log.push("اكتمل نسخ جميع الجداول بنجاح.");
      showLog(log);

      notify("تم تجهيز ملف النسخة الاحتياطية. تأكد من ظهوره في مجلد التنزيلات.");
    } catch (error) {
      showProgress("فشل إنشاء النسخة الاحتياطية: " + error.message);
      notify("لم يتم إنشاء نسخة احتياطية؛ السبب: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-backup-center]");
    if (!button) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    document.querySelectorAll("#nav button").forEach(b =>
      b.classList.remove("active")
    );

    button.classList.add("active");
    openPage();
  }, true);

  addButton();
  document.addEventListener("DOMContentLoaded", addButton);
})();