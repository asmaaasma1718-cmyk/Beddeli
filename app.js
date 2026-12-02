const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const WILAYAS = ["أدرار","الشلف","الأغواط","أم البواقي","باتنة","بجاية","بسكرة","بشار","البليدة","البويرة","تمنراست","تبسة","تلمسان","تيارت","تيزي وزو","الجزائر","الجلفة","جيجل","سطيف","سعيدة","سكيكدة","سيدي بلعباس","عنابة","قالمة","قسنطينة","المدية","مستغانم","المسيلة","معسكر","ورقلة","وهران","البيض","إيليزي","برج بوعريريج","بومرداس","الطارف","تندوف","تيسمسيلت","الوادي","خنشلة","سوق أهراس","تيبازة","ميلة","عين الدفلى","النعامة","عين تموشنت","غرداية","غليزان","تيميمون","برج باجي مختار","أولاد جلال","بني عباس","عين صالح","عين قزام","تقرت","جانت","المغير","المنيعة"];

let user = null;
let signupMode = false;
let targetItem = null;

// ---------- تهيئة ----------
["#filterWilaya", "#addWilaya", "#signupWilaya"].forEach((sel) => {
  WILAYAS.forEach((w) => $(sel).insertAdjacentHTML("beforeend", `<option>${esc(w)}</option>`));
});

// ---------- التنقل ----------
function showView(name) {
  ["browse", "add", "offers"].forEach((v) => ($(`#view-${v}`).hidden = v !== name));
  document.querySelectorAll("nav [data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  if (name === "browse") loadItems();
  if (name === "offers") loadOffers();
}
document.querySelectorAll("nav [data-view]").forEach((b) => (b.onclick = () => showView(b.dataset.view)));

function updateAuthUI() {
  document.querySelectorAll(".auth-only").forEach((b) => (b.hidden = !user));
  $("#authBtn").textContent = user ? "خروج" : "دخول";
}

// ---------- المصادقة ----------
$("#authBtn").onclick = async () => {
  if (user) { await sb.auth.signOut(); return; }
  $("#authDialog").showModal();
};
$("#closeAuth").onclick = () => $("#authDialog").close();
$("#toggleAuth").onclick = () => {
  signupMode = !signupMode;
  $("#signupFields").hidden = !signupMode;
  $("#authTitle").textContent = signupMode ? "إنشاء حساب" : "تسجيل الدخول";
  $("#toggleAuth").textContent = signupMode ? "لدي حساب" : "ليس لدي حساب";
};
$("#authForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  $("#authMsg").textContent = "";
  let res;
  if (signupMode) {
    res = await sb.auth.signUp({
      email: f.get("email"), password: f.get("password"),
      options: { data: { full_name: f.get("full_name"), wilaya: f.get("wilaya"), phone: f.get("phone") } },
    });
  } else {
    res = await sb.auth.signInWithPassword({ email: f.get("email"), password: f.get("password") });
  }
  if (res.error) { $("#authMsg").textContent = res.error.message; return; }
  if (signupMode && !res.data.session) { $("#authMsg").textContent = "تحقق من بريدك الإلكتروني لتأكيد الحساب."; return; }
  $("#authDialog").close();
};
sb.auth.onAuthStateChange((_e, session) => {
  user = session?.user ?? null;
  updateAuthUI();
  loadItems();
});

// ---------- تصفح المنتجات ----------
async function loadItems() {
  let q = sb.from("items").select("*, profiles(full_name, wilaya)").eq("status", "available").order("created_at", { ascending: false }).limit(60);
  if ($("#filterWilaya").value) q = q.eq("wilaya", $("#filterWilaya").value);
  const text = $("#q").value.trim().replace(/[%,]/g, "");
  if (text) q = q.ilike("title", `%${text}%`);
  const { data, error } = await q;
  const box = $("#items");
  if (error) { box.innerHTML = `<p class="empty">${esc(error.message)}</p>`; return; }
  if (!data.length) { box.innerHTML = `<p class="empty">لا توجد منتجات بعد. كن أول من ينشر!</p>`; return; }
  box.innerHTML = data.map((i) => `
    <div class="card">
      ${i.image_url ? `<img src="${esc(i.image_url)}" alt="" loading="lazy">` : `<img alt="">`}
      <div class="body">
        <h3>${esc(i.title)}</h3>
        <span class="meta">${esc(i.category)} · ${esc(i.wilaya)} · ${esc(i.profiles?.full_name)}</span>
        <span>${esc(i.description)}</span>
        <span class="wants">يريد: ${esc(i.wants || "مفتوح للعروض")}</span>
      </div>
      ${user && user.id !== i.owner_id ? `<button data-offer="${i.id}">قدّم عرضاً</button>` : ""}
    </div>`).join("");
  box.querySelectorAll("[data-offer]").forEach((b) => (b.onclick = () => openOffer(data.find((i) => i.id === b.dataset.offer))));
}
$("#q").oninput = debounce(loadItems, 400);
$("#filterWilaya").onchange = loadItems;
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ---------- إضافة منتج ----------
function resizeImage(file, max = 800) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = img.width * r; c.height = img.height * r;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(resolve, "image/jpeg", 0.8);
    };
    img.src = URL.createObjectURL(file);
  });
}
$("#addForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const msg = $("#addMsg");
  msg.textContent = "جاري النشر...";
  let image_url = null;
  const file = f.get("image");
  if (file && file.size) {
    const blob = await resizeImage(file);
    const path = `${user.id}/${Date.now()}.jpg`;
    const up = await sb.storage.from("item-images").upload(path, blob, { contentType: "image/jpeg" });
    if (up.error) { msg.textContent = up.error.message; return; }
    image_url = sb.storage.from("item-images").getPublicUrl(path).data.publicUrl;
  }
  const { error } = await sb.from("items").insert({
    owner_id: user.id, title: f.get("title"), description: f.get("description"),
    category: f.get("category"), wilaya: f.get("wilaya"), wants: f.get("wants"), image_url,
  });
  if (error) { msg.textContent = error.message; return; }
  e.target.reset(); msg.textContent = "";
  showView("browse");
};

