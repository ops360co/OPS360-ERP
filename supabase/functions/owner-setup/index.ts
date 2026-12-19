import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-setup-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

Deno.serve(async (req) => {
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const expected = Deno.env.get("OWNER_SETUP_TOKEN");
    if (!expected || req.headers.get("x-setup-token") !== expected) {
      return json({ error: "Unauthorized" }, 401);
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { company_id, username, phone, password } = await req.json();

    if (!company_id || !username || !phone || !password || password.length < 8) {
      return json({ error: "بيانات غير مكتملة" }, 400);
    }

    const { data: company, error: companyError } = await admin
      .from("companies")
      .select("id")
      .eq("id", company_id)
      .maybeSingle();

    if (companyError || !company) {
      return json({ error: "الشركة غير موجودة" }, 404);
    }

    let user = null;
    let page = 1;

    while (page <= 20 && !user) {
      const { data, error } = await admin.auth.admin.listUsers({
        page, perPage: 500
      });
      if (error) throw error;
      user = data.users.find(u => u.phone === phone) || null;
      if (data.users.length < 500) break;
      page++;
    }

    if (user) {
      const { data, error } = await admin.auth.admin.updateUserById(user.id, {
        password,
        phone_confirm: true,
        user_metadata: {
          ...user.user_metadata,
          username,
          full_name: "Moh Gabr"
        }
      });
      if (error) throw error;
      user = data.user;
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        phone,
        password,
        phone_confirm: true,
        user_metadata: {
          username,
          full_name: "Moh Gabr"
        }
      });
      if (error) throw error;
      user = data.user;
    }

    // تحقق من وجود أعمدة العضوية قبل محاولة الربط
    const { error: memberError } = await admin
      .from("company_members")
      .upsert({
        company_id,
        user_id: user.id,
        role: "owner"
      }, { onConflict: "company_id,user_id" });

    if (memberError) {
      return json({
        error: "تعذر ربط حساب المالك بجدول company_members",
        detail: memberError.message,
        user_id: user.id
      }, 500);
    }

    const { error: roleError } = await admin
      .from("ops_company_user_roles")
      .upsert({
        company_id,
        user_id: user.id,
        role_code: "owner",
        assigned_by: user.id,
        updated_at: new Date().toISOString()
      }, { onConflict: "company_id,user_id" });

    if (roleError) {
      return json({
        error: "تعذر تعيين دور owner",
        detail: roleError.message,
        user_id: user.id
      }, 500);
    }

    return json({
      success: true,
      username,
      phone,
      user_id: user.id,
      company_id,
      role: "owner",
      message: "تم إنشاء الحساب وربطه بالشركة"
    });
  } catch (e) {
    return json({ error: e.message || String(e) }, 500);
  }
});