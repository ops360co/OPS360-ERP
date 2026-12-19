const SUPABASE_URL = "https://vaggfdjaawhlckasekct.supabase.co";
const SUPABASE_KEY = "sb_publishable_GoT0mkeSzer9Mi7RL13O-A_85vfGB2_";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const $ = id => document.getElementById(id);
let currentUser = null;
let companies = [];
let companyId = null;
let currentRole = null;
let activeTab = "dashboard";
let opsTransferHistoryRowsV1 = [];
let editingId = null;

const tables = {
  accounts: {title:"دليل الحسابات", fields:[["code","كود الحساب"],["name","اسم الحساب"],["account_type","نوع الحساب","select",["asset","liability","equity","revenue","expense"]],["nature","طبيعة الحساب","select",["debit","credit"]]]},
  parties: {title:"العملاء والموردون", fields:[["code","الكود"],["name","الاسم"],["party_type","نوع الطرف","select",["customer","supplier","both"]],["phone","الهاتف"],["email","البريد الإلكتروني"],["tax_number","الرقم الضريبي"],["address","العنوان"]]},
  items: {title:"الأصناف", fields:[["code","كود الصنف"],["name","اسم الصنف"],["barcode","الباركود"],["purchase_price","سعر الشراء","number"],["sale_price","سعر البيع","number"],["minimum_quantity","حد إعادة الطلب","number"]]},
  warehouses: {title:"المخازن", fields:[["code","كود المخزن"],["name","اسم المخزن"],["address","العنوان"]]},
  documents: {title:"الفواتير والمستندات", fields:[["document_type","نوع المستند","select",["sale","purchase","sales_return","purchase_return","receipt","payment"]],["document_number","رقم المستند"],["document_date","التاريخ","date"],["subtotal","الإجمالي قبل الخصم","number"],["discount","الخصم","number"],["tax","الضريبة","number"],["total","الإجمالي","number"],["notes","ملاحظات"]]},
  journal_entries: {title:"قيود اليومية", fields:[["entry_number","رقم القيد"],["entry_date","التاريخ","date"],["description","البيان"]]},
  stock_movements: {title:"حركة المخزون", fields:[["movement_type","نوع الحركة","select",["opening","purchase","sale","purchase_return","sales_return","transfer_in","transfer_out","adjustment"]],["movement_date","التاريخ","date"],["quantity_in","وارد","number"],["quantity_out","منصرف","number"],["unit_cost","تكلفة الوحدة","number"],["notes","ملاحظات"]]}
};

function toast(msg){$("toast").textContent=msg;$("toast").style.display="block";setTimeout(()=>$("toast").style.display="none",3000)}
function showLogin(){ $("login").classList.remove("hidden");$("app").classList.add("hidden"); }
function showApp(){ $("login").classList.add("hidden");$("app").classList.remove("hidden");$("userEmail").textContent=currentUser.user_metadata?.company_name || "الشركة"; }

async function signIn(){
  const companyName = $("companyName").value.trim();
  const password = $("password").value;

  if(!companyName || !password){
    $("loginMsg").textContent = "اكتب اسم الشركة وكلمة المرور";
    return;
  }

  $("loginMsg").textContent = "جارٍ تسجيل الدخول...";

  const {data: loginEmail, error: emailError} =
    await db.rpc("company_login_email", {
      p_company_name: companyName
    });

  if(emailError || !loginEmail){
    $("loginMsg").textContent =
      emailError?.message || "اسم الشركة غير صحيح";
    return;
  }

  const {data, error} = await db.auth.signInWithPassword({
    email: loginEmail,
    password
  });

  if(error){
    $("loginMsg").textContent = "تعذر تسجيل الدخول: " + error.message;
    return;
  }

  currentUser = data.user;
  await loadCompanies();
}

async function refreshCompanyAccountOptions(){
  const select=$("companyAccountSelect");
  if(!select)return;

  const {data,error}=await db.rpc("list_login_companies");
  if(error){
    toast("تعذر تحميل أسماء الشركات: "+error.message);
    return;
  }

  select.innerHTML='<option value="">اختر الشركة</option>';
  (data||[]).forEach(c=>{
    const option=document.createElement("option");
    option.value=c.company_name;
    option.textContent=c.company_name;
    select.appendChild(option);
  });
}

function openCompanyPassword(name){
  $("selectedCompanyName").textContent=name;
  $("companyPassword").value="";
  $("companyPasswordModal").style.display="flex";
  $("companyPassword").focus();
}

function closeCompanyPassword(){
  $("companyPasswordModal").style.display="none";
  $("companyPassword").value="";
}

async function confirmCompanyAccountSwitch(){
  const name=$("companyAccountSelect").value;
  const password=$("companyPassword").value;

  if(!name||!password)return toast("اكتب كلمة المرور");

  const btn=$("confirmCompanyPassword");
  btn.disabled=true;
  btn.textContent="جارٍ الدخول...";

  try{
    const {data:email,error:emailError}=await db.rpc(
      "company_login_email",{p_company_name:name}
    );

    if(emailError||!email){
      toast(emailError?.message||"تعذر العثور على الشركة");
      return;
    }

    const {data,error}=await db.auth.signInWithPassword({
      email,password
    });

    if(error){
      toast("تعذر الدخول: "+error.message);
      return;
    }

    currentUser=data.user;
    companyId=null;
    currentRole=null;
    companies=[];

    closeCompanyPassword();
    await loadCompanies();

    const target=companies.find(c=>c.name===name);
    if(!target){
      toast("الحساب لا يملك ارتباطاً بهذه الشركة");
      return;
    }

    const opened=await switchCompany(target.id);
    if(!opened)return;

    $("companyAccountSelect").value="";
    activeTab="dashboard";
    render();
    toast("تم الدخول إلى "+name+" بنجاح");
  }finally{
    btn.disabled=false;
    btn.textContent="دخول";
  }
}
async function signUp(){
  const companyName = $("companyName").value.trim();
  const password = $("password").value;

  if(!companyName || !password){
    $("loginMsg").textContent = "اكتب اسم الشركة وكلمة المرور";
    return;
  }

  if(password.length < 6){
    $("loginMsg").textContent = "كلمة المرور يجب ألا تقل عن 6 أحرف";
    return;
  }

  $("loginMsg").textContent = "جارٍ إنشاء حساب الشركة...";

  const {data: loginEmail, error: emailError} =
    await db.rpc("company_login_email", {
      p_company_name: companyName
    });

  if(emailError || !loginEmail){
    $("loginMsg").textContent =
      emailError?.message || "تعذر تجهيز حساب الشركة";
    return;
  }

  const {data: result, error} = await db.functions.invoke(
    "company-signup",
    { body: { company_name: companyName, password } }
  );

  if(error || result?.error){
    let detail = result?.error || error?.message || "Unknown error";

    if(error?.context && typeof error.context.clone === "function"){
      try {
        const responseText = await error.context.clone().text();
        if(responseText) detail += " | تفاصيل الخادم: " + responseText;
      } catch (diagnosticError) {
        console.error("Could not read signup error response", diagnosticError);
      }
    }

    console.error("Company signup failed:", detail);
    $("loginMsg").textContent = "تعذر إنشاء الحساب: " + detail;
    return;
  }

  $("loginMsg").textContent = "تم إنشاء الحساب، جارٍ تسجيل الدخول...";

  const {data, error: loginError} = await db.auth.signInWithPassword({
    email: loginEmail,
    password
  });

  if(loginError){
    $("loginMsg").textContent =
      "تم إنشاء الحساب لكن تعذر الدخول: " + loginError.message;
    return;
  }

  currentUser = data.user;
  await loadCompanies();
}
async function loadCompanies(){
  const previousCompanyId=companyId;
  const {data,error}=await db.from("companies").select("id,name").order("name");
  if(error){toast(error.message);return}
  companies=data||[];
  await refreshCompanyAccountOptions();
  showApp();
  companyId=companies.some(c=>c.id===previousCompanyId)?previousCompanyId:(companies[0]?.id||null);
  if(companyId){
    currentRole=await refreshCurrentCompanyRole(companyId);
    if(!currentRole)companyId=null;
  }else{
    currentRole=null;
  }
  render();
}

async function refreshCurrentCompanyRole(targetCompanyId=companyId){
  if(!currentUser||!targetCompanyId)return null;
  const {data,error}=await db.from("company_members")
    .select("role")
    .eq("company_id",targetCompanyId)
    .eq("user_id",currentUser.id)
    .maybeSingle();
  if(error){
    toast("تعذر التحقق من صلاحية الشركة: "+error.message);
    return null;
  }
  const role=data?.role||null;
  if(!role)toast("ليس لديك صلاحية الوصول إلى هذه الشركة");
  return role;
}

async function switchCompany(nextCompanyId){
  if(!nextCompanyId)return false;
  const previousCompanyId=companyId;
  const role=await refreshCurrentCompanyRole(nextCompanyId);
  if(!role){
    return false;
  }
  companyId=nextCompanyId;
  currentRole=role;
  activeTab="dashboard";
  render();
  return true;
}
function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

async function createCompany(){
  const name=prompt("اكتب اسم الشركة الجديدة");
  if(!name?.trim())return;
  const {data,error}=await db.rpc("create_company",{p_name:name.trim()});
  if(error)return toast(error.message);
  await loadCompanies();
  if(!(await switchCompany(data)))return;
  toast("تم إنشاء الشركة");
}
function render(){
  if(!companyId){
    $("pageTitle").textContent="الشركات";
    $("content").innerHTML=`<div class="panel"><h2>مرحباً بك في OPS 360</h2><p>ابدأ بإضافة شركتك الأولى.</p><button id="firstCompany">إضافة شركة</button></div>`;
    $("firstCompany").onclick=createCompany;return;
  }
  if(activeTab==="dashboard"){dashboard();return}
  if(activeTab==="companies"){companiesPage();return}
  const cfg=tables[activeTab];
  $("pageTitle").textContent=cfg.title;
  $("content").innerHTML=`<div class="page-head"><div><h2>${cfg.title}</h2><p class="muted">بيانات الشركة الحالية فقط</p></div><button id="addRecord">＋ إضافة جديد</button></div><div class="toolbar"><input id="search" placeholder="بحث في السجلات..."></div><div class="panel"><div id="tableWrap">جارٍ تحميل البيانات...</div></div>`;
  $("addRecord").onclick=()=>openForm(activeTab);
if(activeTab==="warehouses"){
  const transferButton=document.createElement("button");
  transferButton.type="button";
  transferButton.id="opsOpenTransferV2";
  transferButton.className="ops-primary";
  transferButton.textContent="⇄ تحويل بين المخازن";
  transferButton.onclick=opsTransferOpenV2;

  const historyButton=document.createElement("button");
  historyButton.type="button";
  historyButton.id="opsTransferHistoryButtonV1";
  historyButton.className="ops-secondary";
  historyButton.textContent="سجل التحويلات";
  historyButton.onclick=opsTransferHistoryOpenV1;
  $("addRecord").parentElement.appendChild(historyButton);
  $("addRecord").parentElement.appendChild(transferButton);
}
  $("search").oninput=()=>loadTable(activeTab,$("search").value);
  loadTable(activeTab);
}
function dashboard(){
  $("pageTitle").textContent="لوحة التحكم";
  $("content").innerHTML=`<div class="page-head"><div><h2>مرحباً بك في OPS 360</h2><p class="muted">نظرة عامة على إدارة شركتك</p></div><button onclick="activeTab='companies';render()">إدارة الشركات</button></div><div class="cards"><div class="stat"><small>الشركات المتاحة</small><strong>${companies.length}</strong></div><div class="stat"><small>الشركة النشطة</small><strong style="font-size:19px">${escapeHtml(companies.find(c=>c.id===companyId)?.name||"—")}</strong></div><div class="stat"><small>النظام</small><strong style="font-size:19px">متصل</strong></div><div class="stat"><small>العملة</small><strong>EGP</strong></div></div><div class="panel"><h3>الوصول السريع</h3><p class="muted">اختر أحد أقسام البرنامج من القائمة الجانبية.</p><p>الحسابات • الأطراف • الأصناف • المخازن • الفواتير • القيود اليومية • حركة المخزون</p></div>`;
}
function companiesPage(){
  $("pageTitle").textContent="الشركات";
  $("content").innerHTML=`<div class="page-head"><div><h2>إدارة الشركات</h2><p class="muted">اختيار الشركة أو إضافة شركة جديدة</p></div><button id="addCompany">＋ إضافة شركة</button></div><div class="panel"><table><thead><tr><th>اسم الشركة</th><th>الإجراء</th></tr></thead><tbody>${companies.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td><button data-company="${c.id}">فتح الشركة</button></td></tr>`).join("")}</tbody></table></div>`;
  $("addCompany").onclick=createCompany;
  document.querySelectorAll("[data-company]").forEach(b=>b.onclick=()=>switchCompany(b.dataset.company));
}
async function loadTable(table,search=""){
  const {data,error}=await db.from(table).select("*").eq("company_id",companyId).order("created_at",{ascending:false}).limit(500);
  if(error){$("tableWrap").textContent=error.message;return}
  const cfg=tables[table];
  const rows=(data||[]).filter(r=>!search||Object.values(r).some(v=>String(v??"").toLowerCase().includes(search.toLowerCase())));
  const cols=cfg.fields.map(f=>f[0]);
  $("tableWrap").innerHTML=rows.length?`<table><thead><tr>${cols.map(c=>`<th>${cfg.fields.find(f=>f[0]===c)[1]}</th>`).join("")}<th>إجراءات</th></tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(c=>`<td>${escapeHtml(r[c])}</td>`).join("")}<td><button data-edit="${r.id}">تعديل</button> <button class="secondary" data-del="${r.id}">حذف</button></td></tr>`).join("")}</tbody></table>`:"لا توجد سجلات حتى الآن";
  document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>openForm(table,rows.find(r=>r.id===b.dataset.edit)));
  document.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>deleteRecord(table,b.dataset.del));
}
function openForm(table,row=null){
  editingId=row?.id||null;
  const cfg=tables[table];
  $("modalTitle").textContent=(row?"تعديل ":"إضافة ")+cfg.title;
  $("modalFields").innerHTML=cfg.fields.map(f=>{
    const val=row?.[f[0]]??"";
    if(f[2]==="select")return `<label>${f[1]}<select name="${f[0]}">${f[3].map(v=>`<option ${v===val?"selected":""} value="${v}">${v}</option>`).join("")}</select></label>`;
    if(table==="warehouses" && f[0]==="code")return `<label>كود المخزن (تلقائي)<input name="code" type="text" value="${escapeHtml(val)}" readonly placeholder="يتم توليده عند الحفظ"></label>`;
    return `<label>${f[1]}<input name="${f[0]}" type="${f[2]||"text"}" value="${escapeHtml(val)}"></label>`;
  }).join("");
    if (table === "warehouses") {
      const codeInput = $("modalFields").querySelector('[name="code"]');
      if (codeInput) {
        codeInput.readOnly = true;
        codeInput.placeholder = "يُنشأ تلقائياً عند الحفظ";
        if (!row) codeInput.value = "";
      }
    }

  $("modal").classList.remove("hidden");
  $("saveBtn").onclick=()=>saveRecord(table);
}
async function saveRecord(table){
  const cfg=tables[table],record={company_id:companyId};
  cfg.fields.forEach(f=>{const el=$(`modalFields`).querySelector(`[name="${f[0]}"]`);if(table==="warehouses" && f[0]==="code" && !editingId)return;record[f[0]]=el.value;if(f[2]==="number")record[f[0]]=Number(el.value||0)});
  let q=editingId?db.from(table).update(record).eq("id",editingId).eq("company_id",companyId):db.from(table).insert(record);
  const {error}=await q;
  if(error)return toast(error.message);
  $("modal").classList.add("hidden");toast("تم الحفظ بنجاح");loadTable(table,$("search")?.value||"");
}
async function deleteRecord(table,id){
  if(!confirm("هل تريد حذف هذا السجل؟"))return;
  const {error}=await db.from(table).delete().eq("id",id).eq("company_id",companyId);
  if(error)return toast(error.message);
  toast("تم الحذف");loadTable(table,$("search")?.value||"");
}

$("loginBtn").type="button"; $("loginBtn").onclick=(e)=>{e.preventDefault();signIn();};
$("signupBtn").type="button"; $("signupBtn").onclick=(e)=>{e.preventDefault();signUp();};
$("companyAccountSelect").onchange=e=>{
  if(e.target.value)openCompanyPassword(e.target.value);
};
$("confirmCompanyPassword").onclick=confirmCompanyAccountSwitch;
$("cancelCompanyPassword").onclick=closeCompanyPassword;
$("companyPassword").onkeydown=e=>{
  if(e.key==="Enter")confirmCompanyAccountSwitch();
};$("logoutBtn").onclick=async()=>{await db.auth.signOut();currentUser=null;companyId=null;currentRole=null;companies=[];showLogin()};
$("cancelBtn").onclick=()=>$("modal").classList.add("hidden");
document.querySelectorAll("#nav button").forEach(b=>b.onclick=()=>{
  document.querySelectorAll("#nav button").forEach(x=>x.classList.remove("active"));
  b.classList.add("active");activeTab=b.dataset.tab;render();
});
db.auth.getSession().then(async({data})=>{
  if(data.session){currentUser=data.session.user;await loadCompanies()}else showLogin();
});


// تحميل أسماء الشركات لقائمة شاشة الدخول
async function refreshLoginCompanies(){
  const list = document.getElementById("companyOptions");
  if(!list) return;

  const previous = document.getElementById("companyName")?.value || "";

  const {data, error} = await db.rpc("list_login_companies");

  if(error){
    console.error("تعذر تحميل الشركات:", error.message);
    return;
  }

  list.replaceChildren();

  (data || []).forEach(company => {
    const option = document.createElement("option");
    option.value = company.company_name;
    list.appendChild(option);
  });

  const input = document.getElementById("companyName");
  if(input && previous) input.value = previous;
}

// ربط زري شاشة الدخول
function bindLoginActions(){
  const loginButton = document.getElementById("loginBtn");
  const signupButton = document.getElementById("signupBtn");

  if(loginButton){
    loginButton.type = "button";
    loginButton.onclick = (event) => {
      event.preventDefault();
      signIn();
    };
  }

  if(signupButton){
    signupButton.type = "button";
    signupButton.onclick = (event) => {
      event.preventDefault();
      signUp();
    };
  }

  refreshLoginCompanies();
}

if(document.readyState === "loading"){
  document.addEventListener("DOMContentLoaded", bindLoginActions, {once:true});
}else{
  bindLoginActions();
}
// OPS360 - ضمان ظهور أزرار الدخول والتسجيل
function ensureLoginButtonsVisible(){
    ["loginBtn", "signupBtn"].forEach(id => {
        const button = document.getElementById(id);
        if(!button) return;

        button.hidden = false;
        button.removeAttribute("hidden");
        button.classList.remove("hidden", "d-none", "invisible");
        button.style.setProperty("display", "inline-flex", "important");
        button.style.setProperty("visibility", "visible", "important");
        button.style.setProperty("opacity", "1", "important");
        button.type = "button";
    });
}

if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", ensureLoginButtonsVisible);
}else{
    ensureLoginButtonsVisible();
}


// ================= OPS360-PRO-INVOICES-V1 =================

