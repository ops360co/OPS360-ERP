import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

async function hash(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map(x => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async req => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json" }
    });

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed" }, 405);
  }

  try {
    const { company_name, password } = await req.json();
    const name = String(company_name || "").trim();

    if (name.length < 2 || name.length > 150)
      return respond({ error: "اسم الشركة غير صحيح" }, 400);

    if (typeof password !== "string" || password.length < 8)
      return respond({ error: "كلمة المرور يجب ألا تقل عن 8 أحرف" }, 400);

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!url || !key)
      return respond({ error: "إعدادات الخادم غير مكتملة" }, 500);

    const admin = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const forwarded = req.headers.get("x-forwarded-for") || "";
    const ip = req.headers.get("cf-connecting-ip") ||
      forwarded.split(",")[0].trim() || "unknown";

    const ipHash = await hash(ip);
    const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const { count, error: rateError } = await admin
      .from("signup_attempts")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", cutoff);

    if (rateError)
      return respond({ error: "تعذر التحقق من حد التسجيل" }, 500);

    if ((count || 0) >= 5)
      return respond({
        error: "تجاوزت الحد المسموح. حاول بعد ساعة."
      }, 429);

    const { error: logError } = await admin
      .from("signup_attempts")
      .insert({ ip_hash: ipHash });

    if (logError)
      return respond({ error: "تعذر تسجيل محاولة الإنشاء" }, 500);

    const { data: existing, error: existingError } = await admin
      .from("companies")
      .select("id,name")
      .limit(500);

    if (existingError)
      return respond({ error: existingError.message }, 500);

    if ((existing || []).some(c =>
      String(c.name).trim().toLowerCase() === name.toLowerCase()
    )) {
      return respond({ error: "اسم الشركة مسجل بالفعل" }, 409);
    }

    const { data: email, error: emailError } = await admin.rpc(
      "company_login_email",
      { p_company_name: name }
    );

    if (emailError || !email)
      return respond({ error: emailError?.message || "تعذر تجهيز الحساب" }, 400);

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { company_name: name }
    });

    if (error)
      return respond({ error: error.message }, 400);

    return respond({
      success: true,
      message: "تم إنشاء حساب الشركة",
      user_id: data.user.id
    });

  } catch (e) {
    return respond({
      error: e instanceof Error ? e.message : "حدث خطأ غير متوقع"
    }, 500);
  }
});