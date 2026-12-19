(() => {
  "use strict";

  if (window.OPS360MenuOrganizerLoaded) return;
  window.OPS360MenuOrganizerLoaded = true;

  const nav = document.getElementById("nav");
  if (!nav) return;

  const groups = {
    operations: nav.querySelector('[data-menu-group="inventory"]'),
    finance: nav.querySelector('[data-menu-group="journal"]'),
    reports: nav.querySelector('[data-menu-group="reports"]'),
    system: nav.querySelector('[data-menu-group="companies"]')
  };

  const has = (button, keys) =>
    keys.some(key => Object.prototype.hasOwnProperty.call(button.dataset, key));

  function classify(button) {
    if (has(button, [
      "stockBalancesEntry", "stockCountEntry", "stockMovementReport",
      "stockTransferEntry", "inventoryValuation", "stockAuditReport",
      "inventoryAgingEntry", "ibrEntry", "imlEntry",
      "itemProfitEntry", "itemSalesEntry", "slowItemsEntry",
      "smrEntry", "iprEntry"
    ])) return "operations";

    if (has(button, [
      "cashFlowEntry", "ccJournalEntry", "ccLedgerEntry",
      "ccbEntry", "ccComparisonEntry", "costCentersEntry",
      "financialPeriodEntry", "fixedAssetsEntry", "fixedDisposalEntry",
      "expenseAnalysisEntry", "closingReport", "postClosingTb",
      "plcEntry"
    ])) return "finance";

    if (has(button, [
      "cashFlowStatement", "cashLedgerEntry", "collectionsEntry",
      "partyAgingEntry", "csaEntry", "costCenterReportEntry"
    ])) return "reports";

    const label = (button.textContent || "").trim();

    if (/نسخ احتياطي|موظف|شركة|إدارة النظام/.test(label)) return "system";

    if (/مخزون|مخزن|صنف|أصناف|جرد|تحويل|تقييم|بطيئة الحركة/.test(label)) {
      return "operations";
    }

    if (/خزينة|تدفقات نقدية|مراكز التكلفة|ميزانية تقديرية|أصول ثابتة|مصروفات|فترات مالية|إقفال/.test(label)) {
      return "finance";
    }

    return "reports";
  }

  function organizeButton(button) {
    if (!(button instanceof HTMLButtonElement)) return;
    if (button.parentElement !== nav) return;
    if (button.dataset.opsOrganized === "1") return;

    const groupName = classify(button);
    const target = groups[groupName];

    if (!target) return;

    button.dataset.opsOrganized = "1";
    target.appendChild(button);
  }

  function organizeExistingButtons() {
    Array.from(nav.children).forEach(element => {
      if (element instanceof HTMLButtonElement) {
        organizeButton(element);
      }
    });
  }

  organizeExistingButtons();

  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof HTMLButtonElement) {
          organizeButton(node);
        }
      }
    }
  });

  observer.observe(nav, { childList: true });
})();