const opsMoney = n => Number(n || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

const opsToday = () => new Date().toISOString().slice(0,10);

const opsOptions = (rows, label, selected="") =>
    rows.map(r => `<option value="${r.id}" ${r.id===selected?"selected":""}>${escapeHtml(r[label])}</option>`).join("");

let opsItems = [];
let opsParties = [];
let opsWarehouses = [];
let opsAccounts = [];
let opsDocLines = [];

async function opsLoadLists() {
    const results = await Promise.all([
        db.from("items").select("*").eq("company_id",companyId).eq("is_active",true).order("name"),
        db.from("parties").select("*").eq("company_id",companyId).eq("is_active",true).order("name"),
        db.from("warehouses").select("*").eq("company_id",companyId).eq("is_active",true).order("name"),
        db.from("accounts").select("*").eq("company_id",companyId).eq("is_active",true).order("code")
    ]);

    for (const r of results) {
        if (r.error) throw new Error(r.error.message);
    }

    opsItems = results[0].data || [];
    opsParties = results[1].data || [];
    opsWarehouses = results[2].data || [];
    opsAccounts = results[3].data || [];
}

const opsStyles = `
.ops-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:22px}
.ops-actions{display:flex;gap:8px;flex-wrap:wrap}
.ops-card{background:white;border:1px solid #e7edf5;border-radius:15px;padding:20px;margin-bottom:16px;box-shadow:0 5px 20px #18385c08}
.ops-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px}
.ops-field{display:flex;flex-direction:column;gap:7px;min-width:0}
.ops-field label{font-size:12px;font-weight:bold;color:#53657d}
.ops-field input,.ops-field select,.ops-field textarea{width:100%;margin:0;min-height:42px}
.ops-table{width:100%;border-collapse:collapse;min-width:750px}
.ops-table th{background:#f1f5fa;color:#334c6b;white-space:nowrap}
.ops-table td,.ops-table th{padding:11px 9px;border-bottom:1px solid #e9eef5;text-align:right}
.ops-table input,.ops-table select{margin:0;min-width:80px;padding:8px}
.ops-scroll{overflow:auto}
.ops-total{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ops-total div{background:#f4f7fb;border-radius:11px;padding:15px}
.ops-total small{display:block;color:#718096;margin-bottom:7px}
.ops-total strong{font-size:19px;color:#173c68}
.ops-primary{background:#1769d2!important;color:white!important}
.ops-muted{color:#78889d;font-size:12px}
.ops-tree{list-style:none;padding-right:20px;margin:0}
.ops-tree li{padding:9px 8px;border-right:1px solid #d7e1ee;margin:5px 0}
.ops-tree-row{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.ops-code{color:#1769d2;font-weight:bold;direction:ltr;display:inline-block}
.ops-pill{font-size:11px;padding:4px 9px;border-radius:20px;background:#eaf2fc;color:#245b96}
.ops-print-title{display:none}
@media(max-width:900px){.ops-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:550px){.ops-grid,.ops-total{grid-template-columns:1fr}}
@media print{
 body *{visibility:hidden!important}
 #opsPrintArea,#opsPrintArea *{visibility:visible!important}
 #opsPrintArea{position:absolute;inset:0;width:100%;padding:20px;background:white}
 .ops-no-print{display:none!important}
 .ops-print-title{display:block}
}
`;

if (!document.getElementById("ops360ProStyles")) {
    const style = document.createElement("style");
    style.id = "ops360ProStyles";
    style.textContent = opsStyles;
    document.head.appendChild(style);
}

function opsPageHead(title, description, buttonText, buttonId) {
    return `
    <div class="ops-head">
      <div><h2>${title}</h2><p class="muted">${description}</p></div>
      <div class="ops-actions">
        <button id="${buttonId}" class="ops-primary">＋ ${buttonText}</button>
      </div>
    </div>`;
}

// ---------- الفواتير ----------

async function opsDocumentsPage() {
    $("pageTitle").textContent = "الفواتير والمبيعات والمشتريات";
    $("content").innerHTML = `
      ${opsPageHead("إدارة الفواتير","إدارة فواتير البيع والشراء وتفاصيل الأصناف","فاتورة جديدة","opsNewDoc")}
      <div class="ops-card">
        <div class="ops-grid">
          <div class="ops-field"><label>نوع الفاتورة</label>
            <select id="opsDocFilter">
              <option value="">كل الفواتير</option>
              <option value="sale">مبيعات</option>
              <option value="purchase">مشتريات</option>
              <option value="sales_return">مردودات مبيعات</option>
              <option value="purchase_return">مردودات مشتريات</option>
            </select>
          </div>
          <div class="ops-field"><label>بحث</label><input id="opsDocSearch" placeholder="رقم الفاتورة أو البيان"></div>
          <div class="ops-field"><label>من تاريخ</label><input id="opsDateFrom" type="date"></div>
          <div class="ops-field"><label>إلى تاريخ</label><input id="opsDateTo" type="date"></div>
        </div>
      </div>
      <div class="ops-card"><div id="opsDocumentsTable">جارٍ تحميل الفواتير...</div></div>
      <div id="opsDocumentForm"></div>
    `;

    $("opsNewDoc").onclick = () => opsDocumentForm();
    ["opsDocFilter","opsDocSearch","opsDateFrom","opsDateTo"].forEach(id => {
        $(id).oninput = opsLoadDocuments;
    });
    await opsLoadDocuments();
}

async function opsLoadDocuments() {
    const {data,error} = await db.from("documents")
      .select("*").eq("company_id",companyId)
      .order("created_at",{ascending:false}).limit(500);

    if(error) {
        $("opsDocumentsTable").textContent = error.message;
        return;
    }

    let rows = data || [];
    const type = $("opsDocFilter")?.value || "";
    const search = ($("opsDocSearch")?.value || "").toLowerCase();
    const from = $("opsDateFrom")?.value || "";
    const to = $("opsDateTo")?.value || "";

    rows = rows.filter(r =>
      (!type || r.document_type===type) &&
      (!search || `${r.document_number} ${r.notes||""}`.toLowerCase().includes(search)) &&
      (!from || r.document_date>=from) &&
      (!to || r.document_date<=to)
    );

    $("opsDocumentsTable").innerHTML = rows.length ? `
      <div class="ops-scroll"><table class="ops-table">
      <thead><tr><th>رقم الفاتورة</th><th>النوع</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
      <tbody>${rows.map(r=>`
        <tr>
          <td><b>${escapeHtml(r.document_number)}</b></td>
          <td>${opsDocTypeLabel(r.document_type)}</td>
          <td>${escapeHtml(r.document_date)}</td>
          <td>${opsMoney(r.total)} ج.م</td>
          <td><span class="ops-pill">${escapeHtml(r.status)}</span></td>
          <td class="ops-actions">
            <button data-op-doc-view="${r.id}">عرض</button>
            ${r.status==="draft" ? `
              <button data-op-doc-post="${r.id}" class="ops-primary">ترحيل</button>
              <button data-op-doc-edit="${r.id}" class="secondary">تعديل</button>
              <button data-op-doc-del="${r.id}" class="secondary">حذف</button>
            ` : ""}
          </td>
        </tr>`).join("")}</tbody></table></div>
    ` : `<p class="ops-muted">لا توجد فواتير مسجلة.</p>`;

    document.querySelectorAll("[data-op-doc-view]").forEach(b =>
      b.onclick=()=>opsDocumentView(b.dataset.opDocView));
    document.querySelectorAll("[data-op-doc-edit]").forEach(b =>
      b.onclick=()=>opsDocumentForm(b.dataset.opDocEdit));
    document.querySelectorAll("[data-op-doc-del]").forEach(b =>
      b.onclick=()=>opsDeleteDocument(b.dataset.opDocDel));
    document.querySelectorAll("[data-op-doc-post]").forEach(b =>
      b.onclick=()=>opsPostDocument(b.dataset.opDocPost));
}


// ترحيل الفاتورة محاسبياً ومخزنياً
async function opsPostDocument(id) {
    if (!confirm("هل تريد ترحيل الفاتورة؟ لن يمكن تعديلها أو حذفها بعد الترحيل.")) return;

    try {
        const { data, error } = await db.from("documents")
            .update({ status: "posted" })
            .eq("id", id)
            .eq("company_id", companyId)
            .eq("status", "draft")
            .select("id")
            .maybeSingle();

        if (error) throw new Error(error.message);
        if (!data) throw new Error("الفاتورة غير موجودة أو ليست مسودة.");

        toast("تم ترحيل الفاتورة وتسجيل القيد وحركة المخزون.");
        await opsLoadDocuments();

    } catch (e) {
        toast("تعذر ترحيل الفاتورة: " + e.message);
    }
}

async function opsNextNumber(table, field, prefix, typeField, type) {
    let q = db.from(table).select(field).eq("company_id",companyId);
    if(typeField) q=q.eq(typeField,type);
    const {data,error}=await q.order("created_at",{ascending:false}).limit(500);
    if(error) throw new Error(error.message);

    let max=0;
    (data||[]).forEach(r=>{
      const m=String(r[field]||"").match(/(\d+)$/);
      if(m) max=Math.max(max,Number(m[1]));
    });
    return `${prefix}-${String(max+1).padStart(5,"0")}`;
}

function opsDocLineHTML(line={}) {
    const item = opsItems.find(x=>x.id===line.item_id);
    return `<tr class="ops-line">
      <td><select class="op-item">
        <option value="">اختر الصنف</option>
        ${opsOptions(opsItems,"name",line.item_id||"")}
      </select></td>
      <td><input class="op-qty" type="number" min="0.001" step="any" value="${line.quantity??1}"></td>
      <td><input class="op-price" type="number" min="0" step="any" value="${line.unit_price??(item?.sale_price||0)}"></td>
      <td><input class="op-discount" type="number" min="0" max="100" step="any" value="${line.discount??0}"></td>
      <td><input class="op-tax" type="number" min="0" max="100" step="any" value="${line.tax??0}"></td>
      <td class="op-line-total">0.00</td>
      <td><button type="button" class="secondary op-remove">×</button></td>
    </tr>`;
}

async function opsDocumentForm(id=null) {
    try {
      await opsLoadLists();
      let doc=null, lines=[];

      if(id) {
        const a=await db.from("documents").select("*").eq("id",id).eq("company_id",companyId).single();
        if(a.error) throw new Error(a.error.message);
        doc=a.data;
        const b=await db.from("document_lines").select("*").eq("document_id",id).eq("company_id",companyId);
        if(b.error) throw new Error(b.error.message);
        lines=b.data||[];
      }

      const type=doc?.document_type||"sale";
      $("opsDocumentForm").innerHTML=`
      <div class="ops-card" id="opsDocEditor">
        <div class="ops-head">
          <div><h2>${id?"تعديل الفاتورة":"إنشاء فاتورة جديدة"}</h2>
          <p class="muted">بيانات الفاتورة وتفاصيل الأصناف</p></div>
          <button id="opsCloseDoc" class="secondary">إغلاق</button>
        </div>
        <div class="ops-grid">
          <div class="ops-field"><label>نوع الفاتورة</label>
            <select id="opDocType" ${id?"disabled":""}>
              <option value="sale" ${type==="sale"?"selected":""}>فاتورة مبيعات</option>
              <option value="purchase" ${type==="purchase"?"selected":""}>فاتورة مشتريات</option>
              <option value="sales_return" ${type==="sales_return"?"selected":""}>مردودات مبيعات</option>
              <option value="purchase_return" ${type==="purchase_return"?"selected":""}>مردودات مشتريات</option>
            </select>
          </div>
          <div class="ops-field"><label>رقم الفاتورة</label>
            <input id="opDocNumber" value="${escapeHtml(doc?.document_number||"سيتم توليده تلقائياً")}" readonly>
          </div>
          <div class="ops-field"><label>تاريخ الفاتورة</label>
            <input id="opDocDate" type="date" value="${doc?.document_date||opsToday()}">
          </div>
          <div class="ops-field"><label>العميل / المورد</label>
            <select id="opDocParty"><option value="">بدون تحديد</option>${opsOptions(opsParties,"name",doc?.party_id||"")}</select>
          </div>
          <div class="ops-field"><label>المخزن</label>
            <select id="opDocWarehouse"><option value="">اختر المخزن</option>${opsOptions(opsWarehouses,"name",doc?.warehouse_id||"")}</select>
          </div>
          <div class="ops-field"><label>طريقة السداد</label>
  <select id="opDocPaymentMethod">
    <option value="cash" ${!doc || doc.payment_method==="cash" ? "selected" : ""}>نقدي</option>
    <option value="credit" ${doc?.payment_method==="credit" ? "selected" : ""}>آجل</option>
  </select>
  <input type="hidden" id="opDocStatus" value="${doc?.status||"draft"}">
</div>
        </div>
        <input type="hidden" id="opDocDiscount" value="0"><input type="hidden" id="opDocTax" value="0">
<h3 style="margin-top:25px">تفاصيل الأصناف</h3>
        <div class="ops-scroll">
          <table class="ops-table">
            <thead><tr><th>الصنف</th><th>الكمية</th><th>سعر الوحدة</th><th>خصم %</th><th>ضريبة %</th><th>الإجمالي</th><th></th></tr></thead>
            <tbody id="opDocLines">${(lines.length?lines:[{}]).map(opsDocLineHTML).join("")}</tbody>
          </table>
        </div>
        <div class="ops-actions" style="margin-top:12px">
          <button id="opAddLine" class="secondary">＋ إضافة صنف</button>
        </div>
        <div class="ops-total" style="margin-top:20px">
          <div><small>الإجمالي قبل الخصم</small><strong id="opSubtotal">0.00</strong></div>
          <div><small>إجمالي الخصومات</small><strong id="opDiscountTotal">0.00</strong></div>
          <div><small>صافي الفاتورة</small><strong id="opGrandTotal">0.00 ج.م</strong></div>
        </div>
        <div class="ops-field" style="margin-top:15px">
          <label>ملاحظات</label><textarea id="opDocNotes" rows="2">${escapeHtml(doc?.notes||"")}</textarea>
        </div>
        <div class="ops-actions" style="margin-top:18px">
          <button id="opSaveDoc" class="ops-primary">حفظ الفاتورة</button>
          <button id="opPrintDoc" class="secondary">طباعة</button>
        </div>
      </div>`;

      $("opsCloseDoc").onclick=()=>$("opsDocumentForm").innerHTML="";
      $("opAddLine").onclick=()=>{
        $("opDocLines").insertAdjacentHTML("beforeend",opsDocLineHTML());
        opsBindLines();
        opsCalcDoc();
      };
      $("opSaveDoc").onclick=()=>opsSaveDocument(id);
      $("opPrintDoc").onclick=()=>opsPrintDocument();
      opsBindLines();
      opsCalcDoc();
      $("opsDocumentForm").scrollIntoView({behavior:"smooth",block:"start"});
    } catch(e) { toast(e.message); }
}

function opsBindLines() {
    document.querySelectorAll("#opDocLines .ops-line").forEach(row=>{
      const itemSelect=row.querySelector(".op-item");
      itemSelect.onchange=()=>{
        const item=opsItems.find(x=>x.id===itemSelect.value);
        if(item) row.querySelector(".op-price").value =
          $("opDocType").value==="sale" ? item.sale_price : item.purchase_price;
        opsCalcDoc();
      };
      row.querySelectorAll("input").forEach(x=>x.oninput=opsCalcDoc);
      row.querySelector(".op-remove").onclick=()=>{
        row.remove();
        opsCalcDoc();
      };
    });
}

function opsCalcDoc() {
    let subtotal=0,discount=0,tax=0;
    document.querySelectorAll("#opDocLines .ops-line").forEach(row=>{
      const q=Number(row.querySelector(".op-qty").value||0);
      const p=Number(row.querySelector(".op-price").value||0);
      const d=Number(row.querySelector(".op-discount").value||0);
      const t=Number(row.querySelector(".op-tax").value||0);
      const gross=q*p, disc=gross*d/100, taxable=gross-disc, tx=taxable*t/100;
      const total=taxable+tx;
      subtotal+=gross; discount+=disc; tax+=tx;
      row.querySelector(".op-line-total").textContent=opsMoney(total);
    });
    const extraDiscount=Number($("opDocDiscount")?.value||0);
    const extraTax=Number($("opDocTax")?.value||0);
    $("opSubtotal").textContent=opsMoney(subtotal);
    $("opDiscountTotal").textContent=opsMoney(discount+extraDiscount);
    $("opGrandTotal").textContent=opsMoney(subtotal-discount-extraDiscount+tax+extraTax)+" ج.م";
}

async function opsSaveDocument(id) {
    try {
        const lines = [];

        document.querySelectorAll("#opDocLines .ops-line").forEach(row => {
            const itemId = row.querySelector(".op-item").value;
            if (!itemId) return;

            const quantity = Number(row.querySelector(".op-qty").value || 0);
            const price = Number(row.querySelector(".op-price").value || 0);
            const discountPercent = Number(row.querySelector(".op-discount").value || 0);
            const taxPercent = Number(row.querySelector(".op-tax").value || 0);

            const gross = quantity * price;
            const discount = gross * discountPercent / 100;
            const tax = (gross - discount) * taxPercent / 100;

            lines.push({
                company_id: companyId,
                item_id: itemId,
                quantity,
                unit_price: price,
                discount,
                tax,
                line_total: gross - discount + tax
            });
        });

        if (!lines.length) throw new Error("أضف صنفاً واحداً على الأقل.");

        if (lines.some(x =>
            x.quantity <= 0 || x.unit_price < 0 ||
            !Number.isFinite(x.quantity) ||
            !Number.isFinite(x.unit_price)
        )) {
            throw new Error("راجع الكميات والأسعار.");
        }

        const subtotal = lines.reduce((s, x) => s + x.quantity * x.unit_price, 0);
        const lineDiscount = lines.reduce((s, x) => s + x.discount, 0);
        const lineTax = lines.reduce((s, x) => s + x.tax, 0);

        const discount = lineDiscount + Number($("opDocDiscount").value || 0);
        const tax = lineTax + Number($("opDocTax").value || 0);
        const total = subtotal - discount + tax;

        if (total <= 0) throw new Error("إجمالي الفاتورة غير صحيح.");

        const type = $("opDocType").value;
        const paymentMethod = $("opDocPaymentMethod").value;

        let number = $("opDocNumber").value;

        if (!id || number === "سيتم توليده تلقائياً") {
            number = await opsNextNumber(
                "documents",
                "document_number",
                opsDocPrefix(type),
                "document_type",
                type
            );
        }

        const record = {
            company_id: companyId,
            document_type: type,
            document_number: number,
            document_date: $("opDocDate").value,
            party_id: $("opDocParty").value || null,
            warehouse_id: $("opDocWarehouse").value || null,
            subtotal,
            discount,
            tax,
            total,
            notes: $("opDocNotes").value,
            payment_method: paymentMethod,
            status: "draft",
            created_by: currentUser?.id || null
        };

        let docId = id;

        if (id) {
            const {error} = await db.from("documents")
                .update(record)
                .eq("id", id)
                .eq("company_id", companyId)
                .eq("status", "draft");

            if (error) throw new Error(error.message);

            const del = await db.from("document_lines")
                .delete()
                .eq("document_id", id)
                .eq("company_id", companyId);

            if (del.error) throw new Error(del.error.message);

        } else {
            const {data, error} = await db.from("documents")
                .insert(record)
                .select("id")
                .single();

            if (error) throw new Error(error.message);
            docId = data.id;
        }

        const saved = await db.from("document_lines")
            .insert(lines.map(x => ({...x, document_id:docId})));

        if (saved.error) {
            if (!id) {
                await db.from("documents")
                    .delete()
                    .eq("id", docId)
                    .eq("company_id", companyId);
            }
            throw new Error(saved.error.message);
        }

        // الترحيل بعد حفظ جميع التفاصيل
        const {data: posted, error: postError} = await db.from("documents")
            .update({status:"posted"})
            .eq("id", docId)
            .eq("company_id", companyId)
            .eq("status", "draft")
            .select("id")
            .maybeSingle();

        if (postError || !posted) {
            const reason = postError?.message || "لم يتم تأكيد ترحيل الفاتورة.";

            toast("تم حفظ الفاتورة كمسودة، لكن تعذر ترحيلها: " + reason);

            $("opsDocumentForm").innerHTML = "";
            await opsLoadDocuments();
            return;
        }

        toast("تم حفظ الفاتورة وترحيلها محاسبياً ومخزنياً.");
        $("opsDocumentForm").innerHTML = "";
        await opsLoadDocuments();

    } catch(e) {
        toast("تعذر حفظ الفاتورة: " + e.message);
    }
}

async function opsDeleteDocument(id) {
    if(!confirm("هل تريد حذف الفاتورة وتفاصيلها؟")) return;
    const d=await db.from("document_lines").delete().eq("document_id",id).eq("company_id",companyId);
    if(d.error) return toast(d.error.message);
    const r=await db.from("documents").delete().eq("id",id).eq("company_id",companyId);
    if(r.error) return toast(r.error.message);
    toast("تم حذف الفاتورة");
    opsLoadDocuments();
}

async function opsDocumentView(id) {
    const {data:d,error}=await db.from("documents").select("*").eq("id",id).eq("company_id",companyId).single();
    if(error) return toast(error.message);
    const {data:l,error:le}=await db.from("document_lines").select("*").eq("document_id",id).eq("company_id",companyId);
    if(le) return toast(le.message);

    const party=opsParties.find(p=>p.id===d.party_id);
    const warehouse=opsWarehouses.find(w=>w.id===d.warehouse_id);
    const body=(l||[]).map(x=>{
      const item=opsItems.find(i=>i.id===x.item_id);
      return `<tr><td>${escapeHtml(item?.name||"صنف")}</td><td>${x.quantity}</td><td>${opsMoney(x.unit_price)}</td><td>${opsMoney(x.discount)}</td><td>${opsMoney(x.tax)}</td><td>${opsMoney(x.line_total)}</td></tr>`;
    }).join("");

    $("opsDocumentForm").innerHTML=`
      <div class="ops-card" id="opsPrintArea">
        <div class="ops-print-title"><h1>OPS 360</h1><h2>فاتورة ${opsDocTypeLabel(d.document_type)}</h2></div>
        <div class="ops-head"><div><h2>فاتورة ${opsDocTypeLabel(d.document_type)}</h2><p>رقم: ${escapeHtml(d.document_number)}</p></div><b>${escapeHtml(d.document_date)}</b></div>
        <p>الطرف: ${escapeHtml(party?.name||"—")}　 المخزن: ${escapeHtml(warehouse?.name||"—")}</p>
        <div class="ops-scroll"><table class="ops-table"><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الخصم</th><th>الضريبة</th><th>الإجمالي</th></tr></thead><tbody>${body}</tbody></table></div>
        <div class="ops-total" style="margin-top:20px">
          <div><small>قبل الخصم</small><strong>${opsMoney(d.subtotal)}</strong></div>
          <div><small>الخصم</small><strong>${opsMoney(d.discount)}</strong></div>
          <div><small>الصافي</small><strong>${opsMoney(d.total)} ج.م</strong></div>
        </div>
        <p>ملاحظات: ${escapeHtml(d.notes||"—")}</p>
        <div class="ops-actions ops-no-print" style="margin-top:18px">
          <button onclick="window.print()">طباعة الفاتورة</button>
          <button class="secondary" id="opsBackDocs">رجوع</button>
        </div>
      </div>`;
    $("opsBackDocs").onclick=()=>$("opsDocumentForm").innerHTML="";
    $("opsDocumentForm").scrollIntoView({behavior:"smooth"});
}

function opsPrintDocument() {
    const form=$("opsDocEditor");
    if(!form) return;
    window.print();
}

// ---------- سندات القبض والصرف ----------

async function opsVouchersPage() {
    $("pageTitle").textContent="سندات القبض والصرف";
    $("content").innerHTML=`
      ${opsPageHead("سندات القبض والصرف","إدارة حركة النقدية وسندات الأطراف","سند جديد","opsNewVoucher")}
      <div class="ops-card">
        <div class="ops-grid">
          <div class="ops-field"><label>نوع السند</label>
            <select id="opsVoucherFilter"><option value="">الكل</option><option value="receipt">قبض</option><option value="payment">صرف</option></select>
          </div>
          <div class="ops-field"><label>بحث</label><input id="opsVoucherSearch" placeholder="رقم السند أو البيان"></div>
        </div>
      </div>
      <div class="ops-card"><div id="opsVoucherTable">جارٍ التحميل...</div></div>
      <div id="opsVoucherForm"></div>
    `;
    $("opsNewVoucher").onclick=()=>opsVoucherForm();
    $("opsVoucherFilter").onchange=opsLoadVouchers;
    $("opsVoucherSearch").oninput=opsLoadVouchers;
    await opsLoadLists();
    await opsLoadVouchers();
}

async function opsLoadVouchers() {
    const {data,error}=await db.from("vouchers").select("*")
      .eq("company_id",companyId).order("created_at",{ascending:false}).limit(500);
    if(error) return $("opsVoucherTable").textContent=error.message;

    let rows=data||[];
    const type=$("opsVoucherFilter")?.value||"";
    const search=($("opsVoucherSearch")?.value||"").toLowerCase();
    rows=rows.filter(r=>(!type||r.voucher_type===type) &&
      (!search||`${r.voucher_number} ${r.description||""}`.toLowerCase().includes(search)));

    $("opsVoucherTable").innerHTML=rows.length?`
      <div class="ops-scroll"><table class="ops-table">
      <thead><tr><th>رقم السند</th><th>النوع</th><th>التاريخ</th><th>الطرف</th><th>المبلغ</th><th>الحالة</th><th>إجراء</th></tr></thead>
      <tbody>${rows.map(r=>`
        <tr><td>${escapeHtml(r.voucher_number)}</td>
        <td>${r.voucher_type==="receipt"?"قبض":"صرف"}</td>
        <td>${escapeHtml(r.voucher_date)}</td>
        <td>${escapeHtml(opsParties.find(p=>p.id===r.party_id)?.name||"—")}</td>
        <td>${opsMoney(r.amount)} ج.م</td>
        <td>${escapeHtml(r.status)}</td>
        <td>
          <button data-op-voucher-print="${r.id}">عرض وطباعة</button>
          ${r.status==="draft" ? `
            <button class="ops-primary" data-op-voucher-post="${r.id}">ترحيل</button>
            <button class="secondary" data-op-voucher-del="${r.id}">حذف</button>
          ` : ""}
        </td></tr>`).join("")}</tbody></table></div>
    `:"لا توجد سندات مسجلة.";

    document.querySelectorAll("[data-op-voucher-print]").forEach(b=>b.onclick=()=>opsVoucherPrint(b.dataset.opVoucherPrint));
    document.querySelectorAll("[data-op-voucher-del]").forEach(b=>b.onclick=()=>opsDeleteVoucher(b.dataset.opVoucherDel));
    document.querySelectorAll("[data-op-voucher-post]").forEach(b=>b.onclick=()=>opsPostVoucher(b.dataset.opVoucherPost));
}

async function opsVoucherForm() {
    try {
        await opsLoadLists();

        const cashAccount = opsAccounts.find(a =>
            String(a.code) === "1110" && a.is_active !== false
        );

        if (!cashAccount) {
            throw new Error("حساب الخزينة الرئيسية 1110 غير موجود أو غير نشط.");
        }

        $("opsVoucherForm").innerHTML = `
          <div class="ops-card">
            <div class="ops-head">
              <h2>إنشاء سند جديد</h2>
              <button id="opsCloseVoucher" class="secondary">إغلاق</button>
            </div>

            <div class="ops-grid">

              <div class="ops-field">
                <label>نوع السند</label>
                <select id="opVoucherType">
                  <option value="receipt">سند قبض</option>
                  <option value="payment">سند صرف</option>
                </select>
              </div>

              <div class="ops-field">
                <label>رقم السند</label>
                <input id="opVoucherNumber" readonly value="تلقائي عند الحفظ">
              </div>

              <div class="ops-field">
                <label>التاريخ</label>
                <input id="opVoucherDate" type="date" value="${opsToday()}">
              </div>

              <div class="ops-field">
                <label>حساب الخزينة</label>
                <select id="opVoucherAccount">
                  <option value="${cashAccount.id}">
                    ${escapeHtml(cashAccount.code + " - " + cashAccount.name)}
                  </option>
                </select>
              </div>

              <div class="ops-field">
                <label>الحساب المقابل</label>
                <select id="opVoucherCounterAccount">
                  <option value="">اختر الحساب المقابل</option>
                </select>
              </div>

              <div class="ops-field">
                <label>الطرف</label>
                <select id="opVoucherParty" disabled>
                  <option value="">بدون طرف</option>
                </select>
              </div>

              <div class="ops-field">
                <label>المبلغ بالجنيه</label>
                <input id="opVoucherAmount" type="number" min="0.01" step="0.01">
              </div>

            </div>

            <div class="ops-field" style="margin-top:15px">
              <label>البيان</label>
              <textarea id="opVoucherDescription" rows="3"></textarea>
            </div>

            <div class="ops-actions" style="margin-top:18px">
              <button id="opSaveVoucher" class="ops-primary">حفظ السند</button>
            </div>
          </div>`;

        $("opsCloseVoucher").onclick = () =>
            $("opsVoucherForm").innerHTML = "";

        $("opVoucherType").onchange = opsVoucherRefreshCounterAccounts;
        $("opVoucherCounterAccount").onchange = opsVoucherRefreshParties;
        $("opSaveVoucher").onclick = opsSaveVoucher;

        opsVoucherRefreshCounterAccounts();

    } catch(e) {
        toast(e.message);
    }
}

// تحديث الحسابات المقابلة حسب نوع السند
function opsVoucherRefreshCounterAccounts() {
    const type = $("opVoucherType")?.value;
    const select = $("opVoucherCounterAccount");
    if (!select) return;

    const allowed = (opsAccounts || []).filter(a => {
        const code = String(a.code || "");

        if (a.is_active === false || code === "1110") return false;

        if (type === "receipt") {
            return code === "1130" ||
                (a.account_type === "revenue" && a.nature === "credit");
        }

        if (type === "payment") {
            return code === "2110" ||
                (a.account_type === "expense" && a.nature === "debit");
        }

        return false;
    });

    select.innerHTML =
        '<option value="">اختر الحساب المقابل</option>' +
        allowed.map(a =>
            `<option value="${a.id}">${escapeHtml(String(a.code) + " - " + a.name)}</option>`
        ).join("");

    opsVoucherRefreshParties();
}

function opsVoucherRefreshParties() {
    const accountId = $("opVoucherCounterAccount")?.value;
    const partySelect = $("opVoucherParty");
    if (!partySelect) return;

    const account = (opsAccounts || []).find(a => a.id === accountId);
    const code = String(account?.code || "");

    let allowed = [];
    let required = false;
    let placeholder = "بدون طرف";

    if (code === "1130") {
        required = true;
        placeholder = "اختر العميل";
        allowed = (opsParties || []).filter(p =>
            p.is_active !== false &&
            ["customer", "both"].includes(p.party_type)
        );
    } else if (code === "2110") {
        required = true;
        placeholder = "اختر المورد";
        allowed = (opsParties || []).filter(p =>
            p.is_active !== false &&
            ["supplier", "both"].includes(p.party_type)
        );
    }

    partySelect.innerHTML =
        `<option value="">${placeholder}</option>` +
        allowed.map(p =>
            `<option value="${p.id}">${escapeHtml(p.name)}</option>`
        ).join("");

    partySelect.value = "";
    partySelect.disabled = !required;
    partySelect.required = required;
}

async function opsSaveVoucher() {
    const amount = Number($("opVoucherAmount")?.value || 0);
    const type = $("opVoucherType")?.value;
    const accountId = $("opVoucherAccount")?.value;
    const counterId = $("opVoucherCounterAccount")?.value;
    const partyId = $("opVoucherParty")?.value || null;

    if (!Number.isFinite(amount) || amount <= 0) {
        return toast("أدخل مبلغاً صحيحاً.");
    }

    if (!["receipt", "payment"].includes(type)) {
        return toast("نوع السند غير صحيح.");
    }

    const cashAccount = (opsAccounts || []).find(a =>
        a.id === accountId &&
        String(a.code) === "1110" &&
        a.is_active !== false
    );

    if (!cashAccount) return toast("حساب الخزينة الرئيسية 1110 غير صحيح.");

    const counter = (opsAccounts || []).find(a =>
        a.id === counterId && a.is_active !== false
    );

    if (!counter) return toast("اختر الحساب المقابل.");

    const code = String(counter.code || "");

    if (type === "receipt" &&
        code !== "1130" &&
        !(counter.account_type === "revenue" && counter.nature === "credit")) {
        return toast("سند القبض يحتاج حساب عملاء أو إيرادات دائنة.");
    }

    if (type === "payment" &&
        code !== "2110" &&
        !(counter.account_type === "expense" && counter.nature === "debit")) {
        return toast("سند الصرف يحتاج حساب موردين أو مصروفات مدينة.");
    }

    if (code === "1130" || code === "2110") {
        if (!partyId) {
            return toast(code === "1130" ? "اختر العميل." : "اختر المورد.");
        }

        const party = (opsParties || []).find(p =>
            p.id === partyId && p.is_active !== false
        );

        if (!party) return toast("الطرف غير موجود أو غير نشط.");

        if (code === "1130" &&
            !["customer", "both"].includes(party.party_type)) {
            return toast("الطرف المحدد ليس عميلاً.");
        }

        if (code === "2110" &&
            !["supplier", "both"].includes(party.party_type)) {
            return toast("الطرف المحدد ليس مورداً.");
        }

    } else if (partyId) {
        return toast("اترك الطرف فارغاً عند اختيار حساب إيراد أو مصروف.");
    }

    try {
        const number = await opsNextNumber(
            "vouchers",
            "voucher_number",
            type === "receipt" ? "RCV" : "PAY",
            "voucher_type",
            type
        );

        const record = {
            company_id: companyId,
            voucher_type: type,
            voucher_number: number,
            voucher_date: $("opVoucherDate").value,
            party_id: partyId,
            account_id: accountId,
            counter_account_id: counterId,
            amount,
            description: $("opVoucherDescription").value,
            status: "posted"
        };

        // الترحيل يتم بواسطة Trigger قاعدة البيانات عند الإدراج
        const {error} = await db.from("vouchers").insert(record);

        if (error) throw new Error(error.message);

        toast("تم حفظ السند وترحيله وإنشاء القيد المحاسبي.");
        $("opsVoucherForm").innerHTML = "";
        await opsLoadVouchers();

    } catch(e) {
        toast("تعذر حفظ وترحيل السند: " + e.message);
    }
}

async function opsPostVoucher(id) {
    if (!confirm("هل تريد ترحيل السند؟ لن يمكن تعديله أو حذفه بعد الترحيل.")) return;

    try {
        const { data, error } = await db.from("vouchers")
            .update({ status: "posted" })
            .eq("id", id)
            .eq("company_id", companyId)
            .eq("status", "draft")
            .select("id")
            .maybeSingle();

        if (error) throw new Error(error.message);
        if (!data) throw new Error("السند غير موجود أو ليس مسودة.");

        toast("تم ترحيل السند وإنشاء القيد المحاسبي.");
        await opsLoadVouchers();

    } catch (e) {
        toast("تعذر ترحيل السند: " + e.message);
    }
}

async function opsDeleteVoucher(id) {
    if(!confirm("هل تريد حذف السند؟")) return;
    const {error}=await db.from("vouchers").delete().eq("id",id).eq("company_id",companyId);
    if(error) return toast(error.message);
    toast("تم حذف السند");
    opsLoadVouchers();
}

async function opsVoucherPrint(id) {
    const {data,error} = await db.from("vouchers")
        .select("*")
        .eq("id",id)
        .eq("company_id",companyId)
        .single();

    if (error) return toast(error.message);

    const party = (opsParties || []).find(p => p.id === data.party_id);
    const account = (opsAccounts || []).find(a => a.id === data.account_id);
    const counter = (opsAccounts || []).find(a => a.id === data.counter_account_id);

    $("opsVoucherForm").innerHTML = `
      <div class="ops-card" id="opsPrintArea">
        <div class="ops-print-title"><h1>OPS 360</h1></div>
        <div class="ops-head">
          <h2>سند ${data.voucher_type === "receipt" ? "قبض" : "صرف"}</h2>
          <b>${escapeHtml(data.voucher_number)}</b>
        </div>
        <p>التاريخ: ${escapeHtml(data.voucher_date)}</p>
        <p>الطرف: <b>${escapeHtml(party?.name || "—")}</b></p>
        <h2 style="text-align:center;margin:35px">
          مبلغ وقدره: ${opsMoney(data.amount)} جنيه مصري
        </h2>
        <p>حساب الخزينة: ${escapeHtml(account?.name || "—")}</p>
        <p>الحساب المقابل: ${escapeHtml(counter?.name || "—")}</p>
        <p>البيان: ${escapeHtml(data.description || "—")}</p>
        <div style="display:flex;justify-content:space-between;margin-top:70px">
          <b>توقيع المستلم</b><b>توقيع المسؤول</b>
        </div>
        <div class="ops-actions ops-no-print">
          <button onclick="window.print()">طباعة السند</button>
          <button id="opsCloseVoucherPrint" class="secondary">إغلاق</button>
        </div>
      </div>`;

    $("opsCloseVoucherPrint").onclick = () =>
        $("opsVoucherForm").innerHTML = "";
}

async function opsAccountsPage() {
    $("pageTitle").textContent="شجرة الحسابات";
    $("content").innerHTML=`
      ${opsPageHead("شجرة الحسابات","دليل حسابات هرمي متعدد المستويات","إضافة حساب","opsNewAccount")}
      <div class="ops-card">
        <div class="ops-grid">
          <div class="ops-field"><label>بحث في الحسابات</label><input id="opsAccountSearch" placeholder="الكود أو اسم الحساب"></div>
          <div class="ops-field"><label>نوع الحساب</label>
            <select id="opsAccountFilter"><option value="">كل الأنواع</option>
              <option value="asset">الأصول</option><option value="liability">الالتزامات</option>
              <option value="equity">حقوق الملكية</option><option value="revenue">الإيرادات</option>
              <option value="expense">المصروفات</option>
            </select>
          </div>
        </div>
      </div>
      <div class="ops-card"><div id="opsAccountsTree">جارٍ تحميل شجرة الحسابات...</div></div>
      <div id="opsAccountForm"></div>
    `;
    $("opsNewAccount").onclick=()=>opsAccountForm();
    $("opsAccountSearch").oninput=opsRenderTree;
    $("opsAccountFilter").onchange=opsRenderTree;
    await opsLoadLists();
    opsRenderTree();
}

function opsRenderTree() {
    const search=($("opsAccountSearch")?.value||"").toLowerCase();
    const filter=$("opsAccountFilter")?.value||"";
    const rows=opsAccounts.filter(a=>
      (!filter||a.account_type===filter) &&
      (!search||`${a.code} ${a.name}`.toLowerCase().includes(search))
    );

    const build=(parent,depth=0)=>{
      const children=rows.filter(a=>(a.parent_id||null)===(parent||null));
      if(!children.length) return "";
      return `<ul class="ops-tree">${children.map(a=>`
        <li>
          <div class="ops-tree-row">
            <div><span class="ops-code">${escapeHtml(a.code)}</span>
              <b style="margin-right:10px">${escapeHtml(a.name)}</b>
              <span class="ops-pill">${a.nature==="debit"?"مدين":"دائن"}</span>
            </div>
            <div class="ops-actions ops-no-print">
              <button class="secondary" data-op-account-edit="${a.id}">تعديل</button>
              <button class="secondary" data-op-account-child="${a.id}">فرعي</button>
            </div>
          </div>
          ${build(a.id,depth+1)}
        </li>`).join("")}</ul>`;
    };

    $("opsAccountsTree").innerHTML=build(null)||"لا توجد حسابات رئيسية. أضف أول حساب للبدء.";
    document.querySelectorAll("[data-op-account-edit]").forEach(b=>b.onclick=()=>opsAccountForm(b.dataset.opAccountEdit));
    document.querySelectorAll("[data-op-account-child]").forEach(b=>b.onclick=()=>opsAccountForm(null,b.dataset.opAccountChild));
}

async function opsAccountForm(id=null,parentId=null) {
    let row=null;
    if(id) row=opsAccounts.find(a=>a.id===id);
    const parents=opsAccounts.filter(a=>a.id!==id);
    $("opsAccountForm").innerHTML=`
      <div class="ops-card">
        <div class="ops-head"><h2>${id?"تعديل حساب":"إضافة حساب جديد"}</h2><button id="opsCloseAccount" class="secondary">إغلاق</button></div>
        <div class="ops-grid">
          <div class="ops-field"><label>كود الحساب</label><input id="opAccCode" value="${escapeHtml(row?.code||"")}" placeholder="مثال 1110"></div>
          <div class="ops-field"><label>اسم الحساب</label><input id="opAccName" value="${escapeHtml(row?.name||"")}"></div>
          <div class="ops-field"><label>الحساب الأب</label><select id="opAccParent"><option value="">حساب رئيسي</option>${opsOptions(parents,"name",row?.parent_id||parentId||"")}</select></div>
          <div class="ops-field"><label>نوع الحساب</label><select id="opAccType">
            <option value="asset">أصول</option><option value="liability">التزامات</option>
            <option value="equity">حقوق ملكية</option><option value="revenue">إيرادات</option>
            <option value="expense">مصروفات</option>
          </select></div>
          <div class="ops-field"><label>طبيعة الحساب</label><select id="opAccNature">
            <option value="debit">مدين</option><option value="credit">دائن</option>
          </select></div>
        </div>
        <div class="ops-actions" style="margin-top:18px">
          <button id="opSaveAccount" class="ops-primary">حفظ الحساب</button>
          ${id?'<button id="opDisableAccount" class="secondary">تعطيل الحساب</button>':""}
        </div>
      </div>`;
    $("opAccType").value=row?.account_type||"asset";
    $("opAccNature").value=row?.nature||"debit";
    $("opsCloseAccount").onclick=()=>$("opsAccountForm").innerHTML="";
    $("opSaveAccount").onclick=()=>opsSaveAccount(id);
    if(id) $("opDisableAccount").onclick=()=>opsDisableAccount(id);
    $("opsAccountForm").scrollIntoView({behavior:"smooth"});
}

async function opsSaveAccount(id) {
    const code=$("opAccCode").value.trim();
    const name=$("opAccName").value.trim();
    if(!code||!name) return toast("أدخل كود واسم الحساب.");
    const record={
      company_id:companyId,code,name,
      parent_id:$("opAccParent").value||null,
      account_type:$("opAccType").value,
      nature:$("opAccNature").value,is_active:true
    };
    const q=id?
      db.from("accounts").update(record).eq("id",id).eq("company_id",companyId):
      db.from("accounts").insert(record);
    const {error}=await q;
    if(error) return toast(error.message);
    toast("تم حفظ الحساب");
    $("opsAccountForm").innerHTML="";
    await opsLoadLists();
    opsRenderTree();
}

async function opsDisableAccount(id) {
    if(!confirm("سيتم تعطيل الحساب دون حذف بياناته. هل تريد المتابعة؟")) return;
    const {error}=await db.from("accounts").update({is_active:false}).eq("id",id).eq("company_id",companyId);
    if(error) return toast(error.message);
    toast("تم تعطيل الحساب");
    $("opsAccountForm").innerHTML="";
    await opsLoadLists();
    opsRenderTree();
}

// استبدال شاشات الأقسام المستهدفة مع الإبقاء على بقية النظام
const ops360OriginalRender = render;
render = function() {
    if(!companyId) return ops360OriginalRender();
    if(activeTab==="documents") return opsDocumentsPage();
    if(activeTab==="vouchers") return opsVouchersPage();
    if(activeTab==="accounts") return opsAccountsPage();
    // OPS360-ACCOUNTING-REPORTS-V1: تقارير اليومية والأستاذ والأطراف والخزينة
    return ops360OriginalRender();
};

// ================= END OPS360-PRO-INVOICES-V1 =================


// ================= OPS360-AUTO-CODES-RETURNS-LIVE-1 =================

function opsDocTypeLabel(type) {
    return ({
        sale:"مبيعات",
        purchase:"مشتريات",
        sales_return:"مردودات مبيعات",
        purchase_return:"مردودات مشتريات"
    })[type] || type;
}

function opsDocPrefix(type) {
    return ({
        sale:"SAL",
        purchase:"PUR",
        sales_return:"SRT",
        purchase_return:"PRT"
    })[type] || "DOC";
}

// توليد كود تلقائي للعملاء والموردين والأصناف
async function opsNextCode(table,prefix) {
    const {data,error} = await db.from(table)
        .select("code")
        .eq("company_id",companyId)
        .limit(5000);

    if(error) throw new Error(error.message);

    let max = 0;
    (data||[]).forEach(row=>{
        const match = String(row.code||"").match(
            new RegExp("^"+prefix+"-(\\d+)$")
        );
        if(match) max=Math.max(max,Number(match[1]));
    });

    return prefix+"-"+String(max+1).padStart(5,"0");
}

// شاشة الإضافة العامة: الكود تلقائي وغير قابل للتعديل
openForm = function(table,row=null) {
    editingId=row?.id||null;
    const cfg=tables[table];

    $("modalTitle").textContent=(row?"تعديل ":"إضافة ")+cfg.title;

    $("modalFields").innerHTML=cfg.fields.map(f=>{
        const val=row?.[f[0]]??"";

        if(f[0]==="code" && (table==="parties" || table==="items")) {
            return `<label>${f[1]}
                <input name="code" value="${escapeHtml(val)}"
                placeholder="${row?"الكود الحالي":"سيتم إنشاء الكود تلقائياً"}"
                readonly style="background:#edf3fa;color:#1769d2;font-weight:bold">
            </label>`;
        }

        if(f[2]==="select") {
            return `<label>${f[1]}<select name="${f[0]}">
                ${f[3].map(v=>`<option ${v===val?"selected":""} value="${v}">${v}</option>`).join("")}
            </select></label>`;
        }

        return `<label>${f[1]}<input name="${f[0]}"
            type="${f[2]||"text"}" value="${escapeHtml(val)}"></label>`;
    }).join("");

    $("modal").classList.remove("hidden");
    $("saveBtn").onclick=()=>saveRecord(table);
};

// حفظ البيانات مع توليد الكود تلقائياً
saveRecord = async function(table) {
    const cfg=tables[table];
    const record={company_id:companyId};

    try {
        for(const f of cfg.fields) {
            const el=$("modalFields").querySelector(`[name="${f[0]}"]`);
            if(!el) continue;

            if(f[0]==="code" && !editingId &&
                (table==="parties" || table==="items")) {
                record.code=await opsNextCode(
                    table,
                    table==="items"?"ITM":"PTY"
                );
                continue;
            }

            record[f[0]]=el.value;
            if(f[2]==="number") record[f[0]]=Number(el.value||0);
        }

        let q=editingId
            ? db.from(table).update(record).eq("id",editingId).eq("company_id",companyId)
            : db.from(table).insert(record);

        const {error}=await q;
        if(error) throw new Error(error.message);

        $("modal").classList.add("hidden");
        toast("تم الحفظ بنجاح");
        await loadTable(table,$("search")?.value||"");
    } catch(e) {
        toast("تعذر الحفظ: "+e.message);
    }
};

// سعر الصنف في المردودات يتبع نوع الفاتورة الأصلية
opsDocLineHTML = function(line={}) {
    const item=opsItems.find(x=>x.id===line.item_id);
    const type=$("opDocType")?.value||"sale";
    const saleType=type==="sale"||type==="sales_return";
    const defaultPrice=saleType?item?.sale_price:item?.purchase_price;

    return `<tr class="ops-line">
      <td><select class="op-item">
        <option value="">اختر الصنف</option>
        ${opsOptions(opsItems,"name",line.item_id||"")}
      </select></td>
      <td><input class="op-qty" type="number" min="0.001" step="any" value="${line.quantity??1}"></td>
      <td><input class="op-price" type="number" min="0" step="any" value="${line.unit_price??defaultPrice??0}"></td>
      <td><input class="op-discount" type="number" min="0" max="100" step="any" value="${line.discount??0}"></td>
      <td><input class="op-tax" type="number" min="0" max="100" step="any" value="${line.tax??0}"></td>
      <td class="op-line-total">0.00</td>
      <td><button type="button" class="secondary op-remove">×</button></td>
    </tr>`;
};

// البحث الفوري في الأصناف وإضافتها للفاتورة
const opsOriginalDocumentForm = opsDocumentForm;

opsDocumentForm = async function(id=null) {
    await opsOriginalDocumentForm(id);

    const editor=$("opsDocEditor");
    if(!editor) return;

    const tableScroll=editor.querySelector(".ops-scroll");
    if(!tableScroll) return;

    const searchBox=document.createElement("div");
    searchBox.className="ops-item-search";
    searchBox.innerHTML=`
      <div class="ops-field">
        <label>ابحث عن صنف لإضافته للفاتورة</label>
        <input id="opsItemSearchInput" type="search"
          placeholder="اكتب اسم الصنف أو الكود أو أي حرف..." autocomplete="off">
      </div>
      <div id="opsItemSearchResults" class="ops-item-results"></div>
    `;

    tableScroll.parentNode.insertBefore(searchBox,tableScroll);

    const input=$("opsItemSearchInput");
    const results=$("opsItemSearchResults");

    input.oninput=()=>{
        const term=input.value.trim().toLocaleLowerCase("ar");

        if(!term) {
            results.innerHTML="";
            return;
        }

        const matches=opsItems.filter(item=>
            String(item.name||"").toLocaleLowerCase("ar").includes(term) ||
            String(item.code||"").toLocaleLowerCase("ar").includes(term) ||
            String(item.barcode||"").toLocaleLowerCase("ar").includes(term)
        );

        results.innerHTML=matches.length
          ? matches.map(item=>`
              <button type="button" class="ops-item-result"
                data-ops-add-item="${item.id}">
                <span><b>${escapeHtml(item.name)}</b>
                <small>${escapeHtml(item.code||"")}</small></span>
                <strong>${opsMoney(
                    ($("opDocType").value==="sale" ||
                     $("opDocType").value==="sales_return")
                    ? item.sale_price : item.purchase_price
                )} ج.م</strong>
              </button>
            `).join("")
          : '<p class="ops-muted">لا توجد أصناف مطابقة.</p>';

        results.querySelectorAll("[data-ops-add-item]").forEach(button=>{
            button.onclick=()=>{
                const item=opsItems.find(x=>x.id===button.dataset.opsAddItem);
                if(!item) return;

                const type=$("opDocType").value;
                const saleType=type==="sale"||type==="sales_return";
                const price=Number(saleType?item.sale_price:item.purchase_price)||0;

                $("opDocLines").insertAdjacentHTML(
                    "beforeend",
                    opsDocLineHTML({
                        item_id:item.id,
                        quantity:1,
                        unit_price:price,
                        discount:0,
                        tax:0
                    })
                );

                opsBindLines();
                opsCalcDoc();

                input.value="";
                results.innerHTML="";
                input.focus();
            };
        });
    };
};

// ================= END OPS360-AUTO-CODES-RETURNS-LIVE-1 =================


// OPS360-INVOICE-POPUP-SMALL-1
(function(){
  const popupStyle = document.createElement("style");
  popupStyle.textContent = `
    #opsDocEditor {
      position: fixed !important;
      inset: 0 !important;
      z-index: 99999 !important;
      display: none;
      align-items: center !important;
      justify-content: center !important;
      padding: 18px !important;
      background: rgba(15, 23, 42, .62) !important;
      backdrop-filter: blur(3px);
      overflow: auto !important;
    }
    #opsDocEditor .ops-scroll {
      width: min(920px, 94vw) !important;
      max-width: 94vw !important;
      max-height: 88vh !important;
      overflow: auto !important;
      margin: auto !important;
      border-radius: 14px !important;
      box-shadow: 0 20px 60px rgba(0,0,0,.25) !important;
      background: #fff !important;
      padding: 18px !important;
    }
    #opsDocEditor .ops-popup-close {
      position: sticky;
      top: 0;
      float: left;
      z-index: 5;
      border: 0;
      border-radius: 8px;
      padding: 7px 13px;
      background: #fee2e2;
      color: #991b1b;
      font-weight: 700;
      cursor: pointer;
      margin-bottom: 10px;
    }
    #opsDocEditor input,
    #opsDocEditor select,
    #opsDocEditor textarea {
      min-height: 34px;
      font-size: 13px;
    }
    #opsDocEditor table {
      font-size: 12px;
    }
    #opsDocEditor th,
    #opsDocEditor td {
      padding: 7px !important;
    }
    @media (max-width: 700px) {
      #opsDocEditor { padding: 7px !important; }
      #opsDocEditor .ops-scroll {
        width: 98vw !important;
        max-width: 98vw !important;
        max-height: 94vh !important;
        padding: 10px !important;
      }
    }
  `;
  document.head.appendChild(popupStyle);

  function showInvoicePopup(){
    const editor = document.getElementById("opsDocEditor");
    if (!editor) return;

    editor.style.display = "flex";
    editor.setAttribute("role", "dialog");
    editor.setAttribute("aria-modal", "true");

    const panel = editor.querySelector(".ops-scroll") || editor.firstElementChild;
    if (panel && !editor.querySelector(".ops-popup-close")) {
      const close = document.createElement("button");
      close.type = "button";
      close.className = "ops-popup-close";
      close.textContent = "إغلاق ✕";
      close.addEventListener("click", () => editor.style.display = "none");
      panel.insertBefore(close, panel.firstChild);
    }

    if (!editor.dataset.popupBound) {
      editor.addEventListener("click", e => {
        if (e.target === editor) editor.style.display = "none";
      });
      editor.dataset.popupBound = "1";
    }
  }

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      const editor = document.getElementById("opsDocEditor");
      if (editor) editor.style.display = "none";
    }
  });

  if (typeof opsDocumentForm === "function") {
    const originalForm = opsDocumentForm;
    opsDocumentForm = async function(...args) {
      const result = await originalForm.apply(this, args);
      showInvoicePopup();
      return result;
    };
  }
})();