// ---------- تقديم عرض ----------
async function openOffer(item) {
  targetItem = item;
  const { data } = await sb.from("items").select("id,title").eq("owner_id", user.id).eq("status", "available");
  $("#myItemsSelect").innerHTML = `<option value="">بدون منتج (رسالة فقط)</option>` + (data || []).map((i) => `<option value="${i.id}">${esc(i.title)}</option>`).join("");
  $("#offerMsg").textContent = "";
  $("#offerDialog").showModal();
}
$("#closeOffer").onclick = () => $("#offerDialog").close();
$("#offerForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const { error } = await sb.from("offers").insert({
    target_item_id: targetItem.id, offered_item_id: f.get("offered_item_id") || null,
    from_user: user.id, to_user: targetItem.owner_id, message: f.get("message"),
  });
  if (error) { $("#offerMsg").textContent = error.message; return; }
  e.target.reset(); $("#offerDialog").close();
  showView("offers");
};

// ---------- العروض ----------
const STATUS = { pending: "معلّق", accepted: "مقبول", rejected: "مرفوض" };
async function loadOffers() {
  const { data, error } = await sb.from("offers")
    .select("*, target:items!offers_target_item_id_fkey(title), offered:items!offers_offered_item_id_fkey(title), sender:profiles!offers_from_user_fkey(full_name), receiver:profiles!offers_to_user_fkey(full_name)")
    .order("created_at", { ascending: false });
  const box = $("#offersList");
  if (error) { box.innerHTML = `<p class="empty">${esc(error.message)}</p>`; return; }
  if (!data.length) { box.innerHTML = `<p class="empty">لا توجد عروض.</p>`; return; }
  const cards = await Promise.all(data.map(async (o) => {
    const incoming = o.to_user === user.id;
    let contact = "";
    if (o.status === "accepted") {
      const otherId = incoming ? o.from_user : o.to_user;
      const { data: c } = await sb.from("contacts").select("phone").eq("user_id", otherId).maybeSingle();
      if (c?.phone) contact = `<p>📞 رقم الطرف الآخر: <b dir="ltr">${esc(c.phone)}</b></p>`;
    }
    return `<div class="offer">
      <span class="badge">${incoming ? "وارد" : "صادر"} · ${STATUS[o.status]}</span>
      <p>${incoming ? esc(o.sender?.full_name) : esc(o.receiver?.full_name)} —
         على: <b>${esc(o.target?.title)}</b>
         ${o.offered ? `مقابل: <b>${esc(o.offered.title)}</b>` : ""}</p>
      ${o.message ? `<p>${esc(o.message)}</p>` : ""}
      ${contact}
      ${incoming && o.status === "pending" ? `<div class="actions"><button class="ok" data-act="accepted" data-id="${o.id}">قبول</button><button class="no" data-act="rejected" data-id="${o.id}">رفض</button></div>` : ""}
    </div>`;
  }));
  box.innerHTML = cards.join("");
  box.querySelectorAll("[data-act]").forEach((b) => (b.onclick = async () => {
    await sb.from("offers").update({ status: b.dataset.act }).eq("id", b.dataset.id);
    loadOffers();
  }));
}

showView("browse");
