// Экран ученика: вход по PIN, команда, ответы с телефона, результат каждого вопроса и итог.
import { h, fill, store, go, sound, confetti, ic, icon, DEV } from '../core.js';
import { t } from '../i18n.js';
import { page } from '../app.js';
import { connect } from '../ws.js';
import { Tug } from '../rope.js';
import { questionEl, rich } from '../content.js';
import { pinForm } from './home.js';
import { guardName } from './auth.js';
import { NAME_ERROR } from '../names.js';

const L = 'ABCDEF';
// Короткие реплики после ответа: каждый раз новая, чтобы не приедалось.
const CHEER = ['Точно в цель', 'Так держать', 'Керемет', 'Голова варит', 'Вот это скорость'];
const COMFORT = ['Мимо — следующий будет твоим', 'Не беда, играем дальше', 'Почти. Соберись'];
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
// Варианты с длинным текстом на телефоне идут списком в одну колонку — иначе слова рвутся посреди.
const plainLen = (x) => String(x || '').replace(/<[^>]*>|\$|\\[a-z]+/g, '').length;
const xml = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Водяной знак с именем ученика: снимок экрана с вопросом сразу показывает, чей он.
const watermark = (text) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='240' height='130'><text x='120' y='70' text-anchor='middle' transform='rotate(-22 120 65)' font-family='sans-serif' font-size='15' font-weight='600' fill='#808080' fill-opacity='.2'>${xml(text)}</text></svg>`)}")`;
const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } },
};

function joinForm(pin, error) {
  if (!pin) {
    return page(h('div', { class: 'wrap', style: { maxWidth: '440px', paddingTop: '40px' } }, h('div', { class: 'card pad-lg stack center' },
      h('h1', null, t('Войти в игру')), h('p', { class: 'muted' }, t('Введите PIN-код с доски')),
      error ? h('p', { style: { color: 'var(--bad)' } }, error) : null, pinForm(true))));
  }
  const name = h('input', { class: 'input', value: ls.get('tq_name') || '', maxLength: 24, autocomplete: 'name', placeholder: t('Имя и фамилия'), required: true, style: { fontSize: '17px' } });
  const guard = guardName(name);
  return page(h('div', { class: 'wrap', style: { maxWidth: '440px', paddingTop: '40px' } }, h('div', { class: 'card pad-lg stack' },
    h('div', { class: 'join-pin' }, h('small', null, t('Игра')), h('b', null, pin)),
    h('div', { class: 'vs-strip', 'aria-hidden': 'true' }, h('i', { class: 'a' }), h('span', { class: 'muted' }, 'vs'), h('i', { class: 'b' })),
    error ? h('p', { style: { color: 'var(--bad)' } }, error) : null,
    h('form', { class: 'stack', onSubmit: (e) => {
      e.preventDefault();
      const nm = guard.check();
      if (!nm) return;
      ls.set('tq_name', nm);
      sessionStorage.setItem('tq_join_name', nm);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } },
    h('label', { class: 'field' }, h('span', null, t('Как тебя зовут?')), name,
      h('div', { class: 'small muted', style: { marginTop: '4px' } }, t('Настоящее имя, можно с фамилией — так тебя увидит учитель'))),
    guard.err,
    h('button', { class: 'btn primary big', style: { width: '100%' } }, t('Войти в игру'))),
    h('p', { class: 'small muted center' }, t('Есть аккаунт ученика?'), ' ', h('a', { href: '#/login', onClick: () => sessionStorage.setItem('tq_after_login', `#/join/${pin}`) }, t('Войдите')), ' — ', t('очки попадут в рейтинг')))));
}