// OPS360-INVOICE-LAYOUT-FIX-2
(function(){
  const style = document.createElement("style");
  style.textContent = `
    #opsDocumentForm {
      position: fixed !important;
      inset: 0 !important;
      z-index: 100000 !important;
      display: none;
      align-items: center !important;
      justify-content: center !important;
      padding: 20px !important;
      background: rgba(15,23,42,.68) !important;
      backdrop-filter: blur(4px);
      overflow: auto !important;
      direction: rtl !important;
    }

    #opsDocumentForm #opsDocEditor {
      display: block !important;
      position: relative !important;
      width: min(950px, 94vw) !important;
      max-width: 950px !important;
      max-height: 90vh !important;
      overflow-y: auto !important;
      overflow-x: hidden !important;
      margin: auto !important;
      padding: 24px !important;
      background: #fff !important;
      border: 1px solid #dbe3ef !important;
      border-radius: 16px !important;
      box-shadow: 0 22px 65px rgba(0,0,0,.28) !important;
      box-sizing: border-box !important;
    }

    #opsDocumentForm #opsDocEditor > .ops-head {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 15px !important;
      padding-bottom: 5px !important;
      margin-bottom: 5px !important;
      border-bottom: 2px solid #e8edf5 !important;
    }

    #opsDocumentForm #opsDocEditor .ops-grid {
      display: grid !important;
      grid-template-columns: repeat(2,minmax(0,1fr)) !important;
      gap: 5px 8px !important;
      margin-bottom: 5px !important;
    }

    #opsDocumentForm #opsDocEditor .ops-field {
      min-width: 0 !important;
    }

    #opsDocumentForm #opsDocEditor input,
    #opsDocumentForm #opsDocEditor select,
    #opsDocumentForm #opsDocEditor textarea {
      width: 100% !important;
      min-width: 0 !important;
      min-height: 27px !important;
      box-sizing: border-box !important;
      font-size: 13px !important;
    }

    #opsDocumentForm #opsDocEditor .ops-item-search {
      margin: 5px 0 !important;
      padding: 5px !important;
      background: #f5f8fc !important;
      border: 1px solid #e1e8f0 !important;
      border-radius: 10px !important;
    }

    #opsDocumentForm #opsDocEditor .ops-scroll {
      width: 100% !important;
      max-width: 100% !important;
      overflow-x: auto !important;
      overflow-y: visible !important;
      margin: 4px 0 !important;
      padding: 0 !important;
      border: 1px solid #e2e8f0 !important;
      border-radius: 9px !important;
      background: #fff !important;
    }

    #opsDocumentForm #opsDocEditor .ops-table {
      width: 100% !important;
      min-width: 700px !important;
      border-collapse: collapse !important;
    }

    #opsDocumentForm #opsDocEditor .ops-table th {
      background: #edf3fa !important;
      color: #24364b !important;
      white-space: nowrap !important;
      padding: 3px 5px !important;
    }

    #opsDocumentForm #opsDocEditor .ops-table td {
      padding: 2px 4px !important;
      vertical-align: middle !important;
    }

    #opsDocumentForm #opsDocEditor .ops-total {
      display: grid !important;
      grid-template-columns: repeat(2,minmax(0,1fr)) !important;
      gap: 12px !important;
      padding: 6px !important;
      background: #f5f8fc !important;
      border-radius: 10px !important;
    }

    #opsDocumentForm #opsDocEditor .ops-actions {
      display: flex !important;
      align-items: center !important;
      justify-content: flex-start !important;
      flex-wrap: wrap !important;
      gap: 10px !important;
    }

    #opsDocumentForm #opsDocEditor .ops-popup-close {
      display: none !important;
    }

    @media(max-width:700px) {
      #opsDocumentForm { padding: 2px 4px !important; }
      #opsDocumentForm #opsDocEditor {
        width: 98vw !important;
        max-height: 95vh !important;
        padding: 12px !important;
      }
      #opsDocumentForm #opsDocEditor .ops-grid,
      #opsDocumentForm #opsDocEditor .ops-total {
        grid-template-columns: 1fr !important;
      }
    }
  `;
  document.head.appendChild(style);

  const previousForm = opsDocumentForm;

  opsDocumentForm = async function(...args) {
    await previousForm.apply(this,args);

    const container = $("opsDocumentForm");
    const editor = $("opsDocEditor");
    if (!container || !editor) return;

    const oldClose = editor.querySelector(".ops-popup-close");
    if (oldClose) oldClose.remove();

    container.style.display = "flex";
    editor.style.display = "block";

    const closeButton = $("opsCloseDoc");
    if (closeButton) {
      closeButton.onclick = () => {
        container.innerHTML = "";
        container.style.display = "none";
      };
    }

    if (!container.dataset.layoutBound) {
      container.addEventListener("click", e => {
        if (e.target === container) {
          container.innerHTML = "";
          container.style.display = "none";
        }
      });
      container.dataset.layoutBound = "1";
    }
  };

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      const container = $("opsDocumentForm");
      if (container && container.style.display !== "none") {
        container.innerHTML = "";
        container.style.display = "none";
      }
    }
  });
})();

