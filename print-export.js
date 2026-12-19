(() => {
  if (window.OPSPrintExportLoaded) return;
  window.OPSPrintExportLoaded = true;

  const style = document.createElement("style");
  style.textContent = `
    #opsPrintToolbar {
      position: fixed;
      left: 18px;
      bottom: 18px;
      z-index: 999999;
      display: flex;
      gap: 8px;
      direction: rtl;
      font-family: inherit;
    }
    #opsPrintToolbar button {
      border: 0;
      border-radius: 9px;
      padding: 11px 16px;
      background: #17365d;
      color: white;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 3px 12px #0002;
    }
    @media print {
      @page {
        size: A4;
        margin: 20mm 12mm 20mm 12mm;
        @top-center {
          content: string(company-name);
          font-family: Arial, Tahoma, sans-serif;
          font-size: 10pt;
          color: #555;
        }
        @bottom-center {
          content: "صفحة " counter(page) " من " counter(pages);
          font-family: Arial, Tahoma, sans-serif;
          font-size: 9pt;
          color: #555;
        }
      }
      body > *:not(#opsPrintArea) {
        display: none !important;
      }
      #opsPrintArea {
        display: block !important;
        position: static !important;
        width: 100% !important;
        direction: rtl !important;
        color: #111 !important;
        background: white !important;
        font-family: Arial, Tahoma, sans-serif !important;
      }
      #opsPrintArea * {
        color: #111 !important;
        box-shadow: none !important;
      }
      #opsPrintArea .ops-print-company {
        string-set: company-name content(text);
      }
      #opsPrintArea .ops-print-head {
        text-align: center;
        border-bottom: 2px solid #17365d;
        padding-bottom: 12px;
        margin-bottom: 18px;
      }
      #opsPrintArea .ops-print-head h1 {
        font-size: 19pt;
        margin: 0 0 7px;
      }
      #opsPrintArea .ops-print-head h2 {
        font-size: 14pt;
        margin: 7px 0;
      }
      #opsPrintArea .ops-print-meta {
        display: flex;
        justify-content: space-between;
        font-size: 9pt;
        margin-top: 8px;
      }
      #opsPrintArea table {
        width: 100% !important;
        border-collapse: collapse !important;
        margin: 12px 0 !important;
      }
      #opsPrintArea th,
      #opsPrintArea td {
        border: 1px solid #777 !important;
        padding: 7px !important;
        text-align: right !important;
        font-size: 9pt !important;
      }
      #opsPrintArea th {
        background: #e8edf3 !important;
        font-weight: bold !important;
      }
      #opsPrintArea tr {
        page-break-inside: avoid;
      }
      #opsPrintArea button,
      #opsPrintArea input[type=button],
      #opsPrintArea .no-print {
        display: none !important;
      }
    }
  `;
    style.textContent += `
    #opsPrintToolbar {
      position: static !important;
      inset: auto !important;
      z-index: auto !important;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      direction: rtl;
      margin-inline-start: auto;
      padding: 0;
      background: transparent;
      border: 0;
      border-radius: 0;
      box-shadow: none;
      font-family: inherit;
      flex-shrink: 0;
    }
    #opsPrintToolbar[hidden],
    #opsPrintToolbar button[hidden] {
      display: none !important;
    }
    #opsPrintToolbar button {
      border: 1px solid #e2e8f0;
      border-radius: 7px;
      padding: 6px 9px;
      background: #f8fafc;
      color: #334155;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: none;
      white-space: nowrap;
      transition: background .15s ease, border-color .15s ease;
    }
    #opsPrintToolbar button:hover {
      background: #eaf1f8;
      border-color: #b8c9dc;
    }
    #opsPrintToolbar button[data-ops-print] {
      color: #17365d;
    }
    #opsPrintToolbar button[data-ops-excel] {
      color: #187044;
    }
    @media (max-width: 700px) {
      #opsPrintToolbar {
        margin-inline-start: 0;
        width: 100%;
      }
    }
  `;
  document.head.appendChild(style);

  function toolbar() {
    let bar = document.getElementById("opsPrintToolbar");

    if (!bar) {
      bar = document.createElement("div");
      bar.id = "opsPrintToolbar";
      bar.innerHTML = `
        <button type="button" data-ops-print title="طباعة الصفحة أو حفظها PDF">🖨 طباعة PDF</button>
        <button type="button" data-ops-excel title="تصدير الجداول إلى Excel">📊 Excel</button>
      `;
      document.body.appendChild(bar);
    }

    return bar;
  }

  function updateToolbar() {
    const bar = toolbar();
    const content = document.getElementById("content");

    if (!content) {
      bar.hidden = true;
      return;
    }

    const pageHead = content.querySelector(".page-head");

    const tables = [...content.querySelectorAll("table")]
      .filter(table => table.getClientRects().length > 0);

    const hasPrintableContent =
      content.children.length > 0 &&
      (content.innerText || "").trim().length > 80;

    const printButton = bar.querySelector("[data-ops-print]");
    const excelButton = bar.querySelector("[data-ops-excel]");

    if (printButton) {
      printButton.hidden = !hasPrintableContent;
    }

    if (excelButton) {
      excelButton.hidden = tables.length === 0;
    }

    bar.hidden = !pageHead || (!hasPrintableContent && tables.length === 0);

    if (pageHead && bar.parentElement !== pageHead) {
      pageHead.appendChild(bar);
    }
  }
  async function companyName() {
    try {
      if (window.db && window.companyId) {
        const { data } = await window.db
          .from("companies")
          .select("name")
          .eq("id", window.companyId)
          .maybeSingle();

        if (data?.name) return data.name;
      }
    } catch (e) {}
    return "OPS 360";
  }

  function printableClone(content) {
    const clone = content.cloneNode(true);

    clone.querySelectorAll(
      "script, style, button, .no-print"
    ).forEach(el => el.remove());

    clone.querySelectorAll("input, select, textarea").forEach(el => {
      const span = document.createElement("span");
      span.textContent = el.tagName === "SELECT"
        ? (el.selectedOptions[0]?.textContent || "")
        : (el.value || "");
      el.replaceWith(span);
    });

    return clone;
  }

  async function preparePrint() {
    const content = document.getElementById("content");
    if (!content) {
      alert("لم يتم العثور على محتوى الشاشة.");
      return;
    }

    const old = document.getElementById("opsPrintArea");
    if (old) old.remove();

    const area = document.createElement("div");
    area.id = "opsPrintArea";

    const company = await companyName();
    const title = document.getElementById("pageTitle")?.textContent || "تقرير";
    const now = new Date().toLocaleString("ar-EG");

    const head = document.createElement("header");
    head.className = "ops-print-head";
    head.innerHTML = `
      <h1 class="ops-print-company"></h1>
      <h2></h2>
      <div class="ops-print-meta">
        <span>نظام OPS 360 لإدارة الأعمال</span>
        <span></span>
      </div>
    `;
    head.querySelector("h1").textContent = company;
    head.querySelector("h2").textContent = title;
    head.querySelector(".ops-print-meta span:last-child").textContent =
      "تاريخ الطباعة: " + now;

    area.appendChild(head);
    area.appendChild(printableClone(content));
    document.body.appendChild(area);

    window.print();

    setTimeout(() => area.remove(), 2000);
  }

  function exportExcel() {
    const content = document.getElementById("content");
    if (!content) return;

    const tables = [...content.querySelectorAll("table")]
      .filter(t => t.getClientRects().length > 0);

    if (!tables.length) {
      alert("لا يوجد جدول ظاهر لتصديره.");
      return;
    }

    const title = document.getElementById("pageTitle")?.textContent || "تقرير";
    const company = document.querySelector("#companyName")?.value || "OPS 360";

    const tableHtml = tables.map((table, i) => `
      <h3>${title} - ${i + 1}</h3>
      ${table.outerHTML}
    `).join("<br>");

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:x="urn:schemas-microsoft-com:office:excel"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8">
      <style>
        body { direction: rtl; font-family: Tahoma, Arial; }
        table { border-collapse: collapse; width: 100%; }
        th,td { border: 1px solid #777; padding: 7px; text-align: right; }
        th { background: #dce6f1; }
      </style></head>
      <body><h2>${company}</h2><h3>${title}</h3>${tableHtml}</body></html>
    `;

    const blob = new Blob(["\ufeff", html], {
      type: "application/vnd.ms-excel;charset=utf-8"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "OPS360-" +
      title.replace(/[\\/:*?"<>|]/g, "-") + ".xls";

    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  document.addEventListener("click", event => {
    if (event.target.closest("[data-ops-print]")) preparePrint();
    if (event.target.closest("[data-ops-excel]")) exportExcel();
  });

  toolbar();
  updateToolbar();

  const contentObserver = new MutationObserver(() => {
    updateToolbar();
  });

  if (document.body) {
    contentObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    toolbar();
    updateToolbar();
  });
})();