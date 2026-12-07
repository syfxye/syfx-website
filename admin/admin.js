(() => {
  const root = document.getElementById('root');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icons = () => window.lucide && lucide.createIcons();
  let CSRF = null, D = null, dirty = false, tab = 'home', MSGS = [];

  // ---------- API ----------
  async function api(action, { body, form } = {}) {
    const opt = { method: body || form ? 'POST' : 'GET', headers: {}, credentials: 'same-origin' };
    if (CSRF) opt.headers['X-CSRF'] = CSRF;
    if (form) opt.body = form;
    else if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    let r, j;
    try { r = await fetch('api.php?action=' + action, opt); j = await r.json(); }
    catch { throw new Error('تعذّر الاتصال بالخادم (هل PHP مفعّل؟)'); }
    if (r.status === 401 && action !== 'login') { boot(); throw new Error(j.error || 'غير مصرح'); }
    if (!j.ok) throw new Error(j.error || 'خطأ غير متوقع');
    return j;
  }
  function toast(t, bad) {
    const el = document.getElementById('toast');
    el.textContent = t; el.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.className = 'toast', 2600);
  }

  // ---------- path helpers ----------
  const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  function setP(o, p, v) {
    const ks = p.split('.'); let c = o;
    ks.slice(0, -1).forEach((k, i) => { if (c[k] == null) c[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; c = c[k]; });
    c[ks.at(-1)] = v;
  }
  const mark = v => { dirty = v; const el = document.getElementById('dirty'); if (el) el.textContent = v ? '● تغييرات غير محفوظة' : ''; };

  // ---------- schema ----------
  const F = (k, label, type = 'text', opt = {}) => ({ k, label, type, ...opt });
  const TABS = [
    { id: 'home', icon: 'layout-grid', label: 'نظرة عامة' },
    { id: 'general', icon: 'settings-2', label: 'الإعدادات العامة', blocks: [
      { title: 'هوية الموقع', icon: 'globe', fields: [F('site.name', 'اسم الشركة'), F('site.tagline', 'الشعار النصي'), F('site.description', 'وصف الموقع (يظهر في محركات البحث)', 'textarea', { full: 1 }), F('site.keywords', 'الكلمات المفتاحية', 'text', { full: 1 })] },
      { title: 'الواجهة الرئيسية (Hero)', icon: 'sparkles', fields: [F('hero.badge', 'الشارة العلوية', 'text', { full: 1 }), F('hero.title', 'العنوان'), F('hero.highlight', 'الجزء الملوّن من العنوان'), F('hero.subtitle', 'الوصف', 'textarea', { full: 1 }), F('hero.cta_primary', 'نص الزر الرئيسي'), F('hero.cta_secondary', 'نص الزر الثانوي')] },
      { title: 'بيانات التواصل', icon: 'phone', fields: [F('contact.phone', 'رقم الجوال'), F('contact.whatsapp', 'واتساب', 'text', { hint: 'أرقام فقط مع رمز الدولة، مثال 9665xxxxxxxx' }), F('contact.email', 'البريد الإلكتروني', 'text', { hint: 'تصله إشعارات طلبات الموقع' }), F('contact.hours', 'ساعات العمل'), F('contact.location', 'الموقع', 'text', { full: 1 })] },
      { title: 'روابط التواصل الاجتماعي', icon: 'share-2', fields: [F('social.linkedin', 'LinkedIn'), F('social.behance', 'Behance'), F('social.instagram', 'Instagram'), F('social.x', 'X / Twitter'), F('social.facebook', 'Facebook')] },
    ] },
    { id: 'services', icon: 'briefcase', label: 'الخدمات', blocks: [
      { list: 'services', title: 'الخدمات', icon: 'briefcase', add: 'خدمة', name: 'title', fields: [F('icon', 'الأيقونة', 'text', { hint: 'اسم أيقونة من lucide.dev مثل palette, code-xml, megaphone' }), F('title', 'العنوان'), F('text', 'الوصف', 'textarea', { full: 1 }), F('items', 'النقاط (سطر لكل نقطة)', 'lines', { full: 1 })] },
    ] },
    { id: 'portfolio', icon: 'images', label: 'الأعمال', blocks: [
      { list: 'portfolio', title: 'معرض الأعمال', icon: 'images', add: 'عمل', name: 'title', newFirst: true, fields: [F('title', 'اسم المشروع'), F('category', 'التصنيف', 'cat'), F('description', 'الوصف', 'textarea', { full: 1 }), F('image', 'صورة المشروع', 'image', { full: 1 }), F('url', 'رابط المشروع (اختياري)'), F('tags', 'الوسوم (افصل بفاصلة)', 'tags')] },
      { title: 'تصنيفات الأعمال', icon: 'tags', fields: [F('portfolio_categories', 'التصنيفات (سطر لكل تصنيف)', 'lines', { full: 1 })] },
    ] },
    { id: 'packages', icon: 'package', label: 'الباقات', blocks: [
      { list: 'packages', title: 'الباقات', icon: 'package', add: 'باقة', name: 'name', fields: [F('name', 'اسم الباقة'), F('for', 'لمن؟'), F('price', 'السعر / الوصف'), F('featured', 'باقة مميزة', 'check'), F('features', 'المميزات (سطر لكل ميزة)', 'lines', { full: 1 })] },
    ] },
    { id: 'about', icon: 'user-round', label: 'من نحن', blocks: [
      { title: 'المؤسس', icon: 'user-round', fields: [F('about.name', 'الاسم'), F('about.role', 'المسمى'), F('about.bio', 'النبذة', 'textarea', { full: 1 }), F('about.photo', 'الصورة', 'image', { full: 1 }), F('about.skills', 'المهارات (سطر لكل مهارة)', 'lines', { full: 1 })] },
      { list: 'experience', title: 'المسيرة المهنية', icon: 'history', add: 'خبرة', name: 'title', fields: [F('period', 'الفترة'), F('title', 'المسمى'), F('org', 'الجهة', 'text', { full: 1 })] },
    ] },
    { id: 'more', icon: 'list-checks', label: 'الأقسام الأخرى', blocks: [
      { list: 'stats', title: 'الإحصائيات', icon: 'bar-chart-3', add: 'رقم', name: 'label', fields: [F('value', 'القيمة'), F('label', 'الوصف')] },
      { list: 'process', title: 'مراحل العمل', icon: 'route', add: 'مرحلة', name: 'title', fields: [F('title', 'العنوان'), F('text', 'الوصف')] },
      { list: 'testimonials', title: 'آراء العملاء', icon: 'quote', add: 'رأي', name: 'name', hint: 'أضف آراء عملاء حقيقيين فقط — القسم يظهر تلقائياً عند وجود رأي واحد على الأقل.', fields: [F('name', 'اسم العميل'), F('role', 'الصفة / الشركة'), F('text', 'الرأي', 'textarea', { full: 1 })] },
      { list: 'faq', title: 'الأسئلة الشائعة', icon: 'help-circle', add: 'سؤال', name: 'q', fields: [F('q', 'السؤال', 'text', { full: 1 }), F('a', 'الإجابة', 'textarea', { full: 1 })] },
    ] },
    { id: 'messages', icon: 'inbox', label: 'الرسائل' },
    { id: 'security', icon: 'shield-check', label: 'الأمان والنسخ' },
  ];

  // ---------- auth screens ----------
  async function boot() {
    let s;
    try { s = await api('status'); } catch (e) { root.innerHTML = `<div class="auth"><form><h1>تعذّر الاتصال</h1><p>${esc(e.message)}</p><p>تأكد من رفع الموقع على استضافة تدعم PHP (مثل Hostinger).</p></form></div>`; return; }
    if (!s.setup) return authScreen(true);
    if (!s.logged) return authScreen(false);
    CSRF = s.csrf;
    D = (await api('get')).content;
    loadMsgs();
    shell();
  }

  function authScreen(setup) {
    root.innerHTML = `<div class="auth"><form id="af">
      <h1><img src="../assets/img/mark.svg" width="34" alt="">${setup ? 'إعداد لوحة التحكم' : 'تسجيل الدخول'}</h1>
      <p>${setup ? 'أول تشغيل: أنشئ حساب المدير الآن. احفظ كلمة المرور في مكان آمن.' : 'لوحة تحكم موقع SYFX'}</p>
      <label>اسم المستخدم<input name="user" required autocomplete="username"></label>
      <label>كلمة المرور<input name="pass" type="password" required autocomplete="${setup ? 'new-password' : 'current-password'}" ${setup ? 'minlength="10"' : ''}></label>
      ${setup ? '<label>تأكيد كلمة المرور<input name="pass2" type="password" required autocomplete="new-password"></label>' : ''}
      <p class="err" id="ae"></p>
      <button class="btn">${setup ? 'إنشاء الحساب' : 'دخول'}</button>
      <a href="../" style="text-align:center;color:var(--muted);font-size:.85rem">← العودة للموقع</a>
    </form></div>`;
    document.getElementById('af').onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target)), ae = document.getElementById('ae');
      if (setup && f.pass !== f.pass2) return ae.textContent = 'كلمتا المرور غير متطابقتين';
      if (setup && f.pass.length < 10) return ae.textContent = 'كلمة المرور 10 أحرف على الأقل';
      try { await api(setup ? 'setup' : 'login', { body: f }); boot(); } catch (err) { ae.textContent = err.message; }
    };
  }

  // ---------- main shell ----------
  function shell() {
    root.innerHTML = `<div class="app">
      <aside class="side" id="side">
        <div class="logo"><img src="../assets/img/mark.svg" width="30" alt="">SYFX</div>
        <nav>${TABS.map(t => `<button data-t="${t.id}"><i data-lucide="${t.icon}"></i>${t.label}${t.id === 'messages' ? '<span class="pill" id="unread" hidden></span>' : ''}</button>`).join('')}</nav>
        <div class="foot">
          <button onclick="window.open('../','_blank')"><i data-lucide="external-link"></i>عرض الموقع</button>
          <button id="logout"><i data-lucide="log-out"></i>تسجيل الخروج</button>
        </div>
      </aside>
      <div class="main">
        <div class="top"><button class="menu" id="menu" aria-label="القائمة"><i data-lucide="menu"></i></button><h2 id="title"></h2><span class="dirty" id="dirty"></span><button class="btn" id="save"><i data-lucide="save"></i>حفظ ونشر</button></div>
        <div class="content" id="content"></div>
      </div>
    </div>`;
    document.querySelectorAll('.side nav button').forEach(b => b.onclick = () => { go(b.dataset.t); document.getElementById('side').classList.remove('open'); });
    document.getElementById('menu').onclick = () => document.getElementById('side').classList.toggle('open');
    document.getElementById('save').onclick = save;
    document.getElementById('logout').onclick = async () => { if (dirty && !confirm('لديك تغييرات غير محفوظة. الخروج؟')) return; await api('logout', { body: {} }).catch(() => {}); CSRF = null; mark(false); boot(); };
    go(tab); updateUnread();
  }

  function go(id) {
    tab = id;
    const t = TABS.find(x => x.id === id);
    document.querySelectorAll('.side nav button').forEach(b => b.classList.toggle('on', b.dataset.t === id));
    document.getElementById('title').textContent = t.label;
    document.getElementById('save').hidden = !t.blocks;
    const c = document.getElementById('content');
    if (id === 'home') c.innerHTML = homeView();
    else if (id === 'messages') { c.innerHTML = msgsView(); loadMsgs(); }
    else if (id === 'security') { c.innerHTML = secView(); loadBackups(); }
    else c.innerHTML = t.blocks.map(blockView).join('');
    icons();
  }

  // ---------- editors ----------
  function fieldView(f, path) {
    const v = getP(D, path);
    const cls = f.full ? ' class="full"' : '';
    const hint = f.hint ? ` <span class="hint">${esc(f.hint)}</span>` : '';
    const dp = `data-p="${esc(path)}" data-type="${f.type}"`;
    switch (f.type) {
      case 'textarea': return `<label${cls}>${esc(f.label)}${hint}<textarea ${dp}>${esc(v)}</textarea></label>`;
      case 'lines': return `<label${cls}>${esc(f.label)}${hint}<textarea ${dp} rows="4">${esc((v || []).join('\n'))}</textarea></label>`;
      case 'tags': return `<label${cls}>${esc(f.label)}${hint}<input ${dp} value="${esc((v || []).join('، '))}"></label>`;
      case 'check': return `<label class="check${f.full ? ' full' : ''}"><input type="checkbox" ${dp} ${v ? 'checked' : ''}>${esc(f.label)}</label>`;
      case 'cat': return `<label${cls}>${esc(f.label)}<select ${dp}><option value="">—</option>${(D.portfolio_categories || []).map(c => `<option ${c === v ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`;
      case 'image': {
        const src = v ? (/^https?:/.test(v) ? v : '../' + v) : '';
        return `<div${cls}><label>${esc(f.label)}${hint}</label><div class="img-f">
          ${src ? `<img src="${esc(src)}" alt="">` : '<img alt="">'}
          <input type="text" ${dp} value="${esc(v)}" placeholder="ارفع صورة أو ضع رابطاً">
          <label class="btn sec sm" style="cursor:pointer"><i data-lucide="upload"></i>رفع<input type="file" accept="image/*" hidden data-up="${esc(path)}"></label>
        </div></div>`;
      }
      default: return `<label${cls}>${esc(f.label)}${hint}<input ${dp} value="${esc(v)}"></label>`;
    }
  }

  function blockView(b) {
    if (!b.list) return `<section class="card"><h3><i data-lucide="${b.icon}"></i>${esc(b.title)}</h3><div class="fields">${b.fields.map(f => fieldView(f, f.k)).join('')}</div></section>`;
    const arr = D[b.list] || (D[b.list] = []);
    return `<section class="card" data-list="${b.list}"><h3><i data-lucide="${b.icon}"></i>${esc(b.title)} <span class="hint">(${arr.length})</span>
        <button class="btn sm" style="margin-inline-start:auto" data-add="${b.list}"><i data-lucide="plus"></i>إضافة ${esc(b.add)}</button></h3>
      ${b.hint ? `<p class="hint" style="margin-bottom:12px">${esc(b.hint)}</p>` : ''}
      ${arr.length ? arr.map((it, i) => `<div class="item"><div class="item-h"><b>${esc(it[b.name] || 'بدون عنوان')}</b>
          <button class="btn sec sm" data-mv="${b.list}:${i}:-1" title="أعلى" ${i ? '' : 'disabled'}><i data-lucide="arrow-up"></i></button>
          <button class="btn sec sm" data-mv="${b.list}:${i}:1" title="أسفل" ${i < arr.length - 1 ? '' : 'disabled'}><i data-lucide="arrow-down"></i></button>
          <button class="btn danger sm" data-del="${b.list}:${i}" title="حذف"><i data-lucide="trash-2"></i></button></div>
          <div class="fields">${b.fields.map(f => fieldView(f, `${b.list}.${i}.${f.k}`)).join('')}</div></div>`).join('')
        : '<p class="empty">لا توجد عناصر بعد.</p>'}
    </section>`;
  }

  const findBlock = list => TABS.flatMap(t => t.blocks || []).find(b => b.list === list);
  const rerender = () => { const y = scrollY; go(tab); scrollTo(0, y); };

  document.addEventListener('input', e => {
    const el = e.target; if (!el.dataset.p || !D) return;
    const t = el.dataset.type;
    let v = el.value;
    if (t === 'lines') v = v.split('\n').map(s => s.trim()).filter(Boolean);
    else if (t === 'tags') v = v.split(/[,،]/).map(s => s.trim()).filter(Boolean);
    else if (t === 'check') v = el.checked;
    setP(D, el.dataset.p, v);
    if (t === 'image') { const img = el.parentElement.querySelector('img'); if (img) img.src = v ? (/^https?:/.test(v) ? v : '../' + v) : ''; }
    mark(true);
  });
  document.addEventListener('change', e => { if (e.target.dataset?.type === 'check' || e.target.tagName === 'SELECT') e.target.dispatchEvent(new Event('input', { bubbles: true })); });

  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !D) return;
    if (b.dataset.add) {
      const bl = findBlock(b.dataset.add), item = {};
      bl.fields.forEach(f => item[f.k] = ['lines', 'tags'].includes(f.type) ? [] : f.type === 'check' ? false : '');
      if (b.dataset.add === 'portfolio') item.id = 'p' + Date.now().toString(36);
      bl.newFirst ? D[bl.list].unshift(item) : D[bl.list].push(item);
      mark(true); rerender(); return;
    }
    if (b.dataset.del) {
      const [l, i] = b.dataset.del.split(':'); if (!confirm('حذف هذا العنصر؟')) return;
      D[l].splice(+i, 1); mark(true); rerender(); return;
    }
    if (b.dataset.mv) {
      const [l, i, d] = b.dataset.mv.split(':'), a = D[l], j = +i + +d;
      [a[i], a[j]] = [a[j], a[i]]; mark(true); rerender(); return;
    }
    if (b.dataset.m) return msgAction(b.dataset.m, b.dataset.op);
    if (b.dataset.restore) {
      if (!confirm('استعادة هذه النسخة؟ سيتم استبدال المحتوى الحالي.')) return;
      try { await api('restore', { body: { file: b.dataset.restore } }); D = (await api('get')).content; mark(false); toast('تمت الاستعادة'); } catch (err) { toast(err.message, 1); }
    }
  });

  document.addEventListener('change', async e => {
    const el = e.target; if (!el.dataset?.up || !el.files[0]) return;
    const fd = new FormData(); fd.append('file', el.files[0]);
    toast('جارٍ رفع الصورة…');
    try {
      const j = await api('upload', { form: fd });
      setP(D, el.dataset.up, j.url); mark(true); rerender(); toast('تم الرفع — لا تنسَ الحفظ');
    } catch (err) { toast(err.message, 1); }
  });

  async function save() {
    const btn = document.getElementById('save'); btn.disabled = true;
    try { await api('save', { body: D }); mark(false); toast('تم الحفظ والنشر ✓'); }
    catch (err) { toast(err.message, 1); }
    finally { btn.disabled = false; }
  }
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's' && D) { e.preventDefault(); save(); } });
  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- home ----------
  function homeView() {
    const unread = MSGS.filter(m => !m.read).length;
    const k = (n, l, ic) => `<div class="kpi"><i data-lucide="${ic}" style="color:var(--orange)"></i><b>${n}</b><span>${l}</span></div>`;
    return `<div class="dash">${k((D.services || []).length, 'خدمة', 'briefcase')}${k((D.portfolio || []).length, 'عمل في المعرض', 'images')}${k(MSGS.length, 'رسالة واردة', 'inbox')}${k(unread, 'رسالة غير مقروءة', 'mail-warning')}</div>
      <section class="card"><h3><i data-lucide="rocket"></i>ابدأ من هنا</h3>
        <ul style="padding-inline-start:20px;display:grid;gap:6px;color:var(--muted)">
          <li>أضف أعمالك من <b>الأعمال</b> مع صورة ورابط — تظهر فوراً في الموقع بعد الحفظ.</li>
          <li>عدّل الخدمات والباقات والنصوص كما تشاء، ثم اضغط <b>حفظ ونشر</b> (أو Ctrl+S).</li>
          <li>طلبات العملاء من نموذج التواصل تصل إلى <b>الرسائل</b> وإلى بريدك.</li>
          <li>كل حفظ ينشئ نسخة احتياطية يمكنك استعادتها من <b>الأمان والنسخ</b>.</li>
        </ul></section>`;
  }

  // ---------- messages ----------
  async function loadMsgs() {
    try {
      MSGS = (await api('messages')).messages; updateUnread();
      const c = document.getElementById('content');
      if (c && tab === 'messages') { c.innerHTML = msgsView(); icons(); }
      if (c && tab === 'home') { c.innerHTML = homeView(); icons(); }
    } catch { }
  }
  function updateUnread() { const el = document.getElementById('unread'); if (!el) return; const n = MSGS.filter(m => !m.read).length; el.hidden = !n; el.textContent = n; }
  function msgsView() {
    if (!MSGS.length) return '<div class="card empty">لا توجد رسائل بعد. ستظهر هنا طلبات نموذج التواصل.</div>';
    return MSGS.map(m => {
      const c = m.contact || '', isMail = c.includes('@'), digits = c.replace(/\D/g, '');
      return `<div class="msg ${m.read ? '' : 'unread'}"><div class="msg-h"><b>${esc(m.name)}</b><small>${new Date(m.date).toLocaleString('ar')}</small>
        <div class="acts">
          ${isMail ? `<a class="btn sec sm" href="mailto:${esc(c)}"><i data-lucide="mail"></i>رد</a>` : digits.length > 7 ? `<a class="btn sec sm" target="_blank" href="https://wa.me/${digits}"><i data-lucide="message-circle"></i>واتساب</a>` : ''}
          <button class="btn sec sm" data-m="${m.id}" data-op="${m.read ? 'unread' : 'read'}">${m.read ? 'غير مقروءة' : 'تمت القراءة'}</button>
          <button class="btn danger sm" data-m="${m.id}" data-op="delete"><i data-lucide="trash-2"></i></button></div></div>
        <div class="meta"><span dir="auto">${esc(c)}</span>${m.service ? `<span>${esc(m.service)}</span>` : ''}${m.budget ? `<span>${esc(m.budget)}</span>` : ''}</div>
        <p>${esc(m.message)}</p></div>`;
    }).join('');
  }
  async function msgAction(id, op) {
    if (op === 'delete' && !confirm('حذف الرسالة نهائياً؟')) return;
    try { await api('message', { body: { id, op } }); await loadMsgs(); } catch (err) { toast(err.message, 1); }
  }

  // ---------- security ----------
  function secView() {
    return `<section class="card"><h3><i data-lucide="key-round"></i>تغيير كلمة المرور</h3>
      <form id="pw" class="fields"><label>كلمة المرور الحالية<input type="password" name="old" required autocomplete="current-password"></label>
      <label>كلمة المرور الجديدة<input type="password" name="new" required minlength="10" autocomplete="new-password"></label>
      <div class="full"><button class="btn dark">تحديث</button></div></form></section>
      <section class="card"><h3><i data-lucide="archive-restore"></i>النسخ الاحتياطية (آخر 20 حفظ)</h3><div id="bk" class="empty">…</div></section>`;
  }
  async function loadBackups() {
    document.getElementById('pw').onsubmit = async e => {
      e.preventDefault();
      try { await api('password', { body: Object.fromEntries(new FormData(e.target)) }); e.target.reset(); toast('تم تحديث كلمة المرور'); } catch (err) { toast(err.message, 1); }
    };
    try {
      const { backups } = await api('backups'), el = document.getElementById('bk');
      el.className = ''; el.innerHTML = backups.length ? backups.map(f => `<div class="item-h" style="border-bottom:1px solid var(--line);padding:8px 0"><b dir="ltr" style="text-align:start">${esc(f)}</b><button class="btn sec sm" data-restore="${esc(f)}">استعادة</button></div>`).join('') : '<p class="empty">لا توجد نسخ بعد.</p>';
    } catch { }
  }

  boot();
})();