//


// ================= OPS360-ACCOUNTING-REPORTS-V1 =================

let opsAccountingData = null;

function opsAccountingMoney(value) {
    return opsMoney(Number(value || 0));
}

function opsAccountingSourceLabel(type) {
    const labels = {
        document: "فاتورة / مردود",
        voucher: "سند قبض / صرف",
        manual: "قيد يدوي",
        opening: "رصيد افتتاحي"
    };
    return labels[type] || type || "—";
}

function opsAccountingRange(prefix, from = "", to = "") {
    return `
      <div class="ops-accounting-filters">
        <div class="ops-field">
          <label>من تاريخ</label>
          <input id="${prefix}From" type="date" value="${escapeHtml(from)}">
        </div>
        <div class="ops-field">
          <label>إلى تاريخ</label>
          <input id="${prefix}To" type="date" value="${escapeHtml(to)}">
        </div>
        <button id="${prefix}Apply" class="ops-primary">عرض النتائج</button>
        <button id="${prefix}Print" class="secondary">طباعة</button>
      </div>`;
}

async function opsAccountingFetch() {
    const company = companyId;
    if (!company) throw new Error("اختر الشركة أولاً.");

    async function fetchAll(table, configure) {
        const all = [];
        const pageSize = 1000;

        for (let offset = 0; ; offset += pageSize) {
            let query = db.from(table)
                .select("*")
                .eq("company_id", company)
                .order("id", {ascending:true})
                .range(offset, offset + pageSize - 1);

            if (configure) query = configure(query);

            const {data, error} = await query;

            if (error) throw new Error(error.message);

            const rows = data || [];
            all.push(...rows);

            if (rows.length < pageSize) break;
        }

        return all;
    }

    const [entries, allLines, accounts, parties] = await Promise.all([
        fetchAll("journal_entries", q => q.eq("status", "posted")),
        fetchAll("journal_lines"),
        fetchAll("accounts"),
        fetchAll("parties")
    ]);

    entries.sort((a, b) =>
        String(a.entry_date).localeCompare(String(b.entry_date)) ||
        String(a.entry_number).localeCompare(String(b.entry_number))
    );

    const entryIds = new Set(entries.map(e => e.id));

    const lines = allLines.filter(
        line => entryIds.has(line.journal_entry_id)
    );

    opsAccountingData = {
        entries,
        lines,
        accounts,
        parties
    };

    return opsAccountingData;
}

