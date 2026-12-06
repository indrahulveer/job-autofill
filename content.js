// Injected on demand (activeTab) into the page and its frames.
(function () {
  if (window.__jobAutofill) return;

  const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'file', 'password', 'checkbox', 'radio', 'image', 'color', 'range', 'date']);

  const norm = (s) =>
    (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const txt = (e) => (e.innerText || e.textContent || '');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (e) => e.getClientRects().length > 0;

  function collect(root, out) {
    root.querySelectorAll('input, textarea, select').forEach((el) => out.push(el));
    root.querySelectorAll('*').forEach((el) => {
      if (el.shadowRoot) collect(el.shadowRoot, out);
    });
    return out;
  }

  function isFillable(el) {
    if (el.disabled || el.readOnly) return false;
    if (el.tagName === 'INPUT' && SKIP_TYPES.has((el.type || 'text').toLowerCase())) return false;
    return el.getClientRects().length > 0;
  }

  // "primary" = human-visible text; "secondary" = machine names (name/id).
  function describe(el) {
    const primary = [];
    if (el.labels) el.labels.forEach((l) => primary.push(l.innerText || l.textContent));
    primary.push(el.getAttribute('aria-label'), el.placeholder, el.title);
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const root = el.getRootNode();
      lb.split(/\s+/).forEach((id) => {
        const n = root.getElementById ? root.getElementById(id) : null;
        if (n) primary.push(n.innerText || n.textContent);
      });
    }
    // Label rendered near the control but not linked: only trust a container holding exactly one control.
    let p = el.parentElement;
    for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
      if (p.querySelectorAll('input, select, textarea').length !== 1) break;
      const lab = p.querySelector('label, legend, [class*="label" i]');
      if (lab && !lab.contains(el)) {
        primary.push((lab.innerText || lab.textContent || '').slice(0, 120));
        break;
      }
      // plain text next to the control (e.g. <div><span>LinkedIn</span><input></div>)
      const t = (p.textContent || '').trim();
      if (t && t.length <= 80) {
        primary.push(t);
        break;
      }
    }
    return {
      primary: primary.map(norm).filter(Boolean),
      secondary: [el.name, el.id, el.getAttribute('data-testid'), el.getAttribute('data-qa')].map(norm).filter(Boolean),
      ac: (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/)
    };
  }

  function phraseHit(text, phrase) {
    return new RegExp('(^|\\s)' + esc(norm(phrase)) + '(\\s|$)').test(text);
  }

  function excluded(f, desc) {
    if (f.notAc && f.notAc.some((a) => desc.ac.includes(a))) return true;
    if (!f.not) return false;
    const all = desc.primary.concat(desc.secondary);
    return f.not.some((p) => { const re = new RegExp(p, 'i'); return all.some((t) => re.test(t)); });
  }

  function matchBuiltin(desc) {
    for (const f of JAF_FIELDS) {
      if (excluded(f, desc)) continue;
      if (f.ac && f.ac.some((a) => desc.ac.includes(a))) return f;
      if (f.exact && desc.primary.some((t) => f.exact.some((e) => t === norm(e)))) return f;
      if (f.aliases.some((a) => desc.primary.some((t) => phraseHit(t, a)))) return f;
    }
    for (const f of JAF_FIELDS) {
      if (excluded(f, desc)) continue;
      // machine names are noisy, so require a stricter match (alias without spaces too)
      if (f.aliases.some((a) => desc.secondary.some((t) => phraseHit(t, a) || t.replace(/\s/g, '') === norm(a).replace(/\s/g, '')))) return f;
    }
    return null;
  }

  function matchCustom(desc, custom) {
    const all = desc.primary.concat(desc.secondary);
    for (const c of custom || []) {
      const kws = (c.keywords || '').split(',').map((k) => k.trim()).filter(Boolean);
      if (c.value && kws.some((k) => all.some((t) => phraseHit(t, k)))) return c;
    }
    return null;
  }

  function setNative(el, val, keepFocus) {
    const proto =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype :
      el instanceof HTMLSelectElement ? HTMLSelectElement.prototype :
      HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    el.dispatchEvent(new Event('focus', { bubbles: true }));
    setter.call(el, val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (keepFocus) return;           // dropdown search boxes close on blur / change
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  // ---------- synonyms: country / nationality / Indian states / big cities ----------
  // Used ONLY to pick an entry in a dropdown (<select>, searchable list); plain text boxes get your text as typed.
  const SYN = [
    ['india', 'in', 'ind', 'republic of india', 'indian', 'bharat'],
    ['united states', 'usa', 'us', 'u s', 'u s a', 'united states of america', 'america', 'american'],
    ['united kingdom', 'uk', 'u k', 'gb', 'gbr', 'great britain', 'britain', 'british', 'england'],
    ['united arab emirates', 'uae', 'u a e', 'ae', 'are', 'emirati'],
    ['canada', 'ca', 'can', 'canadian'], ['australia', 'au', 'aus', 'australian'],
    ['singapore', 'sg', 'sgp', 'singaporean'], ['germany', 'de', 'deu', 'german', 'deutschland'],
    ['france', 'fr', 'fra', 'french'], ['netherlands', 'nld', 'dutch', 'holland'], ['ireland', 'ie', 'irl', 'irish'],
    ['saudi arabia', 'ksa', 'saudi'], ['china', 'cn', 'chn', 'chinese'], ['japan', 'jp', 'jpn', 'japanese'],
    ['sri lanka', 'lk', 'lka', 'sri lankan'], ['bangladesh', 'bd', 'bgd', 'bangladeshi'], ['nepal', 'np', 'npl', 'nepali', 'nepalese'],
    ['pakistan', 'pk', 'pak', 'pakistani'], ['south africa', 'za', 'zaf'], ['new zealand', 'nz', 'nzl'],
    // Indian states / UTs
    ['andhra pradesh', 'ap'], ['arunachal pradesh', 'ar'], ['assam', 'as'], ['bihar', 'br'], ['chhattisgarh', 'cg', 'ct'], ['goa', 'ga'],
    ['gujarat', 'gj'], ['haryana', 'hr'], ['himachal pradesh', 'hp'], ['jharkhand', 'jh'], ['karnataka', 'ka'], ['kerala', 'kl'],
    ['madhya pradesh', 'mp'], ['maharashtra', 'mh'], ['manipur', 'mn'], ['meghalaya', 'ml'], ['mizoram', 'mz'], ['nagaland', 'nl'],
    ['odisha', 'orissa', 'od'], ['punjab', 'pb'], ['rajasthan', 'rj'], ['sikkim', 'sk'], ['tamil nadu', 'tamilnadu', 'tn'],
    ['telangana', 'ts', 'tg'], ['tripura', 'tr'], ['uttar pradesh', 'up'], ['uttarakhand', 'uttaranchal', 'ut'], ['west bengal', 'wb'],
    ['delhi', 'new delhi', 'nct of delhi', 'national capital territory of delhi', 'dl', 'delhi ncr'], ['jammu and kashmir', 'jammu kashmir', 'jk'],
    ['ladakh'], ['chandigarh'], ['puducherry', 'pondicherry', 'py'], ['andaman and nicobar islands', 'andaman nicobar'],
    ['lakshadweep'], ['dadra and nagar haveli and daman and diu', 'dadra nagar haveli', 'daman and diu'],
    // same answer, different words (EEO / personal questions)
    ['prefer not to say', 'prefer not to answer', 'prefer not to disclose', 'decline to self identify', 'decline to answer', 'decline to identify', 'i don t wish to answer',
      'i do not wish to answer', 'i choose not to disclose', 'choose not to disclose', 'not specified', 'rather not say', 'i prefer not to answer', 'i do not want to answer', 'i don t want to answer'],
    ['male', 'man'], ['female', 'woman'], ['non binary', 'nonbinary', 'genderqueer', 'gender non conforming'],
    ['no', 'i am not a protected veteran', 'not a protected veteran', 'i am not a veteran', 'not a veteran', 'i do not have a disability', 'no i do not have a disability', 'no i don t have a disability'],
    ['yes', 'i have a disability', 'yes i have a disability', 'yes i have a disability or have had one in the past'],
    ['single', 'unmarried', 'never married'],
    // qualifications
    ['b tech', 'btech', 'b e', 'bachelor of technology', 'bachelor of engineering', 'bachelor s degree', 'bachelors degree', 'bachelor degree', 'bachelors', 'bachelor', 'undergraduate degree', 'undergraduate'],
    ['m tech', 'mtech', 'm e', 'master of technology', 'master of engineering', 'master s degree', 'masters degree', 'master degree', 'masters', 'master', 'postgraduate', 'post graduate'],
    ['mba', 'master of business administration', 'masters in business administration', 'pgdm'],
    ['b sc', 'bsc', 'bachelor of science'], ['m sc', 'msc', 'master of science'], ['b com', 'bcom', 'bachelor of commerce'], ['m com', 'mcom', 'master of commerce'],
    ['bca', 'bachelor of computer applications'], ['mca', 'master of computer applications'], ['phd', 'ph d', 'doctorate', 'doctor of philosophy'], ['diploma', 'polytechnic'],
    ['computer science', 'cse', 'cs', 'computer science engineering', 'computer science and engineering'], ['information technology', 'it'],
    ['electronics and communication', 'ece', 'electronics and communication engineering'], ['electrical and electronics', 'eee', 'electrical and electronics engineering'],
    ['mechanical engineering', 'mech', 'mechanical'],
    // how you heard about the job
    ['linkedin', 'linked in'], ['job portal', 'job board', 'job site', 'job website'],
    // common cities with two names
    ['bengaluru', 'bangalore', 'bengaluru urban', 'bangalore urban'], ['chennai', 'madras'], ['mumbai', 'bombay'],
    ['kolkata', 'calcutta'], ['gurugram', 'gurgaon'], ['pune', 'poona'], ['kochi', 'cochin', 'ernakulam'],
    ['thiruvananthapuram', 'trivandrum'], ['mysuru', 'mysore'], ['vadodara', 'baroda'], ['hyderabad', 'secunderabad'], ['noida', 'gautam buddha nagar']
  ];

  function variantsOf(value) {
    const out = [];
    const add = (t) => { t = norm(t); if (t && !out.includes(t)) out.push(t); };
    const parts = String(value).split(',').map((x) => x.trim()).filter(Boolean);
    [String(value)].concat(parts).forEach((t) => {
      add(t);
      const g = SYN.find((grp) => grp.includes(norm(t)));
      if (g) g.forEach(add);
    });
    return out;
  }

  const PLACEHOLDER = /^(select|choose|please select|please choose|pick|none selected|no selection)\b/;

  // items: [{text, value}] (already normalised). Returns the best index or -1.
  function bestIndex(items, value) {
    const cands = variantsOf(value);
    const ok = items.map((it, i) => ({ text: it.text, value: it.value || '', raw: it.raw || '', i })).filter((it) => it.text && !PLACEHOLDER.test(it.text));
    for (const c of cands) {                                   // 1) exact (text or value attribute)
      const h = ok.find((it) => it.text === c || it.value === c);
      if (h) return h.i;
    }
    const plus = /^\s*\+/.test(String(value));                 // "+91" must find "India (+91)" although "91" is short
    for (const c of cands) {                                   // 2) option contains the whole words, e.g. "India (+91)"
      if (c.length < 3 && !(plus && /^\d+$/.test(c))) continue;
      const re = new RegExp('(^|\\s)' + esc(c) + '(\\s|$)');
      const hits = ok.filter((it) => re.test(it.text)).sort((x, y) => x.text.length - y.text.length);
      if (hits.length) return hits[0].i;
    }
    const nv = ' ' + norm(value) + ' ';                        // 3) your value contains the option, e.g. "Bangalore, India" -> "India"
    const rev = ok.filter((it) => it.text.length >= 3 && nv.includes(' ' + it.text + ' ')).sort((x, y) => y.text.length - x.text.length);
    if (rev.length) return rev[0].i;
    return numericIndex(ok, value);                            // 4) "4" or "30 days" -> "3-5 years" / "1 month"
  }

  // A number typed in your profile ("4", "4.5 years", "30 days", "12 LPA") picks the dropdown range that holds it:
  // "3-5 years", "0 to 1", "Less than 1 year", "10+ years", "15 days", "1 month".
  function numericIndex(items, value) {
    const m = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(years?|yrs?|months?|mos?|days?|lpa|lakhs?)?$/);
    if (!m) return -1;
    let n = parseFloat(m[1]);
    const u = m[2] || '';
    if (/^mo/.test(u)) n *= 30;                                // compare notice periods in days
    const valueInDays = /^(day|mo)/.test(u);
    let best = -1, bestSpan = Infinity;
    items.forEach((it) => {
      const raw = String(it.raw || it.text || '').toLowerCase();
      const nums = (raw.match(/\d+(?:\.\d+)?/g) || []).map(Number);
      if (!nums.length) return;
      const mult = valueInDays && /month/.test(raw) ? 30 : 1;
      let lo, hi;
      if (nums.length === 1 && /(less than|below|under|up to|upto|within|maximum|max\b|<)/.test(raw)) { lo = 0; hi = nums[0] * mult; }
      else if (nums.length === 1 && /(more than|above|over|greater|at least|minimum|min\b|>|\+|or more|plus)/.test(raw)) { lo = nums[0] * mult; hi = Infinity; }
      else if (nums.length >= 2) { lo = Math.min(nums[0], nums[1]) * mult; hi = Math.max(nums[0], nums[1]) * mult; }
      else { lo = hi = nums[0] * mult; }
      if (n >= lo && n <= hi) {
        const span = hi - lo;
        if (best < 0 || span < bestSpan) { best = it.i; bestSpan = span; }
      }
    });
    return best;
  }

  function fillSelect(el, val) {
    const opts = Array.from(el.options);
    const i = bestIndex(opts.map((o) => ({ text: norm(o.text), value: norm(o.value), raw: o.text })), val);
    if (i < 0) return false;
    setNative(el, opts[i].value);
    return true;
  }

  // ---------- searchable / custom dropdowns (react-select, MUI, Workday, ARIA comboboxes) ----------
  function clickEl(e) {
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((t) =>
      e.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
  }

  function isCombo(el) {
    const role = (el.getAttribute('role') || '').toLowerCase();
    return role === 'combobox' || /^(list|both)$/.test(el.getAttribute('aria-autocomplete') || '') || el.getAttribute('aria-haspopup') === 'listbox';
  }

  const OPTION_SEL = '[role="option"], [class*="select__option" i], [class*="menu-item" i], [class*="dropdown-item" i], .pac-item, [id*="-option-" i]';

  function listOptions(el) {
    const root = el.getRootNode && el.getRootNode().getElementById ? el.getRootNode() : document;
    const ids = (el.getAttribute('aria-controls') || el.getAttribute('aria-owns') || '').split(/\s+/).filter(Boolean);
    let opts = [];
    ids.forEach((id) => {
      const l = root.getElementById(id);
      if (!l) return;
      if (l.matches(OPTION_SEL)) opts.push(l);
      else opts.push(...l.querySelectorAll(OPTION_SEL + ', li'));
    });
    opts = opts.filter(visible);
    if (!opts.length) opts = Array.from(root.querySelectorAll(OPTION_SEL)).filter(visible);
    return opts;
  }

  function pickFromList(el, value) {
    const opts = listOptions(el);
    if (!opts.length) return { found: false, any: false };
    const i = bestIndex(opts.map((o) => ({ text: norm(txt(o)), value: '', raw: txt(o) })), value);
    if (i < 0) return { found: false, any: true };
    clickEl(opts[i]);
    return { found: true, any: true };
  }

  async function fillCombo(el, value) {
    const first = String(value).split(',')[0].trim();
    const tries = Array.from(new Set([first].concat(variantsOf(value).filter((v) => v.length > 2).slice(0, 2))));
    let any = false;
    for (const t of tries) {
      if (el.focus) el.focus();
      clickEl(el);
      setNative(el, t, true);
      await sleep(380);
      const r = pickFromList(el, value);
      any = any || r.any;
      if (r.found) { await sleep(120); return true; }
    }
    if (!any) {                      // no suggestion list at all: it is just a text box, keep what we typed
      setNative(el, String(value));
      return true;
    }
    setNative(el, '');               // list shown but nothing matched: don't leave junk text in the search box
    return false;
  }

  async function fillTrigger(el, value) {
    clickEl(el);
    await sleep(320);
    const r = pickFromList(el, value);
    if (r.found) { await sleep(120); return true; }
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }

  function comboHasValue(el) {
    let p = el.parentElement;
    for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
      if (p.querySelectorAll('[role="combobox"]').length > 1) break;
      if (p.querySelector('[class*="singleValue" i], [class*="single-value" i], [class*="multiValue" i], [class*="multi-value" i], [class*="selected-value" i]')) return true;
    }
    return false;
  }

  function alreadyFilled(el, desc) {
    if (el.tagName === 'SELECT') return el.selectedIndex > 0 && norm(el.options[el.selectedIndex].text) !== '';
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {   // custom dropdown trigger
      const t = norm(txt(el));
      return !!t && !PLACEHOLDER.test(t) && !(desc && desc.primary.includes(t));
    }
    if ((el.value || '').trim() !== '') return true;
    return isCombo(el) && comboHasValue(el);
  }

  function flash(el) {
    const old = el.style.outline;
    el.style.outline = '2px solid #34a853';
    setTimeout(() => (el.style.outline = old), 1500);
  }

  async function apply(el, value) {
    if (el.tagName === 'SELECT') return fillSelect(el, value);
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return fillTrigger(el, value);
    if (el instanceof HTMLInputElement && isCombo(el)) return fillCombo(el, value);
    let v = value;
    if ((el.type || '').toLowerCase() === 'number') {
      const n = parseFloat(String(value).replace(/,/g, ''));
      if (isNaN(n)) return false;
      v = String(n);
    }
    setNative(el, v);
    return true;
  }

  // ---------- which section of the form is this field in? ----------
  // A bare "Location" / "City" inside an Experience / Employment block is the EMPLOYER's location, not where you live.
  const HEADING_SEL = 'h1, h2, h3, h4, h5, h6, legend, [role="heading"], [class*="heading" i], [class*="section-title" i], [class*="sectionTitle" i]';
  const EXP_RE = /\b(work experience|experience|employment|work history|employer|professional experience|previous (job|work|employer)|job history|career history)\b/;
  const NOT_EXP_RE = /\b(education|academic|qualifications?|schooling)\b/;

  function sectionHeading(el) {
    let p = el.parentElement;
    for (let i = 0; i < 8 && p; i++, p = p.parentElement) {
      const kids = Array.from(p.children);
      let h = kids.find((c) => c !== el && c.matches(HEADING_SEL) && txt(c).trim().length < 90);
      if (!h && p.previousElementSibling && p.previousElementSibling.matches(HEADING_SEL)) h = p.previousElementSibling;
      if (h) return norm(txt(h));
      const al = (p.matches('section, fieldset, [role="group"], [role="region"]') && p.getAttribute('aria-label')) || '';
      if (al) return norm(al);
    }
    return '';
  }

  function resolveField(el, desc) {
    let f = matchBuiltin(desc);
    if (f && (f.key === 'location' || f.key === 'city')) {
      const h = sectionHeading(el);
      if (h && EXP_RE.test(h) && !NOT_EXP_RE.test(h)) f = JAF_FIELDS.find((x) => x.key === 'workLocation') || null;
      else if (h && NOT_EXP_RE.test(h)) return null;        // a school's location is not where you live
    }
    return f;
  }

  function planFor(el, desc, profile, custom) {
    const c = matchCustom(desc, custom);
    if (c) return { value: c.value, key: 'custom' };
    const f = resolveField(el, desc);
    if (!f || !profile[f.key]) return null;
    // a textarea is only for free-text fields, to avoid dumping a summary into e.g. a "location" box
    if (el.tagName === 'TEXTAREA' && !f.multiline && f.key !== 'skills') return null;
    // choice questions are only answered by dropdowns / radios / buttons, never typed into a text box
    if (f.options && el.tagName !== 'SELECT' && el instanceof HTMLInputElement) return null;
    return { value: profile[f.key], key: f.key };
  }

  function collectTriggers() {
    const out = [];
    document.querySelectorAll('[role="combobox"], button[aria-haspopup="listbox"], [role="button"][aria-haspopup="listbox"]').forEach((el) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
      if (el.querySelector('input, textarea, select')) return;            // the inner input is handled on its own
      if (el.getAttribute('aria-disabled') === 'true' || el.disabled || !visible(el)) return;
      out.push(el);
    });
    return out;
  }

  const FIRST = new Set(['country', 'citizenship']);   // fill these first: they reload the state / city lists

  async function fillPage(data) {
    const profile = (data && data.profile) || {};
    const custom = (data && data.custom) || [];
    const overwrite = !!(data && data.overwrite);
    const done = new WeakSet();
    let count = 0;

    const plan = (firstPass) => {
      const jobs = [];
      collect(document, []).concat(collectTriggers()).forEach((el) => {
        if (done.has(el) || !isFillable(el)) return;
        const desc = describe(el);
        if (!overwrite && alreadyFilled(el, desc)) return;
        const p = planFor(el, desc, profile, custom);
        if (!p || !p.value) return;
        if (firstPass !== FIRST.has(p.key)) return;
        jobs.push({ el, value: p.value });
      });
      return jobs;
    };

    for (const firstPass of [true, false]) {
      const jobs = plan(firstPass);
      for (const j of jobs) {
        if (!j.el.isConnected) continue;
        done.add(j.el);
        let ok = false;
        try { ok = await apply(j.el, j.value); } catch (e) { ok = false; }
        if (ok) { count++; flash(j.el); }
      }
      if (firstPass && jobs.length) await sleep(450);   // let dependent dropdowns (state / city) load
    }
    count += fillChoices(profile, overwrite);
    return count;
  }

  // ---------- radio buttons, role=radio and Yes/No / Male/Female button pairs ----------
  function optionLabel(el) {
    if (el.tagName === 'INPUT') {
      const parts = [];
      if (el.labels) el.labels.forEach((l) => parts.push(txt(l)));
      if (!parts.join('').trim()) parts.push(el.getAttribute('aria-label') || '');
      if (!parts.join('').trim() && el.closest('label')) parts.push(txt(el.closest('label')));
      if (!parts.join('').trim() && el.nextSibling) parts.push(el.nextSibling.textContent || '');
      if (!parts.join('').trim() && el.nextElementSibling) parts.push(txt(el.nextElementSibling));
      if (!parts.join('').trim()) parts.push(el.value || '');
      return norm(parts.join(' '));
    }
    return norm(el.getAttribute('aria-label') || txt(el));
  }

  function isChosen(el) {
    return el.checked === true || el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true';
  }

  // Finds the question text for a group of options: legend / aria label, else the nearest ancestor
  // that carries extra text but does not contain any other group's options.
  function questionFor(opts, allOpts) {
    const first = opts[0];
    const fs = first.closest('fieldset');
    if (fs && fs.querySelector('legend')) return norm(txt(fs.querySelector('legend')));
    const rg = first.closest('[role="radiogroup"], [role="group"]');
    if (rg) {
      const own = rg.getAttribute('aria-label');
      const lb = rg.getAttribute('aria-labelledby');
      const byId = lb ? lb.split(/\s+/).map((id) => { const n = document.getElementById(id); return n ? txt(n) : ''; }).join(' ') : '';
      if ((own || byId).trim()) return norm((own || '') + ' ' + byId);
    }
    const mine = new Set(opts);
    let p = first.parentElement, best = '';
    for (let i = 0; i < 7 && p; i++, p = p.parentElement) {
      if (allOpts.some((o) => !mine.has(o) && p.contains(o))) break;       // reached a neighbouring question
      let t = txt(p);
      opts.forEach((o) => { t = t.replace(txt(o), ' '); });
      t = norm(t);
      if (t.length >= 8) { best = t; break; }
    }
    return best.slice(0, 1500);
  }

  function pickOption(opts, value) {
    const cands = variantsOf(value);                  // "Man" = "Male", "Decline to answer" = "Prefer not to say" ...
    if (!cands.length) return null;
    const labels = opts.map(optionLabel);
    for (const v of cands) { const i = labels.findIndex((l) => l === v); if (i >= 0) return opts[i]; }
    for (const v of cands) { const i = labels.findIndex((l) => l.startsWith(v + ' ')); if (i >= 0) return opts[i]; }
    for (const v of cands) {
      const re = new RegExp('(^|\\s)' + esc(v) + '(\\s|$)');
      const i = labels.findIndex((l) => l.length <= 40 && re.test(l));
      if (i >= 0) return opts[i];
    }
    return null;
  }

  function matchChoice(question) {
    for (const f of JAF_FIELDS) {
      if (!f.options) continue;
      if (f.aliases.some((a) => phraseHit(question, a))) return f;
    }
    return null;
  }

  function fillChoices(profile, overwrite) {
    const groups = [];
    const used = new Set();

    // 1) native radio buttons, grouped by name + form
    const radios = new Map();
    const hosts = new Map();      // radios without a name: group by the container that holds the label + input
    collect(document, []).forEach((el) => {
      if (el.tagName !== 'INPUT' || (el.type || '').toLowerCase() !== 'radio' || el.disabled) return;
      let nm = el.name;
      if (!nm) {
        const lab = el.closest('label');
        const host = el.closest('[role="radiogroup"], fieldset') || (lab ? lab.parentElement : el.parentElement) || document.body;
        if (!hosts.has(host)) hosts.set(host, 'noname-' + hosts.size);
        nm = hosts.get(host);
      }
      const k = nm + '|' + (el.form ? Array.prototype.indexOf.call(document.forms, el.form) : -1);
      if (!radios.has(k)) radios.set(k, []);
      radios.get(k).push(el);
    });
    radios.forEach((g) => groups.push(g));

    // 2) ARIA radios (custom components)
    const aria = new Map();
    document.querySelectorAll('[role="radio"]').forEach((el) => {
      if (el.getAttribute('aria-disabled') === 'true') return;
      const host = el.closest('[role="radiogroup"]') || el.parentElement;
      if (!aria.has(host)) aria.set(host, []);
      aria.get(host).push(el);
    });
    aria.forEach((g) => groups.push(g));

    // 3) plain buttons used as a pair/short list of answers: group siblings with short text
    const btns = new Map();
    document.querySelectorAll('button, [role="button"]').forEach((el) => {
      if (el.disabled || el.getAttribute('role') === 'radio' || (el.type || '') === 'submit') return;
      if (el.getAttribute('aria-haspopup') === 'listbox') return;           // dropdown triggers are handled in fillPage
      const t = optionLabel(el);
      if (!t || t.length > 25 || el.getClientRects().length === 0) return;
      const host = el.parentElement;
      if (!host) return;
      if (!btns.has(host)) btns.set(host, []);
      btns.get(host).push(el);
    });
    btns.forEach((g) => { if (g.length >= 2 && g.length <= 6) groups.push(g); });

    const allOpts = groups.flat();
    let n = 0;
    groups.forEach((opts) => {
      if (opts.some((o) => used.has(o))) return;
      const f = matchChoice(questionFor(opts, allOpts));
      if (!f || !profile[f.key]) return;
      if (!overwrite && opts.some(isChosen)) return;
      const target = pickOption(opts, profile[f.key]);
      if (!target) return;
      opts.forEach((o) => used.add(o));
      target.click();
      flash(target.tagName === 'INPUT' && target.labels && target.labels[0] ? target.labels[0] : target);
      n++;
    });
    return n;
  }

  function insertActive(value) {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    if (!el) return false;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      setNative(el, value);
      return true;
    }
    if (el.isContentEditable) {
      return document.execCommand('insertText', false, value);
    }
    return false;
  }

  window.__jobAutofill = { fillPage, insertActive };
})();
