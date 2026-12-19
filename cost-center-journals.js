(function () {
  if (window.OPSCostCenterJournalsLoaded) return;
  window.OPSCostCenterJournalsLoaded = true;

  const $ = id => document.getElementById(id);
  let accounts = [];
  let centers = [];
  let lines = [];

  const company = () =>
    typeof companyId !== "undefined" ? companyId : null;

  function notify(message) {
    if (typeof toast === "function") toast(message);
    else alert(message);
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

  async function loadData() {
    if (!company() || typeof db === "undefined") {
      return notify("اختر الشركة أولاً");
    }

    const [a, c] = await Promise.all([
      db.from("accounts")
        .select("id,code,name,account_type")
        .eq("company_id", company())
        .eq("is_active", true)
        .order("code"),

      db.from("cost_centers")
        .select("id,code,name")
        .eq("company_id", company())
        .eq("is_active", true)
        .order("code")
    ]);

    if (a.error) return notify(a.error.message);
    if (c.error) return notify(c.error.message);

    accounts = a.data || [];
    centers = c.data || [];
    lines = [
      {account_id:"",debit:0,credit:0,cost_center_id:"",description:""},
      {account_id:"",debit:0,credit:0,cost_center_id:"",description:""}
    ];

    render();
  }

  function accountOptions(selected) {
    return `<option value="">اختر الحساب</option>` +
      accounts.map(a => `
        <option value="${a.id}" ${a.id === selected ? "selected" : ""}>
          ${esc(a.code)} - ${esc(a.name)}
        </option>
      `).join("");
  }

  function centerOptions(selected) {
    return `<option value="">بدون مركز تكلفة</option>` +
      centers.map(c => `
        <option value="${c.id}" ${c.id === selected ? "selected" : ""}>
          ${esc(c.code)} - ${esc(c.name)}
        </option>
      `).join("");
  }

  function render() {
    const content = $("content");
    if (!content) return;

    const debit = lines.reduce((s,l) => s + Number(l.debit || 0), 0);
    const credit = lines.reduce((s,l) => s + Number(l.credit || 0), 0);

    content.innerHTML = `
      <div class="ops-cc-journal">
        <div class="ops-cc-journal-head">
          <div>
            <h3>قيد يومية بمراكز التكلفة</h3>
            <p>حدد الحساب والمبلغ ومركز التكلفة لكل سطر بشكل مستقل.</p>
          </div>
        </div>

        <div class="ops-cc-journal-meta">
          <label>تاريخ القيد
            <input type="date" id="opsCcJournalDate"
              value="${new Date().toISOString().slice(0,10)}">
          </label>
          <label>البيان الرئيسي
            <input id="opsCcJournalDescription"
              placeholder="بيان القيد">
          </label>
        </div>

        <div class="ops-cc-journal-table-wrap">
          <table>
            <thead>
              <tr>
                <th>الحساب</th>
                <th>البيان</th>
                <th>مدين</th>
                <th>دائن</th>
                <th>مركز التكلفة</th>
                <th></th>
              </tr>
            </thead>
            <tbody id="opsCcJournalRows"></tbody>
          </table>
        </div>

        <div class="ops-cc-journal-bottom">
          <button id="opsCcAddLine">إضافة سطر</button>
          <div class="ops-cc-totals">
            <span>إجمالي المدين: <strong id="opsCcDebit">${money(debit)}</strong></span>
            <span>إجمالي الدائن: <strong id="opsCcCredit">${money(credit)}</strong></span>
            <span>الفرق: <strong id="opsCcDifference">${money(debit-credit)}</strong></span>
          </div>
          <button id="opsCcPost">حفظ وترحيل القيد</button>
        </div>
      </div>`;

    drawLines();

    $("opsCcAddLine").onclick = () => {
      lines.push({
        account_id:"",
        debit:0,
        credit:0,
        cost_center_id:"",
        description:""
      });
      drawLines();
    };

    $("opsCcPost").onclick = saveJournal;
  }

  function drawLines() {
    const tbody = $("opsCcJournalRows");
    if (!tbody) return;

    tbody.innerHTML = lines.map((l,i) => `
      <tr>
        <td>
          <select data-field="account_id" data-index="${i}">
            ${accountOptions(l.account_id)}
          </select>
        </td>
        <td>
          <input data-field="description" data-index="${i}"
            value="${esc(l.description)}" placeholder="البيان">
        </td>
        <td>
          <input data-field="debit" data-index="${i}"
            type="number" min="0" step="0.01" value="${l.debit || ""}">
        </td>
        <td>
          <input data-field="credit" data-index="${i}"
            type="number" min="0" step="0.01" value="${l.credit || ""}">
        </td>
        <td>
          <select data-field="cost_center_id" data-index="${i}">
            ${centerOptions(l.cost_center_id)}
          </select>
        </td>
        <td>
          <button type="button" class="ops-cc-remove"
            data-remove="${i}">حذف</button>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll("[data-field]").forEach(el => {
      const update = () => {
        const i = Number(el.dataset.index);
        const field = el.dataset.field;
        let value = el.value;

        if (field === "debit" || field === "credit") {
          value = Number(value || 0);
          if (value < 0) value = 0;
          const other = field === "debit" ? "credit" : "debit";
          if (value > 0) lines[i][other] = 0;
        }

        lines[i][field] = value;
        updateTotals();
        if (field === "debit" || field === "credit") drawLines();
      };

      el.addEventListener("change", update);
      if (el.tagName === "INPUT") {
        el.addEventListener("input", update);
      }
    });

    tbody.querySelectorAll("[data-remove]").forEach(btn => {
      btn.onclick = () => {
        lines.splice(Number(btn.dataset.remove),1);
        drawLines();
      };
    });

    updateTotals();
  }

  function updateTotals() {
    const debit = lines.reduce((s,l) => s + Number(l.debit || 0),0);
    const credit = lines.reduce((s,l) => s + Number(l.credit || 0),0);

    if ($("opsCcDebit")) $("opsCcDebit").textContent = money(debit);
    if ($("opsCcCredit")) $("opsCcCredit").textContent = money(credit);
    if ($("opsCcDifference")) $("opsCcDifference").textContent = money(debit-credit);
  }

  async function saveJournal() {
    const date = $("opsCcJournalDate").value;
    const description = $("opsCcJournalDescription").value.trim();

    if (!date) return notify("تاريخ القيد مطلوب");

    const validLines = lines.filter(l =>
      l.account_id &&
      (Number(l.debit) > 0 || Number(l.credit) > 0)
    );

    if (validLines.length < 2) {
      return notify("القيد يحتاج إلى سطرين على الأقل");
    }

    const debit = validLines.reduce((s,l) => s + Number(l.debit || 0),0);
    const credit = validLines.reduce((s,l) => s + Number(l.credit || 0),0);

    if (Math.abs(debit-credit) > 0.005) {
      return notify("القيد غير متوازن: إجمالي المدين لا يساوي الدائن");
    }

    const invalid = validLines.some(l =>
      Number(l.debit) > 0 && Number(l.credit) > 0
    );

    if (invalid) return notify("لا يمكن أن يكون السطر مديناً ودائناً في نفس الوقت");

    const button = $("opsCcPost");
    button.disabled = true;
    button.textContent = "جارٍ الحفظ...";

    try {
      const { data: entryNumber, error: numberError } =
        await db.rpc("ops_next_journal_number", {
          p_company_id: company()
        });

      if (numberError) throw numberError;

      if (!entryNumber) {
        throw new Error("لم يتم الحصول على رقم القيد من قاعدة البيانات");
      }

      const { data: entry, error: entryError } = await db
        .from("journal_entries")
        .insert({
          company_id: company(),
          entry_number: entryNumber,
          entry_date: date,
          description: description || "قيد يومية",
          source_type: "manual",
          status: "draft"
        })
        .select("id")
        .single();

      if (entryError) throw entryError;

      const journalLines = validLines.map(l => ({
        company_id: company(),
        journal_entry_id: entry.id,
        account_id: l.account_id,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        description: l.description || description || null,
        cost_center_id: l.cost_center_id || null
      }));

      const { error: linesError } = await db
        .from("journal_lines")
        .insert(journalLines);

      if (linesError) {
        await db.from("journal_entries")
          .delete()
          .eq("id", entry.id)
          .eq("company_id", company())
          .eq("status", "draft");
        throw linesError;
      }

      const { error: postError } = await db
        .from("journal_entries")
        .update({status:"posted"})
        .eq("id", entry.id)
        .eq("company_id", company())
        .eq("status", "draft");

      if (postError) throw postError;

      notify("تم حفظ وترحيل القيد بنجاح");
      await loadData();

    } catch (error) {
      notify(error.message || "حدث خطأ أثناء حفظ القيد");
    } finally {
      if ($("opsCcPost")) {
        $("opsCcPost").disabled = false;
        $("opsCcPost").textContent = "حفظ وترحيل القيد";
      }
    }
  }

  function addNavigation() {
    const nav = $("nav");
    if (!nav || nav.querySelector('[data-cc-journal-entry="1"]')) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.ccJournalEntry = "1";
    btn.textContent = "▤ قيود اليومية بمراكز التكلفة";
    nav.appendChild(btn);

    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      nav.querySelectorAll("button").forEach(x => x.classList.remove("active"));
      btn.classList.add("active");

      if ($("pageTitle")) $("pageTitle").textContent = "قيود اليومية بمراكز التكلفة";
      loadData();
    }, true);
  }

  const css = document.createElement("style");
  css.textContent = `
    .ops-cc-journal{display:flex;flex-direction:column;gap:14px}
    .ops-cc-journal-head,.ops-cc-journal-meta,.ops-cc-journal-bottom{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
    .ops-cc-journal-meta,.ops-cc-journal-table-wrap{background:white;padding:14px;border:1px solid #e5e7eb;border-radius:10px}
    .ops-cc-journal-meta label{display:flex;flex-direction:column;gap:6px;flex:1;min-width:180px}
    .ops-cc-journal input,.ops-cc-journal select{box-sizing:border-box;width:100%;padding:9px;border:1px solid #d7dde5;border-radius:7px;background:white;color:#172033}
    .ops-cc-journal table{width:100%;border-collapse:collapse;min-width:850px}
    .ops-cc-journal th,.ops-cc-journal td{padding:8px;border-bottom:1px solid #e5e7eb;text-align:right}
    .ops-cc-journal th{background:#f8fafc}
    .ops-cc-journal-table-wrap{overflow:auto}
    .ops-cc-journal button{border:0;border-radius:7px;padding:9px 13px;background:#174a7e;color:white;cursor:pointer}
    .ops-cc-journal .ops-cc-remove{background:#b42318}
    .ops-cc-totals{display:flex;gap:16px;flex-wrap:wrap}
    .ops-cc-totals span{font-size:13px}
    .ops-cc-journal button:disabled{opacity:.6;cursor:wait}
  `;
  document.head.appendChild(css);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addNavigation);
  } else {
    addNavigation();
  }
})();
