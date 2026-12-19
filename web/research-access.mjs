const form = document.getElementById('study-entry');
const toggle = document.getElementById('study-toggle');
const fields = document.getElementById('study-fields');
const code = document.getElementById('study-code');
const submit = form.querySelector('button[type=submit]');
const message = document.getElementById('code-message');
const switcher = document.getElementById('access-language');
const direct = Boolean(switcher);
const labels = {
  zh: {hint:'输入访问码', field:'研究预览访问码', submit:'进入', empty:'请输入访问码。', invalid:'访问码不正确，请重试。',
    note:'请输入访问码查看研究预览。本页不招募参与者，也不保存研究答案。', back:'返回公开体验',
    busy:'验证中…', wait:'尝试次数过多，请一分钟后重试。', failed:'暂时无法验证，请检查网络后重试。'},
  en: {hint:'Enter access code', field:'Study preview access code', submit:'Enter', empty:'Enter your access code.', invalid:'Incorrect code. Try again.',
    note:'Enter your code to preview the study. This preview does not enroll participants or save answers.', back:'Back to the public experience',
    busy:'Checking…', wait:'Too many attempts. Try again in a minute.', failed:'Unable to verify. Check your connection and retry.'}
};
const language = () => document.documentElement.lang.startsWith('zh') ? 'zh' : 'en';
let issue = '', pending = null, active = false;
function update() {
  const copy = labels[language()];
  if (direct) {
    switcher.textContent = language() === 'zh' ? 'English' : '中文';
    document.getElementById('access-note').textContent = copy.note;
    document.getElementById('access-back').textContent = copy.back;
  }
  document.getElementById('study-submit').textContent = pending ? copy.busy : copy.submit;
  submit.disabled = Boolean(pending);
  code.readOnly = Boolean(pending);
  code.placeholder = copy.hint;
  code.setAttribute('aria-label', copy.field);
  code.setAttribute('aria-invalid', String(issue === 'invalid' || issue === 'empty'));
  form.classList.toggle('has-error', Boolean(issue));
  message.textContent = copy[issue] || '';
}
if (direct) {
  const lang = new URLSearchParams(location.search).get('lang');
  if (lang === 'zh' || (lang !== 'en' && navigator.language.startsWith('zh'))) document.documentElement.lang = 'zh-CN';
  switcher.addEventListener('click', () => {document.documentElement.lang = language() === 'zh' ? 'en' : 'zh-CN';});
}
new MutationObserver(update).observe(document.documentElement, {attributes:true, attributeFilter:['lang']});
function expand(open, focus = true) {
  fields.hidden = !open;
  code.disabled = !open;
  toggle.setAttribute('aria-expanded', String(open));
  if (!open) reset();
  if (focus) {
    (open ? code : toggle).focus({preventScroll:true});
    form.scrollIntoView({block:'nearest'});
  }
}
function reset() {
  pending?.abort();
  pending = null;
  code.value = '';
  issue = '';
  update();
}
toggle.addEventListener('click', () => expand(fields.hidden));
form.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.isComposing && !fields.hidden) {
    event.preventDefault();
    if (direct) reset(); else expand(false);
  }
});
code.addEventListener('input', () => { if (issue) { issue = ''; update(); } });
function showPreview(page) {
  const frame = document.createElement('iframe');
  frame.title = language() === 'zh' ? '研究预览' : 'Study preview';
  frame.className = 'study-frame';
  frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation');
  frame.referrerPolicy = 'no-referrer';
  if (!direct) history.pushState(null, '', '/study-preview/?lang=' + language());
  frame.srcdoc = page.replace('<html lang="en">', language() === 'zh' ? '<html lang="zh-CN">' : '<html lang="en">');
  reset();
  active = true;
  document.title = 'Follow Your Eye — Study flow preview';
  document.body.className = 'showing-preview';
  document.body.replaceChildren(frame);
  frame.focus();
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (fields.hidden || pending || active) return;
  const value = code.value.trim().toUpperCase();
  if (!value) {
    issue = 'empty';
  } else {
    const attempt = new AbortController();
    pending = attempt;
    issue = '';
    update();
    const timeout = setTimeout(() => attempt.abort(), 12000);
    try {
      const response = await fetch('https://fye-research-access.vincentliu0111.workers.dev/unlock', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({code:value}),
        cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:attempt.signal
      });
      const page = response.ok ? await response.text() : '';
      if (pending !== attempt) return;
      if (response.ok && page.startsWith('<!doctype html>') && page.includes('id="study-bank"')) {
        showPreview(page);
        return;
      }
      issue = response.status === 403 ? 'invalid' : response.status === 429 ? 'wait' : 'failed';
    } catch {
      if (pending !== attempt) return;
      issue = 'failed';
    } finally {
      clearTimeout(timeout);
      if (pending === attempt) pending = null;
    }
  }
  update();
  code.focus();
  code.select();
  form.scrollIntoView({block:'nearest'});
});
// A history traversal may reuse the home document for the study path.
window.addEventListener('popstate', () => {
  if (active || direct !== location.pathname.startsWith('/study-preview/')) location.reload();
});
window.addEventListener('pagehide', () => {
  reset();
  if (active) document.body.replaceChildren();
});
window.addEventListener('pageshow', () => {
  if (active) location.reload();
  else { reset(); expand(direct, false); }
});
reset();
expand(direct, false);
