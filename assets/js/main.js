(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = (o, p) => p.split('.').reduce((a, k) => (a ? a[k] : ''), o);
  const COLORS = ['var(--orange)', 'var(--blue)', 'var(--purple)', 'var(--green)', 'var(--red)', 'var(--yellow)'];
  const safeUrl = u => /^(https?:|mailto:|tel:|\/|assets\/|uploads\/)/i.test(u || '') ? u : '';

  // nav
  const nav = $('#nav'), burger = $('#burger');
  const onScroll = () => nav.classList.toggle('solid', scrollY > 30);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  burger.addEventListener('click', () => { const o = nav.classList.toggle('open'); burger.setAttribute('aria-expanded', o); });
  document.querySelectorAll('#links a').forEach(a => a.addEventListener('click', () => nav.classList.remove('open')));
  $('#year').textContent = new Date().getFullYear();

  fetch('data/content.json?v=' + Date.now()).then(r => r.json()).then(render).catch(e => console.error('content load failed', e));

  function render(d) {
    document.querySelectorAll('[data-k]').forEach(el => { el.textContent = get(d, el.dataset.k) || ''; });
    if (d.site?.description) document.querySelector('meta[name=description]').content = d.site.description;

    $('#stats').innerHTML = (d.stats || []).map(s => `<div class="stat"><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join('');

    $('#servicesGrid').innerHTML = (d.services || []).map((s, i) => `
      <article class="svc reveal" style="--c:${COLORS[i % 6]}">
        <div class="ico"><i data-lucide="${esc(s.icon || 'sparkles')}"></i></div>
        <h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
        <ul>${(s.items || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      </article>`).join('');
    $('#serviceSelect').insertAdjacentHTML('beforeend', (d.services || []).map(s => `<option>${esc(s.title)}</option>`).join('') + '<option>أخرى / استشارة</option>');

    $('#steps').innerHTML = (d.process || []).map(s => `<li class="reveal"><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></li>`).join('');

    // portfolio
    const items = d.portfolio || [];
    if (!items.length) $('#work').hidden = true;
    const cats = ['الكل', ...(d.portfolio_categories || []).filter(c => items.some(p => p.category === c))];
    $('#filters').innerHTML = cats.length > 2 ? cats.map((c, i) => `<button type="button" class="${i ? '' : 'on'}" data-c="${esc(c)}">${esc(c)}</button>`).join('') : '';
    const drawWork = cat => {
      const list = items.filter(p => cat === 'الكل' || p.category === cat);
      $('#workGrid').innerHTML = list.map(p => {
        const url = safeUrl(p.url), img = safeUrl(p.image);
        return `<article class="work">
          <div class="thumb">${img ? `<img src="${esc(img)}" alt="${esc(p.title)}" loading="lazy">` : `<div class="ph">${esc(p.title)}</div>`}</div>
          <div class="body"><span class="cat">${esc(p.category)}</span><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>
          ${(p.tags || []).length ? `<div class="tags">${p.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
          ${url ? `<a class="more" href="${esc(url)}" target="_blank" rel="noopener">زيارة المشروع <i data-lucide="arrow-up-left"></i></a>` : ''}</div>
        </article>`;
      }).join('') || '<p class="empty">لا توجد أعمال في هذا التصنيف حالياً.</p>';
      icons();
    };
    $('#filters').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      $('#filters .on')?.classList.remove('on'); b.classList.add('on'); drawWork(b.dataset.c);
    });
    drawWork('الكل');

    $('#packagesGrid').innerHTML = (d.packages || []).map(p => `
      <article class="pkg reveal ${p.featured ? 'feat' : ''}">
        <h3>${esc(p.name)}</h3><p class="for">${esc(p.for)}</p><div class="price">${esc(p.price)}</div>
        <ul>${(p.features || []).map(f => `<li><i data-lucide="check"></i>${esc(f)}</li>`).join('')}</ul>
        <a href="#contact" class="btn ${p.featured ? '' : 'btn-block'}" style="${p.featured ? '' : 'background:var(--navy);box-shadow:none'}">اطلب عرض سعر</a>
      </article>`).join('');

    const a = d.about || {};
    $('#aboutPhoto').src = safeUrl(a.photo) || 'assets/img/founder.jpg';
    $('#aboutPhoto').alt = a.name || '';
    $('#skills').innerHTML = (a.skills || []).map(s => `<span>${esc(s)}</span>`).join('');
    $('#timeline').innerHTML = (d.experience || []).map(x => `<li><small>${esc(x.period)}</small><b>${esc(x.title)}</b>${x.org ? `<span>${esc(x.org)}</span>` : ''}</li>`).join('');

    const t = d.testimonials || [];
    if (t.length) {
      $('#testimonials').hidden = false;
      $('#testiGrid').innerHTML = t.map(x => `<blockquote class="tst reveal"><p>“${esc(x.text)}”</p><b>${esc(x.name)}</b><small>${esc(x.role)}</small></blockquote>`).join('');
    }

    $('#faqList').innerHTML = (d.faq || []).map((f, i) => `<details class="reveal" ${i ? '' : 'open'}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');

    // contact
    const c = d.contact || {};
    const wa = `https://wa.me/${(c.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent('مرحباً SYFX، أرغب في الاستفسار عن خدماتكم')}`;
    $('#cWhats').href = wa; $('#waFloat').href = wa;
    waNumber = (c.whatsapp || '').replace(/\D/g, '');
    $('#cWhats').textContent = 'محادثة واتساب مباشرة';
    $('#cPhone').href = 'tel:' + (c.phone || ''); $('#cPhone').textContent = c.phone || '';
    $('#cEmail').href = 'mailto:' + (c.email || ''); $('#cEmail').textContent = c.email || '';
    const SOC = { linkedin: 'linkedin', behance: 'palette', instagram: 'instagram', x: 'twitter', facebook: 'facebook' };
    $('#social').innerHTML = Object.entries(d.social || {}).filter(([, v]) => safeUrl(v)).map(([k, v]) => `<a href="${esc(v)}" target="_blank" rel="noopener" aria-label="${k}"><i data-lucide="${SOC[k] || 'link'}"></i></a>`).join('');

    icons(); observe();
  }

  function icons() { window.lucide && lucide.createIcons(); }
  function observe() {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
    document.querySelectorAll('.reveal:not(.in)').forEach(el => io.observe(el));
  }
  observe();

  // contact form (falls back to WhatsApp when PHP is not available, e.g. GitHub Pages)
  let waNumber = '';
  const form = $('#contactForm'), msg = $('#formMsg');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    if (!fd.get('name') || !fd.get('contact') || !fd.get('message')) { msg.className = 'form-msg err'; msg.textContent = 'يرجى تعبئة الاسم ووسيلة التواصل وتفاصيل المشروع.'; return; }
    const btn = form.querySelector('button'); btn.disabled = true; msg.className = 'form-msg'; msg.textContent = 'جارٍ الإرسال…';
    try {
      const r = await fetch('api/contact.php', { method: 'POST', body: fd });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'fail');
      msg.className = 'form-msg ok'; msg.textContent = 'تم استلام طلبك بنجاح، سنتواصل معك قريباً ✓'; form.reset();
    } catch (err) {
      if (waNumber) {
        const t = `مرحباً SYFX 👋\nالاسم: ${fd.get('name')}\nالتواصل: ${fd.get('contact')}\nالخدمة: ${fd.get('service') || '-'}\nالميزانية: ${fd.get('budget') || '-'}\n\n${fd.get('message')}`;
        window.open(`https://wa.me/${waNumber}?text=${encodeURIComponent(t)}`, '_blank', 'noopener');
        msg.className = 'form-msg ok'; msg.textContent = 'تم تجهيز طلبك في واتساب — اضغط إرسال هناك ✓';
      } else { msg.className = 'form-msg err'; msg.textContent = 'تعذّر الإرسال الآن، يرجى التواصل عبر البريد.'; }
    } finally { btn.disabled = false; }
  });
})();