function opsAccountingDateFilter(rows, from, to) {
    return rows.filter(row => {
        const date = row.entry_date;
        return (!from || date >= from) && (!to || date <= to);
    });
}

function opsAccountingTotals(lines) {
    return lines.reduce((result, line) => {
        result.debit += Number(line.debit || 0);
        result.credit += Number(line.credit || 0);
        return result;
    }, {debit: 0, credit: 0});
}

function opsAccountingAccountName(id) {
    const account = opsAccountingData?.accounts.find(a => a.id === id);
    return account
        ? `${account.code} - ${account.name}`
        : "حساب غير معروف";
}

function opsAccountingPartyName(id) {
    const party = opsAccountingData?.parties.find(p => p.id === id);
    return party?.name || "—";
}

function opsAccountingBalanceText(balance) {
    const amount = Math.abs(Number(balance || 0));
    if (amount < 0.005) return "0.00";

    return `${opsAccountingMoney(amount)} ${balance > 0 ? "مدين" : "دائن"}`;
}

function opsAccountingPrint() {
    window.print();
}

// ==========================================
// دفتر اليومية
// ==========================================

async function opsJournalPage(from = "", to = "") {
    $("pageTitle").textContent = "دفتر اليومية";

    $("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>دفتر اليومية</h2>
          <p class="muted">عرض القيود المحاسبية المرحلة للشركة الحالية</p>
        </div>
      </div>
      <div class="ops-card">
        ${opsAccountingRange("opsJ", from, to)}
        <div id="opsJournalSummary"></div>
        <div id="opsJournalTable">جارٍ تحميل القيود...</div>
      </div>
      <div id="opsAccountingModal"></div>`;

    try {
        const data = await opsAccountingFetch();
        const entries = opsAccountingDateFilter(data.entries, from, to);

        const linesByEntry = new Map();
        data.lines.forEach(line => {
            if (!linesByEntry.has(line.journal_entry_id)) {
                linesByEntry.set(line.journal_entry_id, []);
            }
            linesByEntry.get(line.journal_entry_id).push(line);
        });

        const rows = entries.map(entry => {
            const lines = linesByEntry.get(entry.id) || [];
            const totals = opsAccountingTotals(lines);
            return {...entry, ...totals, lineCount: lines.length};
        });

        const total = opsAccountingTotals(
            rows.flatMap(row => linesByEntry.get(row.id) || [])
        );

        $("opsJournalSummary").innerHTML = `
          <div class="ops-report-stats">
            <div class="stat">
              <small>عدد القيود</small>
              <strong>${rows.length}</strong>
            </div>
            <div class="stat">
              <small>إجمالي المدين</small>
              <strong>${opsAccountingMoney(total.debit)}</strong>
            </div>
            <div class="stat">
              <small>إجمالي الدائن</small>
              <strong>${opsAccountingMoney(total.credit)}</strong>
            </div>
            <div class="stat">
              <small>الفرق</small>
              <strong>${opsAccountingMoney(total.debit - total.credit)}</strong>
            </div>
          </div>`;

        $("opsJournalTable").innerHTML = rows.length ? `
          <div class="ops-scroll">
            <table class="ops-table">
              <thead>
                <tr>
                  <th>رقم القيد</th>
                  <th>التاريخ</th>
                  <th>البيان</th>
                  <th>المصدر</th>
                  <th>عدد السطور</th>
                  <th>مدين</th>
                  <th>دائن</th>
                  <th>التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(row => `
                  <tr>
                    <td><b>${escapeHtml(row.entry_number)}</b></td>
                    <td>${escapeHtml(row.entry_date)}</td>
                    <td>${escapeHtml(row.description || "—")}</td>
                    <td>${escapeHtml(opsAccountingSourceLabel(row.source_type))}</td>
                    <td>${row.lineCount}</td>
                    <td>${opsAccountingMoney(row.debit)}</td>
                    <td>${opsAccountingMoney(row.credit)}</td>
                    <td>
                      <button data-ops-entry-detail="${row.id}">عرض القيد</button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>` : `<p class="ops-muted">لا توجد قيود مرحلة في هذه الفترة.</p>`;

        $("opsJApply").onclick = () =>
            opsJournalPage($("opsJFrom").value, $("opsJTo").value);

        $("opsJPrint").onclick = opsAccountingPrint;

        document.querySelectorAll("[data-ops-entry-detail]").forEach(button => {
            button.onclick = () =>
                opsAccountingShowEntry(button.dataset.opsEntryDetail);
        });

    } catch (error) {
        $("opsJournalTable").textContent = "تعذر تحميل دفتر اليومية: " + error.message;
    }
}

// ==========================================
// تفاصيل القيد في نافذة منبثقة
// ==========================================

function opsAccountingShowEntry(id) {
    const entry = opsAccountingData?.entries.find(e => e.id === id);
    if (!entry) return toast("القيد غير موجود.");

    const lines = opsAccountingData.lines.filter(
        line => line.journal_entry_id === id
    );

    const totals = opsAccountingTotals(lines);

    const modal = $("opsAccountingModal");
    if (!modal) return;

    modal.innerHTML = `
      <div class="ops-accounting-overlay" id="opsAccountingOverlay">
        <div class="ops-card ops-accounting-dialog">
          <div class="ops-head">
            <h2>تفاصيل القيد ${escapeHtml(entry.entry_number)}</h2>
            <button id="opsAccountingClose" class="secondary">إغلاق</button>
          </div>

          <p>التاريخ: ${escapeHtml(entry.entry_date)}</p>
          <p>البيان: ${escapeHtml(entry.description || "—")}</p>

          <div class="ops-scroll">
            <table class="ops-table">
              <thead>
                <tr>
                  <th>الحساب</th>
                  <th>الطرف</th>
                  <th>البيان</th>
                  <th>مدين</th>
                  <th>دائن</th>
                </tr>
              </thead>
              <tbody>
                ${lines.map(line => `
                  <tr>
                    <td>${escapeHtml(opsAccountingAccountName(line.account_id))}</td>
                    <td>${escapeHtml(opsAccountingPartyName(line.party_id))}</td>
                    <td>${escapeHtml(line.description || "—")}</td>
                    <td>${opsAccountingMoney(line.debit)}</td>
                    <td>${opsAccountingMoney(line.credit)}</td>
                  </tr>
                `).join("")}
              </tbody>
              <tfoot>
                <tr>
                  <th colspan="3">الإجمالي</th>
                  <th>${opsAccountingMoney(totals.debit)}</th>
                  <th>${opsAccountingMoney(totals.credit)}</th>
                </tr>
              </tfoot>
            </table>
          </div>
          <div class="ops-actions ops-no-print">
            <button id="opsAccountingPrint">طباعة</button>
          </div>
        </div>
      </div>`;

    $("opsAccountingClose").onclick = () => modal.innerHTML = "";
    $("opsAccountingPrint").onclick = opsAccountingPrint;

    $("opsAccountingOverlay").onclick = event => {
        if (event.target.id === "opsAccountingOverlay") {
            modal.innerHTML = "";
        }
    };
}

// ==========================================
// أستاذ الحسابات
// ==========================================

async function opsGeneralLedgerPage(accountId = "", from = "", to = "") {
    $("pageTitle").textContent = "أستاذ الحسابات";

    $("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>أستاذ الحسابات</h2>
          <p class="muted">حركة ورصيد كل حساب من واقع القيود المرحلة</p>
        </div>
      </div>
      <div class="ops-card">
        <div class="ops-accounting-filters">
          <div class="ops-field">
            <label>الحساب</label>
            <select id="opsLedgerAccount">
              <option value="">جارٍ تحميل الحسابات...</option>
            </select>
          </div>
          <div class="ops-field">
            <label>من تاريخ</label>
            <input id="opsLedgerFrom" type="date" value="${escapeHtml(from)}">
          </div>
          <div class="ops-field">
            <label>إلى تاريخ</label>
            <input id="opsLedgerTo" type="date" value="${escapeHtml(to)}">
          </div>
          <button id="opsLedgerApply" class="ops-primary">عرض الحركة</button>
          <button id="opsLedgerPrint" class="secondary">طباعة</button>
        </div>
        <div id="opsLedgerSummary"></div>
        <div id="opsLedgerTable">جارٍ تحميل أستاذ الحسابات...</div>
      </div>`;

    try {
        const data = await opsAccountingFetch();
        const select = $("opsLedgerAccount");

        select.innerHTML =
            '<option value="">اختر الحساب</option>' +
            data.accounts.map(account =>
                `<option value="${account.id}">${escapeHtml(account.code + " - " + account.name)}</option>`
            ).join("");

        const selected = data.accounts.some(a => a.id === accountId)
            ? accountId
            : "";

        select.value = selected;

        function refresh() {
            const id = select.value;
            const start = $("opsLedgerFrom").value;
            const end = $("opsLedgerTo").value;
            const account = data.accounts.find(a => a.id === id);

            if (!account) {
                $("opsLedgerSummary").innerHTML = "";
                $("opsLedgerTable").innerHTML =
                    '<p class="ops-muted">اختر حساباً لعرض حركته.</p>';
                return;
            }

            const entries = new Map(data.entries.map(e => [e.id, e]));

            const rows = data.lines
                .filter(line => line.account_id === id)
                .map(line => ({...line, entry: entries.get(line.journal_entry_id)}))
                .filter(row =>
                    row.entry &&
                    (!start || row.entry.entry_date >= start) &&
                    (!end || row.entry.entry_date <= end)
                )
                .sort((a, b) =>
                    a.entry.entry_date.localeCompare(b.entry.entry_date) ||
                    a.entry.entry_number.localeCompare(b.entry.entry_number)
                );

            let balance = 0;
            rows.forEach(row => {
                balance += Number(row.debit || 0) - Number(row.credit || 0);
                row.balance = balance;
            });

            const total = opsAccountingTotals(rows);

            $("opsLedgerSummary").innerHTML = `
              <div class="ops-report-stats">
                <div class="stat">
                  <small>الحساب</small>
                  <strong>${escapeHtml(account.code)}</strong>
                </div>
                <div class="stat">
                  <small>إجمالي المدين</small>
                  <strong>${opsAccountingMoney(total.debit)}</strong>
                </div>
                <div class="stat">
                  <small>إجمالي الدائن</small>
                  <strong>${opsAccountingMoney(total.credit)}</strong>
                </div>
                <div class="stat">
                  <small>الرصيد</small>
                  <strong>${opsAccountingBalanceText(balance)}</strong>
                </div>
              </div>`;

            $("opsLedgerTable").innerHTML = rows.length ? `
              <div class="ops-scroll">
                <table class="ops-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>رقم القيد</th>
                      <th>البيان</th>
                      <th>الطرف</th>
                      <th>مدين</th>
                      <th>دائن</th>
                      <th>الرصيد</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rows.map(row => `
                      <tr>
                        <td>${escapeHtml(row.entry.entry_date)}</td>
                        <td>${escapeHtml(row.entry.entry_number)}</td>
                        <td>${escapeHtml(row.description || row.entry.description || "—")}</td>
                        <td>${escapeHtml(opsAccountingPartyName(row.party_id))}</td>
                        <td>${opsAccountingMoney(row.debit)}</td>
                        <td>${opsAccountingMoney(row.credit)}</td>
                        <td>${opsAccountingBalanceText(row.balance)}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>` : '<p class="ops-muted">لا توجد حركة لهذا الحساب في الفترة المحددة.</p>';
        }

        $("opsLedgerApply").onclick = refresh;
        $("opsLedgerPrint").onclick = opsAccountingPrint;
        select.onchange = refresh;
        refresh();

    } catch (error) {
        $("opsLedgerTable").textContent = "تعذر تحميل أستاذ الحسابات: " + error.message;
    }
}

// ==========================================
// كشوف حساب العملاء والموردين
// ==========================================

async function opsPartyStatementsPage(partyId = "", from = "", to = "") {
    $("pageTitle").textContent = "كشوف حساب العملاء والموردين";

    $("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>كشوف حساب العملاء والموردين</h2>
          <p class="muted">كشف حركة الطرف والرصيد من القيود المرحلة</p>
        </div>
      </div>
      <div class="ops-card">
        <div class="ops-accounting-filters">
          <div class="ops-field">
            <label>العميل / المورد</label>
            <select id="opsStatementParty">
              <option value="">جارٍ تحميل الأطراف...</option>
            </select>
          </div>
          <div class="ops-field">
            <label>من تاريخ</label>
            <input id="opsStatementFrom" type="date" value="${escapeHtml(from)}">
          </div>
          <div class="ops-field">
            <label>إلى تاريخ</label>
            <input id="opsStatementTo" type="date" value="${escapeHtml(to)}">
          </div>
          <button id="opsStatementApply" class="ops-primary">عرض الكشف</button>
          <button id="opsStatementPrint" class="secondary">طباعة</button>
        </div>
        <div id="opsStatementSummary"></div>
        <div id="opsStatementTable">جارٍ تحميل الكشف...</div>
      </div>`;

    try {
        const data = await opsAccountingFetch();
        const select = $("opsStatementParty");

        select.innerHTML =
            '<option value="">اختر العميل أو المورد</option>' +
            data.parties.map(p =>
                `<option value="${p.id}">${escapeHtml(p.name)} (${p.party_type === "customer" ? "عميل" : p.party_type === "supplier" ? "مورد" : "عميل ومورد"})</option>`
            ).join("");

        select.value = partyId;

        function refresh() {
            const id = select.value;
            const start = $("opsStatementFrom").value;
            const end = $("opsStatementTo").value;
            const party = data.parties.find(p => p.id === id);

            if (!party) {
                $("opsStatementSummary").innerHTML = "";
                $("opsStatementTable").innerHTML =
                    '<p class="ops-muted">اختر طرفاً لعرض كشف حسابه.</p>';
                return;
            }

            const entries = new Map(data.entries.map(e => [e.id, e]));

            const rows = data.lines
                .filter(line => line.party_id === id)
                .map(line => ({...line, entry: entries.get(line.journal_entry_id)}))
                .filter(row =>
                    row.entry &&
                    (!start || row.entry.entry_date >= start) &&
                    (!end || row.entry.entry_date <= end)
                )
                .sort((a, b) =>
                    a.entry.entry_date.localeCompare(b.entry.entry_date) ||
                    a.entry.entry_number.localeCompare(b.entry.entry_number)
                );

            let balance = 0;
            rows.forEach(row => {
                balance += Number(row.debit || 0) - Number(row.credit || 0);
                row.balance = balance;
            });

            const total = opsAccountingTotals(rows);

            $("opsStatementSummary").innerHTML = `
              <div class="ops-report-stats">
                <div class="stat">
                  <small>الطرف</small>
                  <strong>${escapeHtml(party.name)}</strong>
                </div>
                <div class="stat">
                  <small>إجمالي المدين</small>
                  <strong>${opsAccountingMoney(total.debit)}</strong>
                </div>
                <div class="stat">
                  <small>إجمالي الدائن</small>
                  <strong>${opsAccountingMoney(total.credit)}</strong>
                </div>
                <div class="stat">
                  <small>صافي الحركة</small>
                  <strong>${opsAccountingBalanceText(balance)}</strong>
                </div>
              </div>`;

            $("opsStatementTable").innerHTML = rows.length ? `
              <div class="ops-scroll">
                <table class="ops-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>رقم القيد</th>
                      <th>الحساب</th>
                      <th>البيان</th>
                      <th>مدين</th>
                      <th>دائن</th>
                      <th>الرصيد</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rows.map(row => `
                      <tr>
                        <td>${escapeHtml(row.entry.entry_date)}</td>
                        <td>${escapeHtml(row.entry.entry_number)}</td>
                        <td>${escapeHtml(opsAccountingAccountName(row.account_id))}</td>
                        <td>${escapeHtml(row.description || row.entry.description || "—")}</td>
                        <td>${opsAccountingMoney(row.debit)}</td>
                        <td>${opsAccountingMoney(row.credit)}</td>
                        <td>${opsAccountingBalanceText(row.balance)}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>` : '<p class="ops-muted">لا توجد حركات مسجلة لهذا الطرف في الفترة المحددة.</p>';
        }

        $("opsStatementApply").onclick = refresh;
        $("opsStatementPrint").onclick = opsAccountingPrint;
        select.onchange = refresh;
        refresh();

    } catch (error) {
        $("opsStatementTable").textContent = "تعذر تحميل كشف الحساب: " + error.message;
    }
}

// ==========================================
// الخزينة الرئيسية
// ==========================================

async function opsCashboxPage(from = "", to = "") {
    $("pageTitle").textContent = "الخزينة الرئيسية";

    $("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>الخزينة الرئيسية</h2>
          <p class="muted">حركة حساب الخزينة 1110 من القيود المرحلة</p>
        </div>
      </div>
      <div class="ops-card">
        ${opsAccountingRange("opsCash", from, to)}
        <div id="opsCashSummary"></div>
        <div id="opsCashTable">جارٍ تحميل حركة الخزينة...</div>
      </div>`;

    try {
        const data = await opsAccountingFetch();
        const cash = data.accounts.find(a => String(a.code) === "1110");

        if (!cash) {
            $("opsCashTable").textContent = "حساب الخزينة الرئيسية 1110 غير موجود.";
            return;
        }

        const entries = new Map(data.entries.map(e => [e.id, e]));

        const rows = data.lines
            .filter(line => line.account_id === cash.id)
            .map(line => ({...line, entry: entries.get(line.journal_entry_id)}))
            .filter(row =>
                row.entry &&
                (!from || row.entry.entry_date >= from) &&
                (!to || row.entry.entry_date <= to)
            )
            .sort((a, b) =>
                a.entry.entry_date.localeCompare(b.entry.entry_date) ||
                a.entry.entry_number.localeCompare(b.entry.entry_number)
            );

        let balance = 0;
        rows.forEach(row => {
            balance += Number(row.debit || 0) - Number(row.credit || 0);
            row.balance = balance;
        });

        const total = opsAccountingTotals(rows);

        $("opsCashSummary").innerHTML = `
          <div class="ops-report-stats">
            <div class="stat">
              <small>حساب الخزينة</small>
              <strong>1110</strong>
            </div>
            <div class="stat">
              <small>إجمالي المقبوضات</small>
              <strong>${opsAccountingMoney(total.debit)}</strong>
            </div>
            <div class="stat">
              <small>إجمالي المدفوعات</small>
              <strong>${opsAccountingMoney(total.credit)}</strong>
            </div>
            <div class="stat">
              <small>صافي الحركة</small>
              <strong>${opsAccountingBalanceText(balance)}</strong>
            </div>
          </div>`;

        $("opsCashTable").innerHTML = rows.length ? `
          <div class="ops-scroll">
            <table class="ops-table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>رقم القيد</th>
                  <th>البيان</th>
                  <th>الطرف</th>
                  <th>مقبوضات</th>
                  <th>مدفوعات</th>
                  <th>الرصيد</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(row => `
                  <tr>
                    <td>${escapeHtml(row.entry.entry_date)}</td>
                    <td>${escapeHtml(row.entry.entry_number)}</td>
                    <td>${escapeHtml(row.description || row.entry.description || "—")}</td>
                    <td>${escapeHtml(opsAccountingPartyName(row.party_id))}</td>
                    <td>${opsAccountingMoney(row.debit)}</td>
                    <td>${opsAccountingMoney(row.credit)}</td>
                    <td>${opsAccountingBalanceText(row.balance)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>` : '<p class="ops-muted">لا توجد حركة مسجلة في الخزينة خلال هذه الفترة.</p>';

        $("opsCashApply").onclick = () =>
            opsCashboxPage($("opsCashFrom").value, $("opsCashTo").value);

        $("opsCashPrint").onclick = opsAccountingPrint;

    } catch (error) {
        $("opsCashTable").textContent = "تعذر تحميل الخزينة: " + error.message;
    }
}

// ==========================================
// ربط الشاشات بنظام التنقل الحالي
// ==========================================

const ops360RenderBeforeAccounting = render;

render = function() {
    if (!companyId) return ops360RenderBeforeAccounting();

    if (activeTab === "journal_entries") return opsJournalPage();
    if (activeTab === "general_ledger") return opsGeneralLedgerPage();
    if (activeTab === "party_statements") return opsPartyStatementsPage();
    if (activeTab === "cashbox") return opsCashboxPage();

    return ops360RenderBeforeAccounting();
};

// ================= END OPS360-ACCOUNTING-REPORTS-V1 =================

// ================= OPS360-COMPACT-NO-SCROLL-V1 =================
(function ops360CompactTablePagination() {
    const PAGE_SIZE = 10;

    function bindPagination(table) {
        if (
            table.closest(
                "#opsDocumentForm, #opsVoucherForm, #opsAccountingModal, #opsPrintArea"
            )
        ) return;

        const tbody = table.tBodies[0];
        if (!tbody || tbody.dataset.ops360Pagination === "1") return;

        const rows = Array.from(tbody.rows);
        tbody.dataset.ops360Pagination = "1";

        if (rows.length <= PAGE_SIZE) return;

        const host = table.closest(".ops-scroll") || table;
        const pager = document.createElement("div");

        pager.className = "ops-compact-pagination";

        let page = 0;
        const pages = Math.ceil(rows.length / PAGE_SIZE);

        const previous = document.createElement("button");
        previous.type = "button";
        previous.textContent = "السابق";
        previous.className = "secondary";

        const next = document.createElement("button");
        next.type = "button";
        next.textContent = "التالي";
        next.className = "secondary";

        const info = document.createElement("span");

        function drawPage() {
            const start = page * PAGE_SIZE;
            const end = Math.min(start + PAGE_SIZE, rows.length);

            rows.forEach((row, index) => {
                row.hidden = index < start || index >= end;
            });

            info.textContent =
                `صفحة ${page + 1} من ${pages} — عرض ${start + 1}-${end} من ${rows.length}`;

            previous.disabled = page === 0;
            next.disabled = page >= pages - 1;
        }

        previous.onclick = () => {
            if (page > 0) {
                page--;
                drawPage();
            }
        };

        next.onclick = () => {
            if (page < pages - 1) {
                page++;
                drawPage();
            }
        };

        pager.append(previous, info, next);
        host.insertAdjacentElement("afterend", pager);

        drawPage();
    }

    function refreshTables() {
        const root = document.getElementById("content");
        if (!root) return;

        root.querySelectorAll("table").forEach(bindPagination);
    }

    const root = document.getElementById("content");

    if (root) {
        refreshTables();

        const observer = new MutationObserver(() => {
            refreshTables();
        });

        observer.observe(root, {
            childList: true,
            subtree: true
        });
    }
})();
// ================= END OPS360-COMPACT-NO-SCROLL-V1 =================


// ================= OPS360-FINANCIAL-DASHBOARD-EXPORT-V1 =================

function opsFinancialToday() {
    const d = new Date();
    return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0")
    ].join("-");
}

function opsFinanceAccountMap(data, asOf = "") {
    const entries = new Map(data.entries.map(e => [e.id, e]));
    const balances = new Map();

    for (const line of data.lines) {
        const entry = entries.get(line.journal_entry_id);
        if (!entry) continue;
        if (asOf && entry.entry_date > asOf) continue;

        if (!balances.has(line.account_id)) {
            balances.set(line.account_id, {debit:0, credit:0});
        }

        const value = balances.get(line.account_id);
        value.debit += Number(line.debit || 0);
        value.credit += Number(line.credit || 0);
    }

    return balances;
}

function opsFinanceValue(account, value) {
    const debit = Number(value?.debit || 0);
    const credit = Number(value?.credit || 0);

    if (account.account_type === "asset" ||
        account.account_type === "expense") {
        return debit - credit;
    }

    return credit - debit;
}

function opsFinanceTotals(data, asOf = "") {
    const balances = opsFinanceAccountMap(data, asOf);

    const result = {
        assets: 0,
        liabilities: 0,
        equity: 0,
        revenue: 0,
        expenses: 0,
        profit: 0,
        cash: 0
    };

    for (const account of data.accounts) {
        const value = balances.get(account.id) || {debit:0, credit:0};
        const signed = opsFinanceValue(account, value);

        if (account.account_type === "asset") result.assets += signed;
        if (account.account_type === "liability") result.liabilities += signed;
        if (account.account_type === "equity") result.equity += signed;
        if (account.account_type === "revenue") result.revenue += signed;
        if (account.account_type === "expense") result.expenses += signed;

        if (String(account.code) === "1110") {
            result.cash = signed;
        }
    }

    result.profit = result.revenue - result.expenses;
    result.equityIncludingProfit = result.equity + result.profit;
    result.balanceDifference =
        result.assets -
        result.liabilities -
        result.equityIncludingProfit;

    return result;
}

// ==========================================
// 5) تصدير أي كشف أو جدول إلى Excel
// ==========================================

function opsExportCurrentScreenExcel() {
    const XLSXLib = window.XLSX;

    if (!XLSXLib) {
        return toast("مكتبة Excel غير جاهزة.");
    }

    const root = $("content");
    if (!root) return toast("لا توجد شاشة مفتوحة.");

    const tables = Array.from(root.querySelectorAll("table")).filter(table =>
        !table.closest(".ops-accounting-overlay") &&
        !table.closest("#opsPrintArea")
    );

    if (!tables.length) {
        return toast("لا توجد بيانات قابلة للتصدير في الشاشة الحالية.");
    }

    const workbook = XLSXLib.utils.book_new();
    let sheetCount = 0;

    for (const table of tables) {
        const aoa = [];

        const tableRows = Array.from(table.querySelectorAll("tr"));

        for (const row of tableRows) {
            const cells = Array.from(row.cells).map(cell =>
                String(cell.textContent || "").trim()
            );

            if (cells.some(value => value !== "")) {
                aoa.push(cells);
            }
        }

        if (!aoa.length) continue;

        const worksheet = XLSXLib.utils.aoa_to_sheet(aoa);
        worksheet["!rtl"] = true;

        const maxColumns = Math.max(...aoa.map(row => row.length));

        worksheet["!cols"] = Array.from(
            {length:maxColumns},
            () => ({wch:20})
        );

        sheetCount++;

        XLSXLib.utils.book_append_sheet(
            workbook,
            worksheet,
            ("كشف" + sheetCount).slice(0, 31)
        );
    }

    if (!sheetCount) {
        return toast("لا توجد سجلات لتصديرها.");
    }

    const title = ($("pageTitle")?.textContent || "OPS360")
        .replace(/[\\/:*?"<>|]/g, "-")
        .trim();

    const fileName = `${title}-${opsFinancialToday()}.xlsx`;

    XLSXLib.writeFile(workbook, fileName);

    toast("تم تصدير " + sheetCount + " كشف إلى Excel.");
}

function opsEnsureExportButton() {
    const root = $("content");
    if (!root || $("opsExportCurrentScreen")) return;

    const tables = Array.from(root.querySelectorAll("table")).filter(table =>
        !table.closest(".ops-accounting-overlay") &&
        !table.closest("#opsPrintArea")
    );

    if (!tables.length) return;

    const button = document.createElement("button");
    button.id = "opsExportCurrentScreen";
    button.type = "button";
    button.className = "ops-primary ops-export-button";
    button.textContent = "تصدير Excel";
    button.onclick = opsExportCurrentScreenExcel;

    const host = root.querySelector(".page-head");

    if (host) {
        host.appendChild(button);
    } else {
        root.insertBefore(button, root.firstChild);
    }
}

const opsExportObserver = new MutationObserver(() => {
    opsEnsureExportButton();
});

if ($("content")) {
    opsExportObserver.observe($("content"), {
        childList:true,
        subtree:true
    });

    opsEnsureExportButton();
}

// ==========================================
// 6) لوحة مالية داخل الصفحة الرئيسية
// ==========================================

async function opsFinancialDashboardLoad() {
    const target = $("opsFinancialDashboard");
    if (!target) return;

    try {
        const data = await opsAccountingFetch();
        const totals = opsFinanceTotals(data, opsFinancialToday());

        if (!$("opsFinancialDashboard")) return;

        $("opsDashAssets").textContent = opsAccountingMoney(totals.assets);
        $("opsDashLiabilities").textContent = opsAccountingMoney(totals.liabilities);
        $("opsDashEquity").textContent = opsAccountingMoney(totals.equityIncludingProfit);
        $("opsDashProfit").textContent = opsAccountingMoney(totals.profit);
        $("opsDashCash").textContent = opsAccountingMoney(totals.cash);
        $("opsDashEntries").textContent = data.entries.length;

        $("opsDashBalanceStatus").textContent =
            Math.abs(totals.balanceDifference) <= 0.01
                ? "متوازن"
                : "فرق " + opsAccountingMoney(totals.balanceDifference);

        $("opsDashBalanceStatus").className =
            Math.abs(totals.balanceDifference) <= 0.01
                ? "ops-finance-status good"
                : "ops-finance-status warning";

        const recent = [...data.entries].reverse().slice(0, 5);

        $("opsDashRecent").innerHTML = recent.length ? `
          <div class="ops-scroll">
            <table class="ops-table">
              <thead>
                <tr>
                  <th>رقم القيد</th>
                  <th>التاريخ</th>
                  <th>البيان</th>
                </tr>
              </thead>
              <tbody>
                ${recent.map(entry => `
                  <tr>
                    <td>${escapeHtml(entry.entry_number)}</td>
                    <td>${escapeHtml(entry.entry_date)}</td>
                    <td>${escapeHtml(entry.description || "—")}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>` : '<p class="ops-muted">لا توجد قيود مرحلة حتى الآن.</p>';

    } catch (error) {
        const message = $("opsDashRecent");
        if (message) {
            message.textContent = "تعذر تحميل المؤشرات المالية: " + error.message;
        }
    }
}

const opsDashboardBaseForFinancial = dashboard;

dashboard = function() {
    opsDashboardBaseForFinancial();

    $("content").insertAdjacentHTML("beforeend", `
      <section id="opsFinancialDashboard" class="ops-financial-dashboard">

        <div class="ops-financial-heading">
          <div>
            <h2>المركز المالي والتقارير</h2>
            <p>ملخص مباشر من القيود المحاسبية المرحلة</p>
          </div>
          <span id="opsDashBalanceStatus" class="ops-finance-status">جارٍ احتساب الأرصدة...</span>
        </div>

        <div class="ops-finance-cards">
          <div class="ops-finance-card asset">
            <small>إجمالي الأصول</small>
            <strong id="opsDashAssets">—</strong>
            <span>الأصول المدينة</span>
          </div>

          <div class="ops-finance-card liability">
            <small>الالتزامات</small>
            <strong id="opsDashLiabilities">—</strong>
            <span>الالتزامات الدائنة</span>
          </div>

          <div class="ops-finance-card equity">
            <small>حقوق الملكية شاملة الربح</small>
            <strong id="opsDashEquity">—</strong>
            <span>حقوق الملكية وصافي الأرباح</span>
          </div>

          <div class="ops-finance-card profit">
            <small>صافي الأرباح / الخسائر</small>
            <strong id="opsDashProfit">—</strong>
            <span>الإيرادات ناقص المصروفات</span>
          </div>

          <div class="ops-finance-card cash">
            <small>رصيد الخزينة</small>
            <strong id="opsDashCash">—</strong>
            <span>الحساب 1110</span>
          </div>

          <div class="ops-finance-card entries">
            <small>القيود المرحلة</small>
            <strong id="opsDashEntries">—</strong>
            <span>عدد القيود المحاسبية</span>
          </div>
        </div>

        <div class="ops-financial-shortcuts">
          <button data-ops-financial-tab="trial_balance">ميزان المراجعة</button>
          <button data-ops-financial-tab="income_statement">قائمة الدخل</button>
          <button data-ops-financial-tab="balance_sheet">المركز المالي</button>
          <button data-ops-financial-tab="general_ledger">أستاذ الحسابات</button>
          <button data-ops-financial-tab="journal_entries">دفتر اليومية</button>
          <button data-ops-financial-tab="cashbox">الخزينة</button>
        </div>

        <div class="ops-card">
          <div class="ops-head">
            <h3>أحدث القيود المحاسبية المرحلة</h3>
          </div>
          <div id="opsDashRecent">جارٍ تحميل البيانات...</div>
        </div>

      </section>
    `);

    document.querySelectorAll("[data-ops-financial-tab]").forEach(button => {
        button.onclick = () => {
            activeTab = button.dataset.opsFinancialTab;
            render();
        };
    });

    opsFinancialDashboardLoad();
};

// ==========================================
// 7) ميزان المراجعة
// ==========================================

async function opsTrialBalancePage(from = "", to = "") {
    $("pageTitle").textContent = "ميزان المراجعة";

    $("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>ميزان المراجعة</h2>
          <p class="muted">أرصدة أول المدة وحركة الفترة وأرصدة آخر المدة</p>
        </div>
      </div>

      <div class="ops-card">
        <div class="ops-accounting-filters">
          <div class="ops-field">
            <label>من تاريخ</label>
            <input id="opsTBFrom" type="date" value="${escapeHtml(from)}">
          </div>
          <div class="ops-field">
            <label>إلى تاريخ</label>
            <input id="opsTBTo" type="date" value="${escapeHtml(to)}">
          </div>
          <button id="opsTBApply" class="ops-primary">عرض الميزان</button>
          <button id="opsTBPrint" class="secondary">طباعة</button>
        </div>

        <div id="opsTBSummary"></div>
        <div id="opsTBTable">جارٍ تحميل ميزان المراجعة...</div>
      </div>`;

    try {
        const data = await opsAccountingFetch();
        const entries = new Map(data.entries.map(e => [e.id, e]));
        const totals = new Map();

        for (const account of data.accounts) {
            totals.set(account.id, {
                openingDebit:0,
                openingCredit:0,
                periodDebit:0,
                periodCredit:0
            });
        }

        for (const line of data.lines) {
            const entry = entries.get(line.journal_entry_id);
            if (!entry) continue;

            const value = totals.get(line.account_id);
            if (!value) continue;

            const debit = Number(line.debit || 0);
            const credit = Number(line.credit || 0);
            const date = entry.entry_date;

            if (from && date < from) {
                value.openingDebit += debit;
                value.openingCredit += credit;
            } else if ((!to || date <= to) && (!from || date >= from)) {
                value.periodDebit += debit;
                value.periodCredit += credit;
            }
        }

        const rows = data.accounts.map(account => {
            const value = totals.get(account.id);

            const openingNet = value.openingDebit - value.openingCredit;
            const closingNet =
                openingNet + value.periodDebit - value.periodCredit;

            return {
                account,
                ...value,
                openingDebitBalance:Math.max(openingNet, 0),
                openingCreditBalance:Math.max(-openingNet, 0),
                closingDebit:Math.max(closingNet, 0),
                closingCredit:Math.max(-closingNet, 0)
            };
        }).filter(row =>
            row.account.is_active !== false ||
            row.openingDebit || row.openingCredit ||
            row.periodDebit || row.periodCredit
        ).sort((a, b) =>
            String(a.account.code).localeCompare(String(b.account.code))
        );

        const sum = rows.reduce((s, row) => {
            s.openingDebit += row.openingDebitBalance;
            s.openingCredit += row.openingCreditBalance;
            s.periodDebit += row.periodDebit;
            s.periodCredit += row.periodCredit;
            s.closingDebit += row.closingDebit;
            s.closingCredit += row.closingCredit;
            return s;
        }, {
            openingDebit:0, openingCredit:0,
            periodDebit:0, periodCredit:0,
            closingDebit:0, closingCredit:0
        });

        $("opsTBSummary").innerHTML = `
          <div class="ops-report-stats">
            <div class="stat">
              <small>عدد الحسابات</small>
              <strong>${rows.length}</strong>
            </div>
            <div class="stat">
              <small>إجمالي حركة المدين</small>
              <strong>${opsAccountingMoney(sum.periodDebit)}</strong>
            </div>
            <div class="stat">
              <small>إجمالي حركة الدائن</small>
              <strong>${opsAccountingMoney(sum.periodCredit)}</strong>
            </div>
            <div class="stat">
              <small>فرق ميزان المراجعة</small>
              <strong>${opsAccountingMoney(sum.closingDebit - sum.closingCredit)}</strong>
            </div>
          </div>`;

        $("opsTBTable").innerHTML = rows.length ? `
          <div class="ops-scroll">
            <table class="ops-table">
              <thead>
                <tr>
                  <th>الكود</th>
                  <th>الحساب</th>
                  <th>أول المدة مدين</th>
                  <th>أول المدة دائن</th>
                  <th>حركة مدين</th>
                  <th>حركة دائن</th>
                  <th>آخر المدة مدين</th>
                  <th>آخر المدة دائن</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(row => `
                  <tr>
                    <td>${escapeHtml(row.account.code)}</td>
                    <td>${escapeHtml(row.account.name)}</td>
                    <td>${opsAccountingMoney(row.openingDebitBalance)}</td>
                    <td>${opsAccountingMoney(row.openingCreditBalance)}</td>
                    <td>${opsAccountingMoney(row.periodDebit)}</td>
                    <td>${opsAccountingMoney(row.periodCredit)}</td>
                    <td>${opsAccountingMoney(row.closingDebit)}</td>
                    <td>${opsAccountingMoney(row.closingCredit)}</td>
                  </tr>
                `).join("")}
              </tbody>
              <tfoot>
                <tr>
                  <th colspan="2">الإجمالي</th>
                  <th>${opsAccountingMoney(sum.openingDebit)}</th>
                  <th>${opsAccountingMoney(sum.openingCredit)}</th>
                  <th>${opsAccountingMoney(sum.periodDebit)}</th>
                  <th>${opsAccountingMoney(sum.periodCredit)}</th>
                  <th>${opsAccountingMoney(sum.closingDebit)}</th>
                  <th>${opsAccountingMoney(sum.closingCredit)}</th>
                </tr>
              </tfoot>
            </table>
          </div>` : '<p class="ops-muted">لا توجد حسابات أو قيود مسجلة.</p>';

        $("opsTBApply").onclick = () =>
            opsTrialBalancePage($("opsTBFrom").value, $("opsTBTo").value);

        $("opsTBPrint").onclick = opsAccountingPrint;

    } catch (error) {
        $("opsTBTable").textContent = "تعذر تحميل ميزان المراجعة: " + error.message;
    }
}

// ==========================================
// 8) قائمة الدخل
// ==========================================

async function opsIncomeStatementPage(from = "", to = "") {
    $("pageTitle").textContent = "قائمة الدخل";

    $("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>قائمة الدخل</h2>
          <p class="muted">الإيرادات والمصروفات وصافي الربح أو الخسارة</p>
        </div>
      </div>

      <div class="ops-card">
        <div class="ops-accounting-filters">
          <div class="ops-field">
            <label>من تاريخ</label>
            <input id="opsISFrom" type="date" value="${escapeHtml(from)}">
          </div>
          <div class="ops-field">
            <label>إلى تاريخ</label>
            <input id="opsISTo" type="date" value="${escapeHtml(to)}">
          </div>
          <button id="opsISApply" class="ops-primary">عرض القائمة</button>
          <button id="opsISPrint" class="secondary">طباعة</button>
        </div>

        <div id="opsISSummary"></div>
        <div id="opsISTable">جارٍ تحميل قائمة الدخل...</div>
      </div>`;

    try {
        const data = await opsAccountingFetch();
        const entries = new Map(data.entries.map(e => [e.id, e]));
        const balances = new Map();

        for (const account of data.accounts) {
            balances.set(account.id, {debit:0, credit:0});
        }

        for (const line of data.lines) {
            const entry = entries.get(line.journal_entry_id);
            if (!entry) continue;

            if (from && entry.entry_date < from) continue;
            if (to && entry.entry_date > to) continue;

            const value = balances.get(line.account_id);
            if (!value) continue;

            value.debit += Number(line.debit || 0);
            value.credit += Number(line.credit || 0);
        }

        const rows = data.accounts
            .filter(account =>
                account.account_type === "revenue" ||
                account.account_type === "expense"
            )
            .map(account => {
                const value = balances.get(account.id) || {debit:0, credit:0};
                return {
                    account,
                    debit:value.debit,
                    credit:value.credit,
                    amount:opsFinanceValue(account, value)
                };
            })
            .filter(row => row.amount !== 0 || row.debit !== 0 || row.credit !== 0)
            .sort((a,b) =>
                String(a.account.code).localeCompare(String(b.account.code))
            );

        const revenueRows = rows.filter(r => r.account.account_type === "revenue");
        const expenseRows = rows.filter(r => r.account.account_type === "expense");

        const revenue = revenueRows.reduce((s,r) => s + r.amount, 0);
        const expenses = expenseRows.reduce((s,r) => s + r.amount, 0);
        const profit = revenue - expenses;

        $("opsISSummary").innerHTML = `
          <div class="ops-report-stats">
            <div class="stat">
              <small>إجمالي الإيرادات</small>
              <strong>${opsAccountingMoney(revenue)}</strong>
            </div>
            <div class="stat">
              <small>إجمالي المصروفات</small>
              <strong>${opsAccountingMoney(expenses)}</strong>
            </div>
            <div class="stat">
              <small>${profit >= 0 ? "صافي الربح" : "صافي الخسارة"}</small>
              <strong>${opsAccountingMoney(Math.abs(profit))}</strong>
            </div>
            <div class="stat">
              <small>عدد الحسابات المتحركة</small>
              <strong>${rows.length}</strong>
            </div>
          </div>`;

        $("opsISTable").innerHTML = rows.length ? `
          <div class="ops-scroll">
            <table class="ops-table">
              <thead>
                <tr>
                  <th>النوع</th>
                  <th>كود الحساب</th>
                  <th>الحساب</th>
                  <th>مدين</th>
                  <th>دائن</th>
                  <th>صافي القيمة</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(row => `
                  <tr>
                    <td>${row.account.account_type === "revenue" ? "إيراد" : "مصروف"}</td>
                    <td>${escapeHtml(row.account.code)}</td>
                    <td>${escapeHtml(row.account.name)}</td>
                    <td>${opsAccountingMoney(row.debit)}</td>
                    <td>${opsAccountingMoney(row.credit)}</td>
                    <td>${opsAccountingMoney(row.amount)}</td>
                  </tr>
                `).join("")}
              </tbody>
              <tfoot>
                <tr>
                  <th colspan="5">صافي ${profit >= 0 ? "الربح" : "الخسارة"}</th>
                  <th>${opsAccountingMoney(Math.abs(profit))}</th>
                </tr>
              </tfoot>
            </table>
          </div>` : '<p class="ops-muted">لا توجد إيرادات أو مصروفات مرحلة في الفترة المحددة.</p>';

        $("opsISApply").onclick = () =>
            opsIncomeStatementPage($("opsISFrom").value, $("opsISTo").value);

        $("opsISPrint").onclick = opsAccountingPrint;

    } catch(error) {
        $("opsISTable").textContent = "تعذر تحميل قائمة الدخل: " + error.message;
    }
}

// ==========================================
// 9) قائمة المركز المالي
// ==========================================

async function opsBalanceSheetPage(asOf = opsFinancialToday()) {
    $("pageTitle").textContent = "قائمة المركز المالي";

    $("content").innerHTML = `
      <div class="page-head">
        <div>
          <h2>قائمة المركز المالي</h2>
          <p class="muted">الأصول والالتزامات وحقوق الملكية حتى تاريخ محدد</p>
        </div>
      </div>

      <div class="ops-card">
        <div class="ops-accounting-filters">
          <div class="ops-field">
            <label>حتى تاريخ</label>
            <input id="opsBSDate" type="date" value="${escapeHtml(asOf)}">
          </div>
          <button id="opsBSApply" class="ops-primary">عرض المركز المالي</button>
          <button id="opsBSPrint" class="secondary">طباعة</button>
        </div>

        <div id="opsBSSummary"></div>
        <div id="opsBSTable">جارٍ تحميل المركز المالي...</div>
      </div>`;

    try {
        const data = await opsAccountingFetch();
        const balances = opsFinanceAccountMap(data, asOf);

        const sections = {
            asset: [],
            liability: [],
            equity: []
        };

        for (const account of data.accounts) {
            if (!sections[account.account_type]) continue;

            const value = balances.get(account.id) || {debit:0, credit:0};
            const amount = opsFinanceValue(account, value);

            sections[account.account_type].push({
                account,
                amount
            });
        }

        const sumSection = list =>
            list.reduce((sum,row) => sum + row.amount, 0);

        const assets = sumSection(sections.asset);
        const liabilities = sumSection(sections.liability);
        const equity = sumSection(sections.equity);

        const revenue = data.accounts
            .filter(a => a.account_type === "revenue")
            .reduce((sum,a) => {
                const value = balances.get(a.id) || {debit:0, credit:0};
                return sum + opsFinanceValue(a, value);
            },0);

        const expenses = data.accounts
            .filter(a => a.account_type === "expense")
            .reduce((sum,a) => {
                const value = balances.get(a.id) || {debit:0, credit:0};
                return sum + opsFinanceValue(a, value);
            },0);

        const accumulatedProfit = revenue - expenses;
        const totalEquity = equity + accumulatedProfit;
        const totalLiabilitiesEquity = liabilities + totalEquity;
        const difference = assets - totalLiabilitiesEquity;

        $("opsBSSummary").innerHTML = `
          <div class="ops-report-stats">
            <div class="stat">
              <small>إجمالي الأصول</small>
              <strong>${opsAccountingMoney(assets)}</strong>
            </div>
            <div class="stat">
              <small>إجمالي الالتزامات</small>
              <strong>${opsAccountingMoney(liabilities)}</strong>
            </div>
            <div class="stat">
              <small>حقوق الملكية والأرباح</small>
              <strong>${opsAccountingMoney(totalEquity)}</strong>
            </div>
            <div class="stat">
              <small>فرق المركز المالي</small>
              <strong>${opsAccountingMoney(difference)}</strong>
            </div>
          </div>`;

        const allRows = [
            ...sections.asset.map(r => ({...r, section:"الأصول"})),
            ...sections.liability.map(r => ({...r, section:"الالتزامات"})),
            ...sections.equity.map(r => ({...r, section:"حقوق الملكية"})),
            {
                section:"الأرباح",
                account:{code:"—",name:"الأرباح المتراكمة"},
                amount:accumulatedProfit
            }
        ];

        $("opsBSTable").innerHTML = `
          <div class="ops-scroll">
            <table class="ops-table">
              <thead>
                <tr>
                  <th>التصنيف</th>
                  <th>كود الحساب</th>
                  <th>الحساب</th>
                  <th>الرصيد</th>
                </tr>
              </thead>
              <tbody>
                ${allRows.map(row => `
                  <tr>
                    <td>${row.section}</td>
                    <td>${escapeHtml(row.account.code)}</td>
                    <td>${escapeHtml(row.account.name)}</td>
                    <td>${opsAccountingMoney(row.amount)}</td>
                  </tr>
                `).join("")}
                <tr>
                  <th colspan="3">إجمالي الأصول</th>
                  <th>${opsAccountingMoney(assets)}</th>
                </tr>
                <tr>
                  <th colspan="3">إجمالي الالتزامات وحقوق الملكية والأرباح</th>
                  <th>${opsAccountingMoney(totalLiabilitiesEquity)}</th>
                </tr>
                <tr>
                  <th colspan="3">فرق المركز المالي</th>
                  <th>${opsAccountingMoney(difference)}</th>
                </tr>
              </tbody>
            </table>
          </div>`;

        $("opsBSApply").onclick = () =>
            opsBalanceSheetPage($("opsBSDate").value);

        $("opsBSPrint").onclick = opsAccountingPrint;

    } catch(error) {
        $("opsBSTable").textContent = "تعذر تحميل المركز المالي: " + error.message;
    }
}

// ==========================================
// 10) ربط القوائم المالية بالتنقل
// ==========================================

const opsRenderBeforeFinancialStatements = render;

render = function() {
    if (!companyId) return opsRenderBeforeFinancialStatements();

    if (activeTab === "trial_balance") return opsTrialBalancePage();
    if (activeTab === "income_statement") return opsIncomeStatementPage();
    if (activeTab === "balance_sheet") return opsBalanceSheetPage();

    return opsRenderBeforeFinancialStatements();
};

// ================= END OPS360-FINANCIAL-DASHBOARD-EXPORT-V1 =================

// ================= OPS360-MANUAL-JOURNAL-POPUP-V3 =================

const opsJournalPageOriginalManualV3 = opsJournalPage;

opsJournalPage = async function(from = "", to = "") {
    await opsJournalPageOriginalManualV3(from, to);

    const content = $("content");
    if (!content) return;

    let modal = $("opsManualJournalModal");

    if (!modal) {
        modal = document.createElement("div");
        modal.id = "opsManualJournalModal";
        content.appendChild(modal);
    }

    const head = content.querySelector(".page-head");

    if (head && !$("opsNewManualJournal")) {
        const button = document.createElement("button");
        button.id = "opsNewManualJournal";
        button.className = "ops-primary";
        button.textContent = "＋ إضافة قيد";
        button.onclick = opsManualJournalFormV3;
        head.appendChild(button);
    }
};

function opsManualJournalRefreshPartyV3(row) {
    const accountId = row.querySelector("[data-manual-account]").value;
    const partySelect = row.querySelector("[data-manual-party]");

    const account = (opsAccountingData?.accounts || []).find(
        a => a.id === accountId
    );

    const code = String(account?.code || "");
    let parties = [];
    let required = false;
    let placeholder = "بدون طرف";

    if (code === "1130") {
        required = true;
        placeholder = "اختر العميل";
        parties = (opsAccountingData.parties || []).filter(p =>
            p.is_active !== false &&
            ["customer", "both"].includes(p.party_type)
        );
    } else if (code === "2110") {
        required = true;
        placeholder = "اختر المورد";
        parties = (opsAccountingData.parties || []).filter(p =>
            p.is_active !== false &&
            ["supplier", "both"].includes(p.party_type)
        );
    }

    partySelect.innerHTML =
        `<option value="">${placeholder}</option>` +
        parties.map(p =>
            `<option value="${p.id}">${escapeHtml(p.name)}</option>`
        ).join("");

    partySelect.disabled = !required;
    partySelect.required = required;
}

function opsManualJournalRecalcV3() {
    const rows = Array.from(
        document.querySelectorAll(
            "#opsManualJournalLines .ops-manual-journal-line"
        )
    );

    let debit = 0;
    let credit = 0;

    rows.forEach(row => {
        debit += Number(row.querySelector("[data-manual-debit]").value || 0);
        credit += Number(row.querySelector("[data-manual-credit]").value || 0);
    });

    if ($("opsManualDebitTotal")) {
        $("opsManualDebitTotal").textContent = opsAccountingMoney(debit);
    }

    if ($("opsManualCreditTotal")) {
        $("opsManualCreditTotal").textContent = opsAccountingMoney(credit);
    }

    if ($("opsManualDifference")) {
        $("opsManualDifference").textContent =
            opsAccountingMoney(Math.abs(debit - credit));

        $("opsManualDifference").className =
            Math.abs(debit - credit) <= 0.01
                ? "ops-manual-balanced"
                : "ops-manual-unbalanced";
    }

    if ($("opsManualLineCount")) {
        $("opsManualLineCount").textContent = rows.length;
    }
}

function opsManualJournalAddLineV3() {
    const container = $("opsManualJournalLines");
    if (!container) return;

    const accounts = (opsAccountingData?.accounts || [])
        .filter(a => a.is_active !== false);

    const options = accounts.map(a =>
        `<option value="${a.id}">${escapeHtml(String(a.code) + " - " + a.name)}</option>`
    ).join("");

    const row = document.createElement("div");
    row.className = "ops-manual-journal-line";

    row.innerHTML = `
      <div class="ops-field">
        <label>الحساب</label>
        <select data-manual-account>
          <option value="">اختر الحساب</option>
          ${options}
        </select>
      </div>

      <div class="ops-field">
        <label>الطرف</label>
        <select data-manual-party disabled>
          <option value="">بدون طرف</option>
        </select>
      </div>

      <div class="ops-field">
        <label>البيان</label>
        <input data-manual-description placeholder="بيان السطر">
      </div>

      <div class="ops-field">
        <label>مدين</label>
        <input data-manual-debit type="number" min="0" step="0.01">
      </div>

      <div class="ops-field">
        <label>دائن</label>
        <input data-manual-credit type="number" min="0" step="0.01">
      </div>

      <div class="ops-field">
        <label>حذف</label>
        <button type="button" class="secondary" data-manual-remove>✕</button>
      </div>`;

    container.appendChild(row);

    row.querySelector("[data-manual-account]").onchange =
        () => opsManualJournalRefreshPartyV3(row);

    row.querySelector("[data-manual-debit]").oninput =
    row.querySelector("[data-manual-credit]").oninput =
        opsManualJournalRecalcV3;

    row.querySelector("[data-manual-remove]").onclick = () => {
        row.remove();
        opsManualJournalRecalcV3();
    };

    opsManualJournalRefreshPartyV3(row);
    opsManualJournalRecalcV3();
}

async function opsManualJournalFormV3() {
    try {
        await opsAccountingFetch();

        const modal = $("opsManualJournalModal");
        if (!modal) throw new Error("مكان النافذة غير موجود.");

        modal.innerHTML = `
          <div class="ops-manual-journal-overlay" id="opsManualJournalOverlay">
            <div class="ops-card ops-manual-journal-dialog" role="dialog">

              <div class="ops-head">
                <div>
                  <h2>إضافة قيد يومية</h2>
                  <p class="ops-muted">قيد محاسبي يدوي</p>
                </div>
                <button type="button" id="opsManualCloseV3" class="secondary">
                  إغلاق ✕
                </button>
              </div>

              <div class="ops-manual-journal-header">
                <div class="ops-field">
                  <label>التاريخ</label>
                  <input id="opsManualDateV3" type="date" value="${opsFinancialToday()}">
                </div>
                <div class="ops-field">
                  <label>البيان العام</label>
                  <input id="opsManualDescriptionV3" placeholder="بيان القيد">
                </div>
              </div>

              <div class="ops-manual-lines-heading">
                <h3>تفاصيل القيد</h3>
                <button type="button" id="opsManualAddLineV3" class="secondary">
                  ＋ إضافة سطر
                </button>
              </div>

              <div class="ops-manual-journal-columns">
                <span>الحساب</span>
                <span>الطرف</span>
                <span>البيان</span>
                <span>مدين</span>
                <span>دائن</span>
                <span></span>
              </div>

              <div id="opsManualJournalLines"></div>

              <div class="ops-manual-journal-totals">
                <div>
                  <small>عدد السطور</small>
                  <strong id="opsManualLineCount">0</strong>
                </div>
                <div>
                  <small>إجمالي المدين</small>
                  <strong id="opsManualDebitTotal">0.00</strong>
                </div>
                <div>
                  <small>إجمالي الدائن</small>
                  <strong id="opsManualCreditTotal">0.00</strong>
                </div>
                <div>
                  <small>الفرق</small>
                  <strong id="opsManualDifference" class="ops-manual-unbalanced">0.00</strong>
                </div>
              </div>

              <div class="ops-manual-journal-actions">
                <button type="button" id="opsManualSaveV3" class="ops-primary">
                  حفظ وترحيل القيد
                </button>
                <button type="button" id="opsManualCancelV3" class="secondary">
                  إلغاء
                </button>
              </div>

            </div>
          </div>`;

        $("opsManualCloseV3").onclick =
        $("opsManualCancelV3").onclick = () => {
            modal.innerHTML = "";
        };

        $("opsManualAddLineV3").onclick = opsManualJournalAddLineV3;
        $("opsManualSaveV3").onclick = opsManualJournalSaveV3;

        $("opsManualJournalOverlay").onclick = event => {
            if (event.target.id === "opsManualJournalOverlay") {
                modal.innerHTML = "";
            }
        };

        opsManualJournalAddLineV3();
        opsManualJournalAddLineV3();

    } catch(error) {
        toast("تعذر فتح القيد: " + error.message);
    }
}

async function opsManualJournalSaveV3() {
    const button = $("opsManualSaveV3");
    if (!button || button.disabled) return;

    const date = $("opsManualDateV3").value;
    const description = $("opsManualDescriptionV3").value.trim();

    if (!date) return toast("حدد تاريخ القيد.");
    if (!description) return toast("اكتب البيان العام.");

    const rows = Array.from(
        document.querySelectorAll(
            "#opsManualJournalLines .ops-manual-journal-line"
        )
    );

    if (rows.length < 2) {
        return toast("القيد يحتاج سطرين على الأقل.");
    }

    const lines = [];

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];

        const accountId = row.querySelector("[data-manual-account]").value;
        const partyId = row.querySelector("[data-manual-party]").value || null;

        const debit = Number(row.querySelector("[data-manual-debit]").value || 0);
        const credit = Number(row.querySelector("[data-manual-credit]").value || 0);

        const lineDescription =
            row.querySelector("[data-manual-description]").value.trim();

        if (!accountId) return toast(`اختر الحساب في السطر ${i + 1}.`);

        if (!Number.isFinite(debit) || !Number.isFinite(credit) ||
            debit < 0 || credit < 0) {
            return toast(`راجع المبالغ في السطر ${i + 1}.`);
        }

        if ((debit > 0 && credit > 0) ||
            (debit === 0 && credit === 0)) {
            return toast(`حدد مدين أو دائن فقط في السطر ${i + 1}.`);
        }

        const account = (opsAccountingData.accounts || []).find(a =>
            a.id === accountId && a.is_active !== false
        );

        if (!account) return toast(`الحساب في السطر ${i + 1} غير صالح.`);

        const code = String(account.code || "");

        if (code === "1130" || code === "2110") {
            if (!partyId) return toast(`حدد الطرف في السطر ${i + 1}.`);

            const party = (opsAccountingData.parties || []).find(p =>
                p.id === partyId && p.is_active !== false
            );

            if (!party) return toast(`الطرف في السطر ${i + 1} غير صالح.`);

            if (code === "1130" &&
                !["customer", "both"].includes(party.party_type)) {
                return toast("الحساب المختار يحتاج عميلاً.");
            }

            if (code === "2110" &&
                !["supplier", "both"].includes(party.party_type)) {
                return toast("الحساب المختار يحتاج مورداً.");
            }

        } else if (partyId) {
            return toast("لا تربط طرفاً بحساب آخر غير العملاء أو الموردين.");
        }

        lines.push({
            company_id: companyId,
            account_id: accountId,
            party_id: partyId,
            description: lineDescription || description,
            debit,
            credit
        });
    }

    const totalDebit = lines.reduce((s, x) => s + x.debit, 0);
    const totalCredit = lines.reduce((s, x) => s + x.credit, 0);

    if (totalDebit <= 0 || totalCredit <= 0) {
        return toast("يجب وجود مبالغ مدينة ودائنة.");
    }

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
        return toast("القيد غير متوازن. الفرق: " +
            opsAccountingMoney(Math.abs(totalDebit - totalCredit)));
    }

    button.disabled = true;
    button.textContent = "جارٍ الحفظ والترحيل...";

    let journalId = null;

    try {
        const random = window.crypto?.randomUUID
            ? window.crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()
            : Math.random().toString(36).slice(2, 12).toUpperCase();

        const entryNumber = "MAN-" + date.replace(/-/g, "") + "-" + random;

        const {data: header, error: headerError} = await db
            .from("journal_entries")
            .insert({
                company_id: companyId,
                entry_number: entryNumber,
                entry_date: date,
                description,
                source_type: "manual",
                source_id: null,
                status: "draft",
                created_by: currentUser?.id || null
            })
            .select("id")
            .single();

        if (headerError) throw new Error(headerError.message);

        journalId = header.id;

        const {error: lineError} = await db
            .from("journal_lines")
            .insert(lines.map(line => ({
                ...line,
                journal_entry_id: journalId
            })));

        if (lineError) throw new Error(lineError.message);

        const {data: posted, error: postError} = await db
            .from("journal_entries")
            .update({status:"posted"})
            .eq("id", journalId)
            .eq("company_id", companyId)
            .eq("status", "draft")
            .select("id")
            .maybeSingle();

        if (postError) throw new Error(postError.message);
        if (!posted) throw new Error("لم يتم تأكيد ترحيل القيد.");

        toast("تم حفظ وترحيل القيد اليدوي.");
        $("opsManualJournalModal").innerHTML = "";
        await opsJournalPage();

    } catch(error) {
        if (journalId) {
            const {error: cleanupError} = await db
                .from("journal_entries")
                .delete()
                .eq("id", journalId)
                .eq("company_id", companyId)
                .eq("status", "draft");

            if (cleanupError) {
                toast("تعذر الترحيل: " + error.message +
                    " — توجد مسودة تحتاج مراجعة: " + journalId);
                return;
            }
        }

        toast("تعذر حفظ القيد: " + error.message);

    } finally {
        if ($("opsManualSaveV3")) {
            $("opsManualSaveV3").disabled = false;
            $("opsManualSaveV3").textContent = "حفظ وترحيل القيد";
        }
    }
}

// ================= END OPS360-MANUAL-JOURNAL-POPUP-V3 =================

// ================= OPS360-WAREHOUSE-TRANSFER-V2 =================

let opsTransferStocksV2 = {};

function opsTransferCloseV2(){
  document.getElementById("opsTransferModalV2")?.remove();
}

async function opsTransferOpenV2(){
  try{
    await opsLoadLists();

    if(!opsWarehouses || opsWarehouses.length < 2){
      toast("يجب إضافة مخزنين نشطين على الأقل.");
      return;
    }

    const modal=document.createElement("div");
    modal.id="opsTransferModalV2";

    modal.innerHTML =
      '<div class="ops-transfer-overlay-v2">' +
        '<section class="ops-transfer-window-v2" dir="rtl">' +
          '<div class="ops-transfer-title-v2">' +
            '<div><h2>تحويل بين المخازن</h2><p>تحويل الأصناف من مخزن إلى مخزن آخر</p></div>' +
            '<button type="button" id="opsTransferCloseV2">×</button>' +
          '</div>' +
          '<div class="ops-transfer-grid-v2">' +
            '<label>مخزن المصدر<select id="opsTransferFromV2"></select></label>' +
            '<label>مخزن الوجهة<select id="opsTransferToV2"></select></label>' +
            '<label>تاريخ التحويل<input id="opsTransferDateV2" type="date"></label>' +
            '<label>ملاحظات<input id="opsTransferNotesV2" type="text" placeholder="ملاحظات اختيارية"></label>' +
          '</div>' +
          '<div class="ops-transfer-title-v2"><h3>الأصناف</h3><button type="button" id="opsTransferAddV2">＋ إضافة صنف</button></div>' +
          '<div class="ops-transfer-scroll-v2">' +
            '<table><thead><tr><th>الصنف</th><th>المتاح</th><th>الكمية المحولة</th><th></th></tr></thead>' +
            '<tbody id="opsTransferBodyV2"></tbody></table>' +
          '</div>' +
          '<div class="ops-transfer-footer-v2">' +
            '<span id="opsTransferCountV2">عدد الأصناف: 0</span>' +
            '<div><button type="button" id="opsTransferCancelV2" class="secondary">إلغاء</button>' +
            '<button type="button" id="opsTransferSaveV2" class="ops-primary">اعتماد التحويل</button></div>' +
          '</div>' +
        '</section>' +
      '</div>';

    document.body.appendChild(modal);

    const from=document.getElementById("opsTransferFromV2");
    const to=document.getElementById("opsTransferToV2");

    const options=opsWarehouses.map(w =>
      '<option value="' + escapeHtml(w.id) + '">' +
      escapeHtml(w.name) + ' - ' + escapeHtml(w.code) +
      '</option>'
    ).join("");

    from.innerHTML=options;
    to.innerHTML='<option value="">اختر المخزن المستلم</option>'+options;

    document.getElementById("opsTransferDateV2").value=
      new Date().toLocaleDateString("en-CA");

    document.getElementById("opsTransferCloseV2").onclick=opsTransferCloseV2;
    document.getElementById("opsTransferCancelV2").onclick=opsTransferCloseV2;
    document.getElementById("opsTransferAddV2").onclick=opsTransferAddLineV2;
    document.getElementById("opsTransferSaveV2").onclick=opsTransferSaveV2;

    from.onchange=opsTransferLoadStocksV2;

    await opsTransferLoadStocksV2();
    opsTransferAddLineV2();

  }catch(e){
    toast(e.message || "تعذر فتح نافذة التحويل.");
  }
}

async function opsTransferLoadStocksV2(){
  const from=document.getElementById("opsTransferFromV2");
  if(!from)return;

  const {data,error}=await db.from("warehouse_stocks")
    .select("item_id,quantity,average_cost")
    .eq("company_id",companyId)
    .eq("warehouse_id",from.value);

  if(error){
    toast(error.message);
    return;
  }

  opsTransferStocksV2={};
  (data||[]).forEach(r=>{
    opsTransferStocksV2[r.item_id]=r;
  });

  document.querySelectorAll("#opsTransferBodyV2 tr").forEach(tr=>{
    opsTransferUpdateLineV2(tr);
  });
}

function opsTransferAddLineV2(){
  const body=document.getElementById("opsTransferBodyV2");
  if(!body)return;

  const tr=document.createElement("tr");

  const itemOptions=opsItems.map(item =>
    '<option value="' + escapeHtml(item.id) + '">' +
    escapeHtml(item.name) + ' - ' + escapeHtml(item.code) +
    '</option>'
  ).join("");

  tr.innerHTML =
    '<td><select class="ops-transfer-item-v2"><option value="">اختر الصنف</option>' +
    itemOptions + '</select></td>' +
    '<td class="ops-transfer-available-v2">—</td>' +
    '<td><input class="ops-transfer-qty-v2" type="number" min="0.001" step="0.001" placeholder="الكمية"></td>' +
    '<td><button type="button" class="ops-transfer-delete-v2">حذف</button></td>';

  body.appendChild(tr);

  tr.querySelector(".ops-transfer-item-v2").onchange=()=>{
    opsTransferUpdateLineV2(tr);
  };

  tr.querySelector(".ops-transfer-delete-v2").onclick=()=>{
    tr.remove();
    opsTransferCountV2();
  };

  opsTransferCountV2();
}

function opsTransferUpdateLineV2(tr){
  const itemId=tr.querySelector(".ops-transfer-item-v2").value;
  const stock=opsTransferStocksV2[itemId];
  const available=Number(stock?.quantity||0);

  tr.querySelector(".ops-transfer-available-v2").textContent=
    itemId ? available.toLocaleString("en-US",{maximumFractionDigits:3}) : "—";

  tr.querySelector(".ops-transfer-qty-v2").max=available;
}

function opsTransferCountV2(){
  const count=document.querySelectorAll("#opsTransferBodyV2 tr").length;
  const el=document.getElementById("opsTransferCountV2");
  if(el)el.textContent="عدد الأصناف: "+count;
}

async function opsTransferSaveV2(){
  const button=document.getElementById("opsTransferSaveV2");
  if(!button)return;

  const from=document.getElementById("opsTransferFromV2").value;
  const to=document.getElementById("opsTransferToV2").value;
  const date=document.getElementById("opsTransferDateV2").value;
  const notes=document.getElementById("opsTransferNotesV2").value.trim();

  if(!from || !to || from===to){
    toast("اختر مخزنين مختلفين.");
    return;
  }

  if(!date){
    toast("حدد تاريخ التحويل.");
    return;
  }

  const rows=[...document.querySelectorAll("#opsTransferBodyV2 tr")];
  if(!rows.length){
    toast("أضف صنفاً واحداً على الأقل.");
    return;
  }

  const lines=[];
  const seen=new Set();

  for(const tr of rows){
    const itemId=tr.querySelector(".ops-transfer-item-v2").value;
    const quantity=Number(tr.querySelector(".ops-transfer-qty-v2").value);
    const available=Number(opsTransferStocksV2[itemId]?.quantity||0);

    if(!itemId || !Number.isFinite(quantity) || quantity<=0){
      toast("راجع الصنف والكمية.");
      return;
    }

    if(seen.has(itemId)){
      toast("لا يمكن تكرار الصنف نفسه في التحويل.");
      return;
    }

    seen.add(itemId);

    if(quantity>available){
      const item=opsItems.find(x=>x.id===itemId);
      toast("الكمية أكبر من المتاح للصنف: "+(item?.name||""));
      return;
    }

    lines.push({item_id:itemId,quantity:quantity});
  }

  button.disabled=true;
  button.textContent="جارٍ الاعتماد...";

  try{
    const {data,error}=await db.rpc("ops_create_stock_transfer",{
      p_company_id:companyId,
      p_from_warehouse_id:from,
      p_to_warehouse_id:to,
      p_transfer_date:date,
      p_notes:notes || null,
      p_lines:lines
    });

    if(error)throw error;

    opsTransferCloseV2();
    toast("تم اعتماد التحويل بنجاح.");

    await opsLoadLists();

    if(activeTab==="warehouses"){
      await loadTable("warehouses",$("search")?.value||"");
    }

  }catch(e){
    toast(e.message || "فشل تنفيذ التحويل.");
    button.disabled=false;
    button.textContent="اعتماد التحويل";
  }
}

// ================= END OPS360-WAREHOUSE-TRANSFER-V2 =================

OPS360-WAREHOUSE-TRANSFER-V2


// ================= OPS360-TRANSFER-HISTORY-V1 =================



function opsTransferHistoryCloseV1(){
  document.getElementById("opsTransferHistoryV1")?.remove();
}

function opsTransferStatusV1(status){
  const names={
    draft:"مسودة",
    posted:"معتمد",
    cancelled:"ملغي"
  };
  return names[status] || status || "—";
}

async function opsTransferHistoryOpenV1(){
  try{
    await opsLoadLists();

    const {data,error}=await db.from("stock_transfers")
      .select("*")
      .eq("company_id",companyId)
      .order("transfer_date",{ascending:false})
      .limit(200);

    if(error)throw error;

    opsTransferHistoryRowsV1=data||[];

    const old=document.getElementById("opsTransferHistoryV1");
    if(old)old.remove();

    const modal=document.createElement("div");
    modal.id="opsTransferHistoryV1";

    modal.innerHTML=
      '<div class="ops-transfer-history-overlay-v1">' +
        '<section class="ops-transfer-history-window-v1" dir="rtl">' +
          '<div class="ops-transfer-history-head-v1">' +
            '<div><h2>سجل تحويلات المخازن</h2>' +
            '<p>آخر 200 تحويل مسجل بالشركة الحالية</p></div>' +
            '<button type="button" id="opsTransferHistoryCloseV1">×</button>' +
          '</div>' +
          '<div class="ops-transfer-history-body-v1">' +
            '<div class="ops-transfer-history-list-v1">' +
              '<div class="ops-transfer-history-table-v1">' +
                '<table><thead><tr>' +
                  '<th>رقم التحويل</th><th>التاريخ</th>' +
                  '<th>من مخزن</th><th>إلى مخزن</th>' +
                  '<th>الحالة</th><th>التفاصيل</th>' +
                '</tr></thead><tbody id="opsTransferHistoryRowsV1"></tbody></table>' +
              '</div>' +
            '</div>' +
            '<div id="opsTransferHistoryDetailsV1" class="ops-transfer-history-details-v1">' +
              '<div class="ops-transfer-empty-v1">اختر تحويلًا لعرض تفاصيله.</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    document.body.appendChild(modal);

    document.getElementById("opsTransferHistoryCloseV1").onclick=
      opsTransferHistoryCloseV1;

    const tbody=document.getElementById("opsTransferHistoryRowsV1");

    if(!opsTransferHistoryRowsV1.length){
      tbody.innerHTML='<tr><td colspan="6">لا توجد تحويلات مسجلة حتى الآن.</td></tr>';
    }else{
      tbody.innerHTML=opsTransferHistoryRowsV1.map((r,index)=>{
        const from=opsWarehouses.find(w=>w.id===r.from_warehouse_id);
        const to=opsWarehouses.find(w=>w.id===r.to_warehouse_id);

        return '<tr>' +
          '<td>'+escapeHtml(r.transfer_number||"—")+'</td>' +
          '<td>'+escapeHtml(r.transfer_date||"—")+'</td>' +
          '<td>'+escapeHtml(from?.name||"غير معروف")+'</td>' +
          '<td>'+escapeHtml(to?.name||"غير معروف")+'</td>' +
          '<td><span class="ops-transfer-status-v1">'+
            escapeHtml(opsTransferStatusV1(r.status))+'</span></td>' +
          '<td><button type="button" class="ops-transfer-detail-btn-v1" data-index="'+index+'">عرض</button></td>' +
        '</tr>';
      }).join("");

      tbody.querySelectorAll("[data-index]").forEach(button=>{
        button.onclick=()=>{
          const row=opsTransferHistoryRowsV1[Number(button.dataset.index)];
          opsTransferHistoryShowDetailsV1(row);
        };
      });
    }

  }catch(e){
    toast(e.message||"تعذر تحميل سجل التحويلات.");
  }
}

async function opsTransferHistoryShowDetailsV1(transfer){
  const box=document.getElementById("opsTransferHistoryDetailsV1");
  if(!box)return;

  box.innerHTML='<div class="ops-transfer-empty-v1">جارٍ تحميل التفاصيل...</div>';

  try{
    const {data,error}=await db.from("stock_transfer_lines")
      .select("*")
      .eq("company_id",companyId)
      .eq("transfer_id",transfer.id);

    if(error)throw error;

    const from=opsWarehouses.find(w=>w.id===transfer.from_warehouse_id);
    const to=opsWarehouses.find(w=>w.id===transfer.to_warehouse_id);
    const lines=data||[];

    const totalQty=lines.reduce((sum,line)=>sum+Number(line.quantity||0),0);
    const totalCost=lines.reduce((sum,line)=>sum+
      Number(line.quantity||0)*Number(line.unit_cost||0),0);

    box.innerHTML=
      '<div class="ops-transfer-detail-head-v1">' +
        '<div><h3>إذن تحويل رقم '+escapeHtml(transfer.transfer_number||"—")+'</h3>' +
        '<p>التاريخ: '+escapeHtml(transfer.transfer_date||"—")+'</p></div>' +
        '<button type="button" id="opsTransferPrintV1">طباعة الإذن</button>' +
      '</div>' +
      '<div class="ops-transfer-detail-meta-v1">' +
        '<div><small>مخزن المصدر</small><strong>'+escapeHtml(from?.name||"—")+'</strong></div>' +
        '<div><small>مخزن الوجهة</small><strong>'+escapeHtml(to?.name||"—")+'</strong></div>' +
        '<div><small>الحالة</small><strong>'+escapeHtml(opsTransferStatusV1(transfer.status))+'</strong></div>' +
        '<div><small>عدد الأصناف</small><strong>'+lines.length+'</strong></div>' +
      '</div>' +
      '<div class="ops-transfer-history-table-v1">' +
        '<table><thead><tr><th>الصنف</th><th>الكمية</th><th>تكلفة الوحدة</th><th>الإجمالي</th></tr></thead>' +
        '<tbody>' +
          (lines.length ? lines.map(line=>{
            const item=opsItems.find(x=>x.id===line.item_id);
            const qty=Number(line.quantity||0);
            const cost=Number(line.unit_cost||0);
            return '<tr>' +
              '<td>'+escapeHtml(item?.name||"صنف غير موجود")+'</td>' +
              '<td>'+qty.toLocaleString("en-US",{maximumFractionDigits:3})+'</td>' +
              '<td>'+cost.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:4})+'</td>' +
              '<td>'+(qty*cost).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+'</td>' +
            '</tr>';
          }).join("") :
          '<tr><td colspan="4">لا توجد أصناف في هذا التحويل.</td></tr>') +
        '</tbody></table>' +
      '</div>' +
      '<div class="ops-transfer-detail-total-v1">' +
        '<span>إجمالي الكميات: '+totalQty.toLocaleString("en-US",{maximumFractionDigits:3})+'</span>' +
        '<span>إجمالي التكلفة: '+totalCost.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+'</span>' +
      '</div>' +
      '<div class="ops-transfer-detail-notes-v1">ملاحظات: '+escapeHtml(transfer.notes||"لا توجد")+'</div>' +
      '<div class="ops-transfer-signatures-v1"><span>مسؤول المخزن المسلم</span><span>مسؤول المخزن المستلم</span><span>اعتماد الإدارة</span></div>';

    document.getElementById("opsTransferPrintV1").onclick=()=>{
      window.print();
    };

  }catch(e){
    box.innerHTML='<div class="ops-transfer-empty-v1">'+
      escapeHtml(e.message||"تعذر تحميل تفاصيل التحويل.")+'</div>';
  }
}

// ================= END OPS360-TRANSFER-HISTORY-V1 =================

OPS360-TRANSFER-HISTORY-V1


