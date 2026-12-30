(() => {
  const $ = (id) => document.getElementById(id);
  const cfg = window.TAHTA_CONFIG;
  // Kendi oturum anahtarı: aynı alan adındaki diğer sitelerin girişiyle karışmasın.
  const db = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { storageKey: "turkce-tahta-auth", detectSessionInUrl: false },
  });
  const BUCKET = "tahta", MAX_PHOTOS = 20, PAGE = 20;

  let lessons = [], state = "loading", loadError = "", editor = false, user = null;
  let photo = 0, shown = PAGE, month = null, editing = null, kept = [], added = [], busy = false;

  /* yardımcılar */
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parse = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const long = (s) => parse(s).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const today = () => iso(new Date());
  const url = (p) => db.storage.from(BUCKET).getPublicUrl(p).data.publicUrl;
  const find = (d) => lessons.find((l) => l.tarih === d);
  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k.includes("-") ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.filter((x) => x != null));
    return n;
  }
  function explain(e) {
    const m = String(e?.message || e);
    if (/invalid login/i.test(m)) return "E-posta veya şifre yanlış.";
    if (/not confirmed/i.test(m)) return "Bu hesap Supabase'de henüz onaylanmamış.";
    if (/row-level security|unauthorized|42501/i.test(m + e?.code)) return "Bu hesabın ders ekleme izni yok.";
    if (/fetch|network|load failed|timed out/i.test(m)) return "Veritabanına ulaşılamadı. Bu ağ siteyi engelliyor olabilir; başka bir ağda veya mobil veriyle dene.";
    return m;
  }

  /* seçili gün: adresteki tarih, yoksa bugün, bugün ders yoksa son ders */
  function selected() {
    const h = location.hash.slice(1);
    if (/^\d{4}-\d{2}-\d{2}$/.test(h)) return h;
    const t = today();
    return find(t) ? t : (lessons.find((l) => l.tarih <= t) || { tarih: t }).tarih;
  }

  async function load() {
    try {
      const all = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from("tahta_dersler").select("*").order("tarih", { ascending: false }).range(from, from + 999);
        if (error) throw error;
        all.push(...data);
        if (data.length < 1000) break;
      }
      lessons = all; state = "ready";
    } catch (e) {
      state = "error";
      loadError = ["PGRST205", "42P01"].includes(e?.code)
        ? "Site henüz kurulmadı. README dosyasındaki kurulum adımlarını tamamla."
        : "Dersler yüklenemedi. " + explain(e);
    }
    render();
  }

  /* çizim */
  function render() {
    $("add").hidden = !editor;
    $("auth").textContent = user ? "Çıkış yap" : "Öğretmen girişi";
    renderLesson(); renderCalendar(); renderList();
  }

  function renderLesson() {
    const board = $("board"), info = $("info");
    const blank = (t) => board.replaceChildren(el("div", { className: "frame empty", textContent: t }));
    info.replaceChildren();
    if (state === "loading") return blank("Dersler yükleniyor");
    if (state === "error") {
      blank(loadError);
      return info.append(el("button", { className: "main", textContent: "Yeniden dene", onclick: load }));
    }
    const day = selected(), l = find(day);
    info.append(el("p", { textContent: (day === today() ? "Bugün, " : "") + long(day) }));
    if (!l) {
      blank(lessons.length ? "Bu gün için ders eklenmemiş" : "İlk tahta fotoğrafı eklenince burada görünecek");
      info.append(el("h2", { textContent: "Ders yok" }));
      if (editor) info.append(el("button", { className: "main", textContent: "Bu güne ders ekle", onclick: () => openEdit(day) }));
      return;
    }
    if (photo >= l.fotolar.length) photo = 0;
    if (l.fotolar.length) {
      const src = url(l.fotolar[photo]), alt = `${long(day)} tahtası, fotoğraf ${photo + 1}`;
      board.replaceChildren(el("button", { className: "frame", title: "Büyüt", onclick: () => zoom(src, alt) }, el("img", { src, alt })));
      if (l.fotolar.length > 1) board.append(el("div", { className: "strip" }, ...l.fotolar.map((p, i) =>
        el("button", { "aria-pressed": String(i === photo), "aria-label": `Fotoğraf ${i + 1}`, onclick: () => { photo = i; renderLesson(); } },
          el("img", { src: url(p), alt: "" })))));
    } else blank("Bu derste fotoğraf yok");

    info.append(el("h2", { textContent: l.konu }));
    if (l.odev) info.append(el("h3", { textContent: "Ödev" }), el("p", { className: "text", textContent: l.odev }));
    if (l.notlar) info.append(el("h3", { textContent: "Ders notu" }), el("p", { className: "text", textContent: l.notlar }));
    if (editor) info.append(el("div", { className: "row" },
      el("button", { className: "line", textContent: "Düzenle", onclick: () => openEdit(day) }),
      el("button", { className: "line danger", textContent: "Dersi sil", onclick: (e) => remove(l, e.target) })));
  }

  function renderCalendar() {
    if (!month) { const d = parse(selected()); month = new Date(d.getFullYear(), d.getMonth(), 1); }
    const y = month.getFullYear(), m = month.getMonth(), sel = selected();
    $("month").textContent = month.toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
    const cells = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map((t) => el("span", { className: "wd", textContent: t }));
    for (let i = 0; i < (month.getDay() + 6) % 7; i++) cells.push(el("span"));
    for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) {
      const s = iso(new Date(y, m, d)), l = find(s);
      const c = l ? el("button", { textContent: d, title: l.konu, "aria-label": `${long(s)}: ${l.konu}`, onclick: () => go(s) }) : el("span", { textContent: d });
      if (s === today()) c.className = "today";
      if (l && s === sel) c.setAttribute("aria-current", "date");
      cells.push(c);
    }
    $("days").replaceChildren(...cells);
  }

  function renderList() {
    const q = $("q").value.trim().toLocaleLowerCase("tr");
    const hits = lessons.filter((l) => !q || [l.konu, l.notlar, l.odev, long(l.tarih)].join(" ").toLocaleLowerCase("tr").includes(q));
    $("list").replaceChildren(...hits.slice(0, shown).map((l) => el("li", {}, el("a", { href: "#" + l.tarih, onclick: () => scrollTo(0, 0) },
      el("div", { className: "pic" }, l.fotolar[0] ? el("img", { src: url(l.fotolar[0]), alt: "", loading: "lazy" }) : null),
      el("div", {}, el("b", { textContent: l.konu }), el("small", { textContent: long(l.tarih) }))))));
    if (!hits.length && state === "ready") $("list").append(el("li", { className: "none", textContent: q ? "Aramana uyan ders yok." : "Henüz ders eklenmedi." }));
    $("more").hidden = hits.length <= shown;
  }

  function go(d) { location.hash = d; scrollTo(0, 0); }
  function zoom(src, alt) { const i = $("zoomImg"); i.src = src; i.alt = alt; i.className = ""; $("zoom").showModal(); }

  /* ders ekleme ve düzenleme */
  function clearAdded() { added.forEach((a) => URL.revokeObjectURL(a.src)); added = []; }
  function fill(day) {
    const l = find(day);
    editing = l ? day : null;
    kept = l ? [...l.fotolar] : [];
    $("topic").value = l?.konu || ""; $("notes").value = l?.notlar || ""; $("hw").value = l?.odev || "";
    $("dateNote").textContent = l ? "Bu günün dersi kayıtlı. Yeni fotoğraflar ona eklenir." : "";
    thumbs();
  }
  function openEdit(day) {
    clearAdded();
    $("editForm").reset(); $("date").value = day; err("editForm", "");
    fill(day);
    $("edit").showModal();
  }
  function thumbs() {
    const item = (src, drop) => el("div", {}, el("img", { src, alt: "" }), el("button", { type: "button", textContent: "Kaldır", onclick: () => { if (!busy) { drop(); thumbs(); } } }));
    $("thumbs").replaceChildren(
      ...kept.map((p) => item(url(p), () => { kept = kept.filter((x) => x !== p); })),
      ...added.map((a) => item(a.src, () => { URL.revokeObjectURL(a.src); added = added.filter((x) => x !== a); })));
  }
  const err = (form, t) => { $(form).querySelector(".err").textContent = t; };

  // Küçültüp JPEG'e çevirir; bu sırada konum gibi gizli bilgiler de silinir.
  async function shrink(file) {
    const src = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = src;
      await img.decode();
      const k = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = el("canvas", { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
      if (!blob) throw 0;
      return blob;
    } catch { throw new Error(`"${file.name}" açılamadı. JPEG veya PNG olarak dene.`); }
    finally { URL.revokeObjectURL(src); }
  }

  async function save(ev) {
    ev.preventDefault();
    if (busy) return;
    if (!kept.length && !added.length) return err("editForm", "En az bir tahta fotoğrafı seç.");
    if (kept.length + added.length > MAX_PHOTOS) return err("editForm", `Bir derse en fazla ${MAX_PHOTOS} fotoğraf eklenebilir.`);
    busy = true; $("save").disabled = true; err("editForm", "");
    const day = $("date").value, uploaded = [], store = db.storage.from(BUCKET);
    try {
      for (const [i, a] of added.entries()) {
        $("save").textContent = `Yükleniyor ${i + 1}/${added.length}`;
        const path = `${day}/${crypto.randomUUID()}.jpg`;
        const { error } = await store.upload(path, await shrink(a.file), { contentType: "image/jpeg", cacheControl: "31536000" });
        if (error) throw error;
        uploaded.push(path);
      }
      const row = { tarih: day, konu: $("topic").value.trim(), notlar: $("notes").value.trim(), odev: $("hw").value.trim(), fotolar: [...kept, ...uploaded], guncellendi: new Date().toISOString() };
      if (!row.konu) throw new Error("Konu boş olamaz.");
      const old = editing ? find(day) : null;
      // Başkası bu arada değiştirdiyse üzerine yazma.
      const { data, error } = old
        ? await db.from("tahta_dersler").update(row).eq("tarih", day).eq("guncellendi", old.guncellendi).select()
        : await db.from("tahta_dersler").insert(row).select();
      if (error?.code === "23505" || (!error && !data.length)) {
        throw new Error("Bu ders sen düzenlerken değişti ya da iznin kaldırıldı. Pencereyi kapatıp sayfayı yenile.");
      }
      if (error) throw error;
      const gone = (old?.fotolar || []).filter((p) => !kept.includes(p));
      if (gone.length) await store.remove(gone);
      clearAdded(); $("edit").close();
      month = null; photo = 0; location.hash = day;
      await load();
    } catch (e) {
      if (uploaded.length) await store.remove(uploaded).catch(() => {});
      err("editForm", explain(e));
    } finally { busy = false; $("save").disabled = false; $("save").textContent = "Kaydet"; }
  }

  async function remove(l, btn) {
    if (!confirm(`${long(l.tarih)} dersi ve fotoğrafları kalıcı olarak silinsin mi?`)) return;
    btn.disabled = true;
    const { data, error } = await db.from("tahta_dersler").delete().eq("tarih", l.tarih).select();
    if (error || !data.length) { btn.disabled = false; return alert("Silinemedi. " + (error ? explain(error) : "Sayfayı yenileyip dene.")); }
    if (l.fotolar.length) await db.storage.from(BUCKET).remove(l.fotolar);
    history.replaceState(null, "", location.pathname + location.search);
    month = null;
    await load();
  }

  /* oturum */
  async function checkEditor(session) {
    user = session?.user || null; editor = false;
    if (user) {
      const { data } = await db.from("tahta_editorler").select("user_id").eq("user_id", user.id).maybeSingle();
      editor = !!data;
    }
    render();
  }

  $("auth").onclick = async () => {
    if (!user) { err("loginForm", ""); return $("login").showModal(); }
    await db.auth.signOut({ scope: "local" });
    checkEditor(null);
  };
  $("loginForm").onsubmit = async (ev) => {
    ev.preventDefault();
    const b = ev.submitter || ev.target.querySelector(".main"); b.disabled = true; err("loginForm", "");
    const { data, error } = await db.auth.signInWithPassword({ email: $("email").value.trim(), password: $("pass").value });
    if (error) err("loginForm", explain(error));
    else {
      await checkEditor(data.session);
      if (editor) { ev.target.reset(); $("login").close(); }
      else { await db.auth.signOut({ scope: "local" }); await checkEditor(null); err("loginForm", "Bu hesabın ders ekleme izni yok."); }
    }
    b.disabled = false;
  };

  /* olaylar */
  $("add").onclick = () => openEdit(today());
  $("date").onchange = () => { if ($("date").value && (find($("date").value) || editing)) fill($("date").value); };
  $("files").onchange = (e) => { for (const file of e.target.files) added.push({ file, src: URL.createObjectURL(file) }); e.target.value = ""; thumbs(); };
  $("editForm").onsubmit = save;
  $("edit").oncancel = (e) => { if (busy) e.preventDefault(); };
  $("zoomImg").onclick = (e) => e.target.classList.toggle("big");
  document.querySelectorAll("[data-close]").forEach((b) => { b.onclick = () => { if (!busy) b.closest("dialog").close(); }; });
  $("prev").onclick = () => { month = new Date(month.getFullYear(), month.getMonth() - 1, 1); renderCalendar(); };
  $("next").onclick = () => { month = new Date(month.getFullYear(), month.getMonth() + 1, 1); renderCalendar(); };
  $("q").oninput = () => { shown = PAGE; renderList(); };
  $("more").onclick = () => { shown += PAGE; renderList(); };
  addEventListener("hashchange", () => { photo = 0; month = null; render(); });
  // Açık kalan sayfa geri dönünce yeni dersi göstersin.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !busy && !document.querySelector("dialog[open]")) load(); });

  render();
  load();
  db.auth.getSession().then(({ data }) => checkEditor(data.session));
})();
