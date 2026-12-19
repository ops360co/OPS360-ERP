import { createClient } from "npm:@supabase/supabase-js@2";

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

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-ops360-backup-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ success: false, error: "Method not allowed" }),
      { status: 405, headers: corsHeaders }
    );
  }

  const expectedToken = Deno.env.get("OPS360_BACKUP_TOKEN");
  const suppliedToken = req.headers.get("x-ops360-backup-token");

  if (!expectedToken || !suppliedToken || suppliedToken !== expectedToken) {
    return new Response(
      JSON.stringify({ success: false, error: "Unauthorized" }),
      { status: 401, headers: corsHeaders }
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceKey) {
    return new Response(
      JSON.stringify({ success: false, error: "Server configuration error" }),
      { status: 500, headers: corsHeaders }
    );
  }

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  try {
    const result: Record<string, unknown[]> = {};
    const rowCounts: Record<string, number> = {};
    let totalRows = 0;

    const { data: companies, error: companiesError } =
      await db.from("companies").select("*").order("created_at", { ascending: true });

    if (companiesError) throw new Error("companies: " + companiesError.message);

    result.companies = companies ?? [];
    rowCounts.companies = result.companies.length;
    totalRows += result.companies.length;

    for (const table of TABLES) {
      const rows: unknown[] = [];
      const pageSize = 1000;
      let from = 0;

      while (true) {
        const { data, error } = await db
          .from(table)
          .select("*")
          .range(from, from + pageSize - 1);

        if (error) throw new Error(table + ": " + error.message);

        const page = data ?? [];
        rows.push(...page);

        if (page.length < pageSize) break;
        from += pageSize;
      }

      result[table] = rows;
      rowCounts[table] = rows.length;
      totalRows += rows.length;
    }

    return new Response(
      JSON.stringify({
        product: "OPS360 ERP",
        format_version: 3,
        backup_scope: "all_companies",
        backup_status: "complete",
        backup_date: new Date().toISOString(),
        table_count: TABLES.length + 1,
        total_rows: totalRows,
        row_counts: rowCounts,
        tables: result
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({
        success: false,
        backup_status: "failed",
        error: error instanceof Error ? error.message : String(error)
      }),
      { status: 500, headers: corsHeaders }
    );
  }
});