export function play(pin) {
  const student = store.me?.role === 'student' ? store.me : null;
  const name = student?.name || sessionStorage.getItem('tq_join_name');
  if (!pin || !name) return joinForm(pin);
  sessionStorage.removeItem('tq_join_name');

  const headL = h('div');
  const headR = h('div');
  const body = h('div', { class: 'pbody' });
  const awayNote = h('div', { class: 'away-note hidden', role: 'status' });
  const root = h('div', { class: 'play', translate: 'no' }, h('div', { class: 'phead' }, headL, headR), h('div', { class: 'orn' }), awayNote, body, h('div', { class: 'dev stage-dev' }, DEV));
  let s = null;
  let key = '';
  let view = null;
  let tug = null;
  let lastReveal = '';
  let veiled = false;

  const conn = connect({
    onOpen: (c) => c.send({ t: 'join', pin, name, token: ls.get(`tq_tok_${pin}`) }),
    onStatus: (ok) => { root.style.filter = ok ? '' : 'grayscale(.6)'; },
    onMessage: (m) => {
      if (m.t === 'joined') {
        ls.set(`tq_tok_${m.pin}`, m.token);
        // Учитель нажал «Сыграть ещё раз»: переходим в новую игру с тем же именем.
        if (m.pin !== pin) { sessionStorage.setItem('tq_join_name', name); go(`#/join/${m.pin}`); }
        return;
      }
      if (m.t === 'error') {
        root.cleanup();
        const msg = { nopin: t('Игра с таким PIN не найдена. Проверьте код на доске.'), name: t('Введите имя (минимум 2 буквы)'), badname: t(NAME_ERROR), full: t('В игре уже слишком много участников') }[m.code] || t('Ошибка');
        root.replaceWith(joinForm(m.code === 'nopin' ? '' : pin, msg));
        return;
      }
      if (m.t === 'kicked') {
        conn.close();
        fill(body, info('logout', t('Учитель удалил вас из игры')), h('div', { class: 'center' }, h('a', { class: 'btn primary', href: '#/join' }, t('Ввести другой PIN'))));
        return;
      }
      if (m.t === 'tick') { if (s) { s.rope = m.rope; s.teamScore = m.teamScore; } tug?.set(m.rope); return; }
      if (m.t !== 'state') return;
      s = m;
      if (s.mode === 'tug' && !tug) { tug = new Tug({ labels: false }); tug.set(s.rope, null); }
      root.className = `play ${s.me.team || ''}${veiled ? ' veil' : ''}`;
      fill(headL, h('div', null, s.me.name), s.me.team && s.teams ? h('div', { class: 'small', style: { color: 'var(--d-sub)' } }, `${t('Команда')} «${s.teams[s.me.team].name}»`) : null);
      fill(headR, h('div', { style: { textAlign: 'right' } }, h('div', { style: { fontWeight: 600 } }, s.me.score), h('div', { class: 'small', style: { color: 'var(--d-sub)' } }, `#${s.me.rank} ${t('из')} ${s.me.of}`)));
      body.style.setProperty('--wm', watermark(`${s.me.name} · ${s.pin}`));
      if (s.phase !== 'question') awayNote.classList.add('hidden');
      const k = `${s.phase}:${s.qi}:${s.mine ? 1 : 0}:${s.canAnswer}:${s.me.team}:${s.locked ? 1 : 0}`;
      if (k !== key) { key = k; view = build(s); fill(body, view.el); }
      view.update?.(s);
    },
  });
  const send = (m) => conn.send(m);
  const tugBox = () => (tug ? h('div', { style: { borderRadius: '14px', overflow: 'hidden' } }, tug.el) : null);
  const info = (ico, title, sub) => h('div', { class: 'center stack' }, ico ? h('div', { class: 'big-mark', html: icon(ico), style: { color: 'var(--d-sub)' } }) : null, h('h2', null, title), sub ? h('p', { style: { color: 'var(--d-sub)' } }, sub) : null);

  function answerUi(q) {
    const pick = (value, btn) => {
      if (btn) btn.classList.add('picked');
      navigator.vibrate?.(30);
      sound.pop();
      send({ t: 'answer', value });
    };
    if (q.type === 'choice') {
      const list = q.options.some((o) => plainLen(o.text) > 20 || o.image);
      return h('div', { class: `opts${list ? ' list' : ''}` }, q.options.map((o, k) => h('button', { class: `opt o${k % 6}`, onClick: (e) => pick(k, e.currentTarget) },
        h('span', { class: 'L' }, L[k]), h('span', { class: 'rich', html: rich(o.text) }), o.image ? h('img', { src: o.image, alt: '' }) : null)));
    }
    if (q.type === 'match') return matchUi(q, pick);
    if (q.type === 'truefalse') {
      return h('div', { class: 'opts' }, h('button', { class: 'opt o3', onClick: (e) => pick(true, e.currentTarget) }, h('span', { class: 'L' }, '✓'), t('Верно')),
        h('button', { class: 'opt o0', onClick: (e) => pick(false, e.currentTarget) }, h('span', { class: 'L' }, '✗'), t('Неверно')));
    }
    const inp = h('input', { class: 'input', inputmode: q.type === 'number' ? 'decimal' : 'text', autocomplete: 'off', maxLength: 200,
      placeholder: q.type === 'number' ? t('Число') : t('Ваш ответ'), style: { fontSize: '24px', textAlign: 'center', height: '56px' } });
    setTimeout(() => inp.focus(), 50);
    return h('form', { class: 'stack', onSubmit: (e) => { e.preventDefault(); if (inp.value.trim()) pick(inp.value.trim()); } },
      inp, h('button', { class: 'btn primary big', style: { width: '100%' } }, t('Ответить')));
  }

  // Соответствие на телефоне: для каждой строки слева касанием выбрать букву справа.
  function matchUi(q, pick) {
    const choice = q.left.map(() => null);
    const send = h('button', { class: 'btn primary big', style: { width: '100%' }, disabled: true,
      onClick: () => pick(choice) }, t('Ответить'));
    const rows = q.left.map((text, i) => {
      const btns = q.right.map((_, k) => h('button', { type: 'button', class: 'mpick', 'aria-label': `${i + 1} — ${L[k]}`, onClick: () => {
        choice[i] = choice[i] === k ? null : k;
        btns.forEach((b, j) => b.classList.toggle('on', choice[i] === j));
        send.disabled = choice.some((c) => c === null);
      } }, L[k]));
      return h('div', { class: 'mq' }, h('div', { class: 'mq-l' }, h('span', { class: 'L' }, i + 1), h('span', { class: 'rich', html: rich(text) })), h('div', { class: 'mq-r' }, btns));
    });
    return h('div', { class: 'stack' },
      h('div', { class: 'card match-key' }, q.right.map((text, k) => h('div', { class: 'mrow' }, h('span', { class: 'L' }, L[k]), h('span', { class: 'rich', html: rich(text) })))),
      rows, send);
  }

  function build(st) {
    const q = st.question;
    switch (st.phase) {
      case 'lobby': {
        const count = h('p', { style: { color: 'var(--d-muted)' } });
        const choose = st.teams && !st.opts.autoTeams;
        const el = h('div', { class: 'stack center' },
          h('h2', null, `${t('Ты в игре')}, ${st.me.name}`),
          choose ? h('div', { class: 'stack' }, h('b', null, t('Выбери команду')), h('div', { class: 'team-pick' }, ['A', 'B'].map((tm) =>
            h('button', { class: `bg${tm} ${st.me.team === tm ? 'on' : ''}`, onClick: () => send({ t: 'team', team: tm }) }, st.teams[tm].name))))
            : st.me.team ? h('div', { class: 'team-badge' }, `${t('Твоя команда')}: `, h('span', { class: `t${st.me.team}`, style: { color: st.me.team === 'A' ? 'var(--red)' : 'var(--blue)' } }, st.teams[st.me.team].name)) : null,
          h('div', { class: 'wait-dots', style: { color: 'var(--d-sub)' } }, t('Ждём, когда учитель начнёт')), count, tugBox());
        return { el, update: (x) => { count.textContent = `${t('В игре')}: ${x.lobby.length}`; } };
      }
      case 'question': {
        if (st.mine) return { el: info('check', t('Ответ принят'), t('Ждём остальных…')) };
        if (st.locked) return { el: info('lock', t('Ответ на этот вопрос не засчитан'), t('Ты уходил со страницы во время вопроса. В этой игре включён строгий режим.')) };
        const bar = h('i', { style: { transform: 'scaleX(1)' } });
        const lead = h('div', { class: 'center' });
        const area = h('div', { class: 'stack hidden' },
          st.canAnswer ? null : h('div', { class: `turn bg${st.activeTeam}` }, `${t('Сейчас отвечает команда')} «${st.teams[st.activeTeam].name}»`),
          q.text || q.image || q.video ? h('div', { class: `card qcard${plainLen(q.text) > 110 ? ' long' : ''}` }, questionEl(q)) : h('p', { class: 'center' }, t('Смотрите вопрос на доске')),
          st.canAnswer ? answerUi(q) : null);
        return { el: h('div', { class: 'stack wm' }, h('div', { class: 'row between' }, h('b', null, `${t('Вопрос')} ${st.qi + 1} / ${st.total}${q.double ? ' · ×2' : ''}`)),
          h('div', { class: 'timebar' }, bar), lead, area, tugBox()), bar, lead, area };
      }
      case 'grading': return { el: info('clock', t('Учитель проверяет ответы'), t('Сейчас узнаем результат')) };
      case 'reveal': {
        const mine = st.mine;
        const g = mine?.grade ?? 0;
        const mark = !mine ? '—' : g === 1 ? '✓' : g > 0 ? '½' : '✗';
        const kind = !mine ? 'none' : g === 1 ? 'good' : g > 0 ? 'part' : 'bad';
        const fresh = lastReveal !== key;
        if (fresh) {
          lastReveal = key;
          if (mine) (g ? sound.good() : sound.bad());
          if (g) navigator.vibrate?.([30, 40, 30]); else if (mine) navigator.vibrate?.(120);
          if (g === 1 && st.me.streak >= 3) confetti(undefined, 50);
        }
        const pts = mine?.points ? h('div', { class: 'pts' }, `+${mine.points}`) : null;
        if (pts && fresh) countUp(pts, mine.points);
        return { el: h('div', { class: 'stack center' },
          h('div', { class: `react ${kind}` },
            h('div', { class: 'big-mark text' }, mark),
            h('h2', null, !mine ? (st.canAnswer ? t('Время вышло') : t('Отвечала другая команда')) : g === 1 ? t('Верно') : g > 0 ? t('Частично верно') : t('Неверно')),
            mine ? h('div', { class: 'cheer' }, t(pickOne(g ? CHEER : COMFORT))) : null,
            pts),
          st.me.streak >= 2 ? h('div', null, h('span', { class: 'streak-big' }, ic('flame'), `${t('Серия')} ×${st.me.streak}`)) : null,
          h('div', { class: 'card' }, h('div', { class: 'small muted' }, t('Правильный ответ')), h('div', { class: 'rich', style: { fontWeight: 600, fontSize: '20px' }, html: rich(st.reveal.correctText === 'true' ? t('Верно') : st.reveal.correctText === 'false' ? t('Неверно') : st.reveal.correctText) })),
          h('div', null, `${t('Место')}: #${st.me.rank} ${t('из')} ${st.me.of}`), tugBox()) };
      }
      case 'final': {
        const f = st.final;
        const teamWon = st.teams && st.winner && st.winner !== 'draw' && st.winner === st.me.team;
        if (teamWon || (!st.teams && st.me.rank <= 3)) { confetti(); sound.win(); }
        else if (st.teams) (st.winner === 'draw' ? sound.draw() : sound.lose());
        else sound.finish();
        if (tug) setTimeout(() => tug.win(st.winner), 300);
        return { el: h('div', { class: 'stack center' },
          st.teams ? h('div', { class: 'big-mark', html: icon(st.winner === 'draw' ? 'swap' : teamWon ? 'trophy' : 'users'), style: { color: teamWon ? 'var(--ribbon)' : 'var(--d-sub)' } }) : h('div', { class: 'big-mark text', style: { color: st.me.rank <= 3 ? 'var(--ribbon)' : 'var(--d-ink)' } }, `#${st.me.rank}`),
          h('h2', null, st.teams ? (st.winner === 'draw' ? t('Ничья') : `${t('Победила команда')} «${st.teams[st.winner].name}»`) : `${t('Твоё место')}: ${st.me.rank}`),
          tugBox(),
          h('div', { class: 'card stack' }, h('div', { class: 'row', style: { justifyContent: 'space-around' } },
            [[st.me.score, t('очков')], [`${f.correct}/${f.total}`, t('верных')], [f.bestStreak, t('лучшая серия')]].map(([v, l]) =>
              h('div', { class: 'stat' }, h('b', null, v), h('span', null, l))))),
          h('div', { class: 'row final-acts' }, h('a', { class: 'btn primary', href: '#/join' }, t('Новая игра')),
            student ? h('a', { class: 'btn', href: '#/s' }, ic('user'), t('Мой кабинет')) : h('a', { class: 'btn', href: '#/register/student' }, t('Создать аккаунт'))),
          student ? null : h('p', { class: 'small', style: { color: 'var(--d-muted)' } }, t('С аккаунтом очки сохраняются, а ты попадаешь в рейтинг лицея.'))) };
      }
      default: return { el: h('div') };
    }
  }

  // Очки за ответ набегают от нуля — так заметнее, сколько принёс ответ.
  function countUp(el, to) {
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 700);
      el.textContent = `+${Math.round(to * (1 - (1 - k) ** 3))}`;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (!s || s.phase !== 'question' || !view?.bar) return;
    const now = conn.now();
    if (now < s.opensAt) {
      const n = String(Math.ceil((s.opensAt - now) / 1000));
      if (view.lead.dataset.n !== n) {
        view.lead.dataset.n = n;
        fill(view.lead, h('div', { style: { color: 'var(--d-sub)' } }, t('Приготовься')), h('div', { class: 'big-mark text', style: { color: 'var(--ribbon)' } }, n));
      }
      return;
    }
    if (view.area.classList.contains('hidden')) { fill(view.lead); view.area.classList.remove('hidden'); }
    const left = Math.min(1, Math.max(0, (s.deadline - now) / (s.deadline - s.opensAt)));
    view.bar.style.transform = `scaleX(${left})`;
    view.bar.parentNode.classList.toggle('low', left < 0.25);
  };
  loop();

  // Защита от списывания. Снимок экрана браузер запретить не может, поэтому: текст не выделяется и не копируется,
  // нет меню долгого нажатия и перетаскивания картинок, на вопросе — имя ученика, а уход со страницы видит учитель.
  const open = () => s?.phase === 'question' && conn.now() >= s.opensAt;
  const report = () => {
    if (!open()) return;
    send({ t: 'away' });
    // В строгом режиме вместо подсказки сервер присылает экран «ответ не засчитан».
    if (!s.mine && !s.opts?.strict) {
      awayNote.textContent = t('Учитель видит, что ты уходил со страницы во время вопроса');
      awayNote.classList.remove('hidden');
    }
  };
  const block = (e) => { if (!e.target.closest?.('input, textarea')) e.preventDefault(); };
  const onKey = (e) => {
    if (e.key === 'PrintScreen') { report(); navigator.clipboard?.writeText('')?.catch(() => {}); return; }
    if ((e.ctrlKey || e.metaKey) && /^[acxpsu]$/i.test(e.key) && !e.target.closest?.('input')) e.preventDefault();
  };
  const veil = (on) => { veiled = on; root.classList.toggle('veil', on); };
  const onHide = () => { veil(document.hidden && open()); if (document.hidden) report(); };
  // Касание встроенного видео тоже уводит фокус в iframe — это не уход со страницы.
  const onBlur = () => setTimeout(() => { if (document.activeElement?.tagName !== 'IFRAME') { veil(open()); report(); } }, 0);
  const onFocus = () => veil(false);
  ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart'].forEach((ev) => root.addEventListener(ev, block));
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKey);
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);

  root.cleanup = () => {
    conn.close(); cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKey);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
  };
  return root;
}
