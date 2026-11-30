// Экран ведущего для доски/проектора: лобби с PIN и QR → вопрос → проверка → итоги вопроса → финал.
// Пробел, Enter или → (кликер) — следующий шаг, ← — назад к итогам прошлого вопроса.
import { h, fill, go, icon, ic, ask, modal, sound, confetti, fullscreen, subj, DEV } from '../core.js';
import { t } from '../i18n.js';
import { connect } from '../ws.js';
import { Tug } from '../rope.js';
import { questionEl, rich } from '../content.js';
import { MODE_NAMES } from './teacher.js';

const L = 'ABCDEF';

/** Соответствие: слева номера, справа буквы (в порядке, который видят ученики). reveal — показать верные пары. */
export function matchEl(q, reveal) {
  const left = q.left || q.pairs.map((p) => p.left);
  const right = q.right || q.order.map((j) => q.pairs[j].right);
  if (reveal && q.pairs) {
    return h('div', { class: 'match-board' }, q.pairs.map((p, i) => h('div', { class: 'mrow win' },
      h('span', { class: 'L' }, i + 1), h('span', { class: 'rich', html: rich(p.left) }), h('span', { class: 'arrow' }, '→'),
      h('span', { class: 'L' }, L[q.order.indexOf(i)]), h('span', { class: 'rich', html: rich(p.right) }))));
  }
  return h('div', { class: 'match-board two' },
    h('div', { class: 'stack' }, left.map((t0, i) => h('div', { class: 'mrow' }, h('span', { class: 'L' }, i + 1), h('span', { class: 'rich', html: rich(t0) })))),
    h('div', { class: 'stack' }, right.map((t0, i) => h('div', { class: 'mrow' }, h('span', { class: 'L' }, L[i]), h('span', { class: 'rich', html: rich(t0) })))));
}

export function optionsEl(q, reveal) {
  if (q.type === 'match') return matchEl(q, reveal);
  const items = q.type === 'choice' ? q.options.map((o, k) => ({ k, text: o.text, image: o.image, cls: `o${k % 6}` }))
    : q.type === 'truefalse' ? [{ k: true, text: t('Верно'), cls: 'o3' }, { k: false, text: t('Неверно'), cls: 'o0' }] : null;
  if (!items) return null;
  const max = reveal?.dist ? Math.max(1, ...reveal.dist) : 1;
  return h('div', { class: 'opts' }, items.map((o, i) => {
    const right = reveal && o.k === reveal.correct;
    return h('div', { class: `opt ${o.cls} ${reveal ? (right ? 'win' : 'dim') : ''}` },
      h('span', { class: 'L' }, q.type === 'choice' ? L[i] : o.k ? '✓' : '✗'),
      h('span', { class: 'rich', html: rich(o.text) }), o.image ? h('img', { src: o.image, alt: '' }) : null,
      reveal?.dist ? [h('span', { class: 'cnt' }, reveal.dist[i]), h('i', { class: 'bar-fill', style: { transform: `scaleX(${reveal.dist[i] / max})` } })] : null);
  }));
}

export const leaderboard = (players, n = 5, from = 0) => h('div', { class: 'board-lb' },
  h('h3', null, t('Лидеры')),
  players.slice(0, n).map((p, i) => h('div', { class: 'lb-row', style: { background: i === 0 ? 'var(--d-raised)' : 'transparent' } },
    h('span', { class: 'pos' }, i + 1 + from), h('span', { class: p.team ? `t${p.team}` : '' }, p.name),
    p.away ? h('span', { class: 'away-mark', title: t('Уходил со страницы во время вопроса') }, ic('eye'), p.away) : null,
    p.streak >= 3 ? h('span', { class: 'streak', title: t('Серия') }, ic('flame'), p.streak) : null, h('span', { class: 'sc' }, p.score))));

function timerEl() {
  const C = 2 * Math.PI * 42;
  const circle = h('div', { html: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" stroke="rgba(255,255,255,.15)" stroke-width="9" fill="none"/><circle class="arc" cx="50" cy="50" r="42" stroke="#f6e21a" stroke-width="9" fill="none" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg>` });
  const num = h('b');
  const el = h('div', { class: 'timer' }, circle.firstChild, num);
  const arc = el.querySelector('.arc');
  return { el, set(left, total) {
    num.textContent = Math.max(0, Math.ceil(left));
    arc.style.strokeDashoffset = C * (1 - Math.min(1, Math.max(0, left) / total));
    el.classList.toggle('low', left <= 5);
  } };
}

function scoreBar(s) {
  const a = h('div', { class: 'bgA' }); const b = h('div', { class: 'bgB' });
  const el = h('div', { class: 'scorebar' }, a, b);
  const update = (st) => {
    a.textContent = `${st.teams.A.name} · ${st.teamScore.A}`; b.textContent = `${st.teamScore.B} · ${st.teams.B.name}`;
    a.style.flexGrow = st.teamScore.A + 50; b.style.flexGrow = st.teamScore.B + 50;
  };
  update(s);
  return { el, update };
}

export function host(id) {
  const bar = h('div', { class: 'bar' });
  const body = h('div', { class: 'body' });
  const leadin = h('div', { class: 'leadin hidden' });
  // Большая плашка с канатом под вопросом: занимает всю оставшуюся высоту экрана, интерфейс её не закрывает.
  const sceneBg = h('div', { class: 'tug-plate', 'aria-hidden': 'true' });
  const sceneSlot = h('div', { class: 'tug-slot' }, sceneBg);
  const root = h('div', { class: 'stage' }, bar, h('div', { class: 'orn' }), body, leadin, h('div', { class: 'dev stage-dev' }, DEV));
  let s = null;
  let key = '';
  let view = null;
  let tug = null;
  let seenPlayers = 0;
  let lastSec = -1;
  const seen = new Set(); // ученики, чья плашка уже появилась в лобби: новые въезжают, старые стоят на месте

  const cmd = (type, extra) => conn.send({ t: type, ...extra });
  const conn = connect({
    onOpen: (c) => c.send({ t: 'host', id }),
    onStatus: (ok) => { if (!ok) bar.dataset.off = '1'; else delete bar.dataset.off; drawBar(); },
    onMessage: (m) => {
      if (m.t === 'moved') { go(`#/host/${m.id}`); return; }
      if (m.t === 'error') {
        fill(body, h('div', { class: 'winner' }, h('h2', null, t('Игра не найдена или уже завершена')), h('a', { class: 'btn primary', href: '#/t' }, t('В кабинет'))));
        return;
      }
      if (m.t !== 'state') return;
      const prev = s;
      s = m;
      if (s.mode === 'tug' && !tug) { tug = new Tug({ names: [s.teams.A.name, s.teams.B.name] }); tug.set(s.rope, null); }
      if (s.phase === 'lobby' && s.players.length > seenPlayers) sound.pop();
      seenPlayers = s.players.length;
      drawBar();
      const k = `${s.phase}:${s.qi}`;
      if (k !== key) {
        key = k;
        view = BUILD[s.phase](s, prev);
        fill(body, view.el);
        root.classList.toggle('fit-screen', view.el.classList.contains('fit'));
        const scene = useScene(s) && (s.phase === 'question' || s.phase === 'reveal');
        root.classList.toggle('scene', scene);
        if (scene) sceneMode(true);
      }
      view.update?.(s);
    },
  });

  function drawBar() {
    if (!s) return;
    fill(bar, 
      h('img', { src: '/img/icon-192.png', alt: '' }),
      h('div', null, h('div', { class: 'ttl' }, s.title), h('div', { class: 'small', style: { color: 'var(--d-sub)' } }, `${t(MODE_NAMES[s.mode])} · ${subj(s.subject).name}`)),
      h('div', { class: 'grow' }),
      bar.dataset.off ? h('span', { class: 'chip', style: { color: '#ff8a8a' } }, t('нет связи…')) : null,
      s.phase !== 'lobby' ? h('span', { class: 'chip' }, `PIN ${s.pin}`) : null,
      h('span', { class: 'chip' }, ic('users', { style: { width: '14px' } }), s.players.length),
      h('button', { class: 'btn icon', title: t('Звук'), html: icon(sound.on ? 'vol' : 'mute'), onClick: () => { sound.on = !sound.on; drawBar(); } }),
      h('button', { class: 'btn icon', title: t('Во весь экран'), html: icon('max'), onClick: fullscreen }),
      s.phase !== 'final' && s.phase !== 'lobby' ? h('button', { class: 'btn sm', onClick: async () => { if (await ask(t('Завершить игру сейчас и показать итоги?'))) cmd('finish'); } }, t('Завершить')) : null,
      h('button', { class: 'btn icon', title: t('Выйти в кабинет'), html: icon('logout'), onClick: async () => {
        if (s.phase === 'final' || await ask(t('Выйти? Игра останется доступной, вернуться можно с главной кабинета.'))) go('#/t');
      } }));
  }

  // Канат занимает оставшуюся высоту экрана: на ноутбуке 1366×768 и проекторе он виден целиком без прокрутки.
  const tugBlock = () => { sceneMode(false); return h('div', { class: 'tug-fit' }, h('div', { class: 'tug-box' }, tug.el)); };
  // Во время вопроса и разбора канат — большая плашка на всю ширину: лишнее небо сверху обрезается, человечки видны целиком.
  const wide = matchMedia('(min-width: 761px)');
  const useScene = (st) => Boolean(tug) && st.mode === 'tug' && wide.matches;
  function sceneMode(on) {
    if (!tug) return;
    const svg = tug.el;
    const a = svg.querySelector('.nameA'); const b = svg.querySelector('.nameB');
    if (!on) {
      svg.removeAttribute('preserveAspectRatio');
      [[a, 24], [b, 976]].forEach(([n, x]) => { n.setAttribute('x', x); n.setAttribute('y', 40); n.setAttribute('font-size', 26); });
      return;
    }
    if (svg.parentNode !== sceneBg) sceneBg.append(svg);
    svg.setAttribute('preserveAspectRatio', 'xMidYMax slice');
    // Названия команд — на земле под своими игроками, в видимой части сцены.
    const box = svg.getBoundingClientRect();
    const k = Math.max(box.width / 1000, box.height / 380) || 1;
    const x0 = Math.max(0, (1000 - box.width / k) / 2);
    [[a, x0 + 20], [b, 1000 - x0 - 20]].forEach(([n, x]) => { n.setAttribute('x', x); n.setAttribute('y', 342); n.setAttribute('font-size', 20); });
  }
  const onResize = () => { if (root.classList.contains('scene')) sceneMode(true); };
  addEventListener('resize', onResize);

  function playerMenu(p) {
    const other = p.team === 'A' ? 'B' : 'A';
    const m = modal({ title: p.name, body: h('div', { class: 'stack' },
      s.teams ? h('button', { class: 'btn', style: { width: '100%' }, onClick: () => { cmd('move', { pid: p.id, team: other }); m.close(); } }, ic('swap'), `${t('Перевести в команду')} «${s.teams[other].name}»`) : null,
      h('button', { class: 'btn danger', style: { width: '100%' }, onClick: () => { cmd('kick', { pid: p.id }); m.close(); } }, ic('x'), t('Удалить из игры'))) });
  }
  const pill = (p) => {
    const fresh = !seen.has(p.id);
    seen.add(p.id);
    return h('button', { class: `pl ${p.online ? '' : 'off'} ${fresh ? 'new' : ''}`, onClick: () => playerMenu(p) }, p.name);
  };

  const BUILD = {
    lobby(st) {
      const url = `${location.origin}/#/join/${st.pin}`;
      const teamsBox = h('div');
      const start = h('button', { class: 'btn primary big', onClick: () => cmd('start') });
      const mix = st.teams ? h('button', { class: 'btn', onClick: () => cmd('shuffleTeams') }, ic('shuffle'), t('Перемешать команды')) : null;
      const el = h('div', { class: 'stack fit' }, h('div', { class: 'lobby' },
        h('div', { class: 'qr' }, h('img', { src: `/api/qr?text=${encodeURIComponent(url)}`, alt: 'QR' })),
        h('div', { class: 'stack' },
          h('div', { style: { fontSize: '20px', color: 'var(--d-sub)' } }, t('Откройте'), ' ', h('span', { style: { color: 'var(--d-ink)' } }, location.host), ' ', t('и введите PIN:')),
          h('div', { class: 'pin-big' }, st.pin.replace(/(\d{3})(\d{3})/, '$1 $2')),
          teamsBox,
          h('div', { class: 'row' }, mix, start))),
      tug ? tugBlock() : null);
      return { el, update(x) {
        start.disabled = !x.players.length;
        mix?.classList.toggle('hidden', x.players.length < 2);
        fill(start, h('span', { html: icon('play'), style: { display: 'contents' } }), `${t('Начать игру')} · ${x.players.length}`);
        if (!x.players.length) return fill(teamsBox, h('div', { class: 'wait-dots', style: { fontSize: '18px', color: 'var(--d-sub)' } }, t('Ждём учеников')));
        fill(teamsBox, x.teams
          ? h('div', { class: 'teams-cols' }, ['A', 'B'].map((tm) => {
            const list = x.players.filter((p) => p.team === tm);
            return h('div', { class: `team-col ${tm}` }, h('h3', null, h('span', null, x.teams[tm].name), h('span', null, list.length)), list.map(pill));
          }), x.players.some((p) => !p.team) ? h('div', { style: { gridColumn: '1 / -1' } }, h('span', { class: 'small' }, t('Ещё выбирают команду:')), ' ', x.players.filter((p) => !p.team).map(pill)) : null)
          : h('div', { class: 'team-col' }, x.players.map(pill)));
      } };
    },

    question(st) {
      const q = st.question;
      const timer = timerEl();
      const answered = h('b', { style: { fontSize: '28px', fontWeight: 600 } });
      const sb = st.mode === 'duel' ? scoreBar(st) : null;
      const away = h('div', { class: 'away-list hidden' });
      // На телефоне ведущего канат стоит сразу под шапкой вопроса — иначе его не видно без прокрутки за длинными вариантами.
      const phoneTug = tug && st.mode === 'tug' && !wide.matches ? tugBlock() : null;
      const el = h('div', { class: 'stack fit' },
        h('div', { class: 'row between qtop qhead' },
          h('div', { class: 'row' }, h('span', { class: 'chip' }, h('span', { class: 'ribbon' }), `${t('Вопрос')} ${st.qi + 1} / ${st.total}`),
            q.double ? h('span', { class: 'chip' }, ic('zap', { style: { width: '14px' } }), `×2 ${t('очки')}`) : null),
          h('div', { class: 'row host-acts' },
            h('button', { class: 'btn', title: t('Добавить 5 секунд'), onClick: () => cmd('addTime') }, ic('clock'), t('+5 с')),
            h('button', { class: 'btn', onClick: () => cmd('next') }, ic('skip'), t('Завершить вопрос'))),
          h('div', { class: 'row qcount' }, h('div', { style: { textAlign: 'right' } }, answered, h('div', { class: 'small' }, t('ответили'))), timer.el)),
        away,
        st.mode === 'duel' ? h('div', { class: `turn bg${st.activeTeam}` }, `${t('Отвечает команда')} «${st.teams[st.activeTeam].name}»`) : null,
        phoneTug,
        h('div', { class: 'qbox' }, questionEl(q)),
        optionsEl(q) || h('div', { class: 'center on-phone', style: { fontSize: '20px', color: 'var(--d-sub)' } }, ic('phone', { style: { width: '20px', verticalAlign: 'middle' } }), ' ', t('Введите ответ на телефоне')),
        useScene(st) ? sceneSlot : tug && !phoneTug ? tugBlock() : sb?.el);
      return { el, timer, update(x) {
        answered.textContent = `${x.answered} / ${x.eligible}`;
        const gone = x.players.filter((p) => p.away);
        away.classList.toggle('hidden', !gone.length);
        fill(away, gone.length ? [h('span', { class: 'small' }, ic('eye'), ` ${t('Уходили со страницы')}:`),
          gone.map((p) => h('span', { class: `pl t${p.team || ''}` }, p.name, h('b', null, `×${p.away}`)))] : null);
        tug?.set(x.rope);
        sb?.update(x);
      } };
    },

    grading(st) {
      const list = h('div', { class: 'grade-list' });
      const el = h('div', { class: 'stack' },
        h('div', { class: 'qbox' }, questionEl(st.question)),
        h('h2', null, t('Оцените ответы')),
        st.accepted?.length ? h('div', { style: { color: 'var(--d-sub)' } }, t('Ожидаемые ответы:'), ' ', h('b', { style: { color: 'var(--d-ink)' } }, st.accepted.join(' / '))) : null,
        list,
        h('div', { class: 'row end' }, h('button', { class: 'btn primary big', onClick: () => cmd('gradeDone') }, ic('check'), t('Готово — показать результаты'))));
      return { el, update(x) {
        fill(list, ...x.grading.map((g) => h('div', { class: 'grade-item' },
          h('span', { class: 'n' }, `×${g.count}`), h('span', { class: 'grow' }, g.text),
          h('div', { class: 'seg' }, [[1, '✓', 'g1'], [0.5, '½', 'g05'], [0, '✗', 'g0']].map(([v, label, cls]) =>
            h('button', { class: `${cls} ${g.grade === v ? 'on' : ''}`, onClick: () => cmd('grade', { key: g.key, grade: v }) }, label))))));
      } };
    },

    reveal(st) {
      const q = st.question;
      const r = st.reveal;
      sound.good();
      if (tug) tug.set(st.rope);
      const last = st.qi + 1 >= st.total || st.winner;
      const scene = useScene(st);
      // На сцене-фоне кнопки — в верхней панели, чтобы не закрывать команды; иначе — внизу, как раньше.
      const acts = h('div', { class: `row ${scene ? '' : 'end '}host-acts` },
        st.qi > 0 ? h('button', { class: `btn${scene ? '' : ' big'}`, onClick: () => cmd('prev') }, ic('left'), t('Назад')) : null,
        h('button', { class: `btn primary${scene ? '' : ' big'}`, onClick: () => cmd('next') }, st.review ? t('Дальше') : last ? t('Итоги') : t('Следующий вопрос'), ic('right')));
      const el = h('div', { class: 'stack fit' },
        h('div', { class: 'row between qhead' }, h('span', { class: 'chip' }, h('span', { class: 'ribbon' }), `${t('Вопрос')} ${st.qi + 1} / ${st.total}`),
          h('div', { class: 'row' }, h('div', { style: { fontSize: '20px', fontWeight: 600 } }, `${t('Верно')}: ${r.right} / ${r.answered}`), scene ? acts : null)),
        st.winner && st.mode === 'tug' ? h('div', { class: 'winner' }, h('span', { class: 'ribbon' }), h('h1', null, st.teams[st.winner].name), h('div', { style: { color: 'var(--d-sub)' } }, t('Канат перетянут до конца'))) : null,
        st.review ? h('div', { class: 'review-note' }, t('Итоги прошлого вопроса')) : null,
        h('div', { class: 'reveal-grid' },
          h('div', { class: 'stack' },
            h('div', { class: 'qbox' }, questionEl(q)),
            optionsEl(q, r) || h('div', { class: 'qbox' }, h('div', { class: 'small muted' }, t('Правильный ответ')), h('div', { class: 'rich', style: { fontSize: '2rem', fontWeight: 600 }, html: rich(r.correctText) })),
            r.explain ? h('div', { class: 'rich', style: { fontSize: '18px', color: 'var(--d-sub)' }, html: rich(r.explain) }) : null),
          leaderboard(st.players, scene ? 3 : 5)),
        scene ? sceneSlot : tug ? tugBlock() : st.mode === 'duel' ? scoreBar(st).el : null,
        scene ? null : acts);
      return { el };
    },

    final(st) {
      const sm = st.summary;
      seen.clear();
      if (sm.winner === 'draw') sound.draw(); else sound.win();
      if (sm.winner !== 'draw') confetti();
      const teams = sm.teams;
      let top;
      if (teams) {
        if (tug) setTimeout(() => tug.win(sm.winner), 400);
        top = h('div', { class: 'stack fit' },
          h('div', { class: 'winner' }, sm.winner === 'draw' ? null : h('span', { class: 'ribbon' }), h('div', { style: { fontSize: '18px', color: 'var(--d-sub)' } }, t('Итог игры')),
            h('h1', null, sm.winner === 'draw' ? t('Ничья') : teams[sm.winner].name)),
          tug ? tugBlock() : null,
          h('div', { class: 'teams-cols' }, ['A', 'B'].map((tm) => h('div', { class: `team-col ${tm}`, style: { minHeight: 0 } },
            h('h3', null, h('span', null, teams[tm].name), sm.winner === tm ? h('span', { class: 'ribbon' }) : h('span')),
            h('div', { class: 'row', style: { gap: '24px' } },
              [[st.mode === 'tug' ? t('очков') : t('очков команды'), teams[tm].score], [t('верных'), teams[tm].correct], [t('ср. время'), teams[tm].avgTime ? `${teams[tm].avgTime} ${t('с')}` : '—'], [t('игроков'), teams[tm].players]]
                .map(([label, v]) => h('div', { class: 'stat' }, h('b', { style: { color: 'var(--d-ink)' } }, v), h('span', { style: { color: 'var(--d-sub)' } }, label))))))),
          leaderboard(st.players, 5));
      } else {
        const [p1, p2, p3] = sm.players;
        const col = (p, n) => (p ? h('div', { class: `p${n}` }, h('div', { style: { fontWeight: 600, fontSize: '18px', marginBottom: '4px' } }, p.name), h('div', { style: { marginBottom: '8px', color: 'var(--d-sub)' } }, p.score), h('div', { class: 'col' }, n)) : h('div'));
        top = h('div', { class: 'stack' }, h('div', { class: 'winner' }, h('h1', null, t('Итоги'))),
          h('div', { class: 'podium' }, col(p2, 2), col(p1, 1), col(p3, 3)), sm.players.length > 3 ? leaderboard(st.players.slice(3), 7, 3) : null);
      }
      const el = h('div', { class: 'stack fit' }, top,
        h('div', { class: 'row', style: { justifyContent: 'center' } },
          h('button', { class: 'btn primary big', onClick: (e) => { e.currentTarget.disabled = true; cmd('again'); } }, ic('play'), t('Сыграть ещё раз')),
          h('a', { class: 'btn big', href: `#/t/report/${st.id}` }, ic('chart'), t('Подробный отчёт')),
          h('a', { class: 'btn big', href: '#/t' }, t('В кабинет'))),
        h('p', { class: 'center', style: { color: 'var(--d-sub)' } }, t('«Сыграть ещё раз» — тот же квиз, ученики перейдут в новую игру сами, PIN вводить не нужно')));
      return { el };
    },
  };

  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (!s || s.phase !== 'question' || !view?.timer) { leadin.classList.add('hidden'); return; }
    const span = (s.deadline - s.opensAt) / 1000;
    const now = conn.now();
    if (now < s.opensAt) {
      const n = Math.ceil((s.opensAt - now) / 1000);
      leadin.classList.remove('hidden');
      if (leadin.dataset.n !== String(n)) {
        leadin.dataset.n = n;
        sound.count();
        fill(leadin, h('div', null, h('div', { style: { fontSize: '24px', fontWeight: 500, color: 'var(--d-sub)' } }, `${t('Вопрос')} ${s.qi + 1}`), h('b', null, n)));
      }
      view.timer.set(span, span);
      return;
    }
    if (!leadin.classList.contains('hidden')) { leadin.classList.add('hidden'); sound.go(); }
    const left = (s.deadline - now) / 1000;
    view.timer.set(left, span);
    const sec = Math.ceil(left);
    if (sec <= 5 && sec > 0 && sec !== lastSec) sound.tick();
    lastSec = sec;
  };
  loop();

  const onKey = (e) => {
    if (s?.phase === 'reveal' && ['ArrowLeft', 'PageUp'].includes(e.code)) { e.preventDefault(); cmd('prev'); return; }
    if (!s || !['Space', 'Enter', 'ArrowRight', 'PageDown'].includes(e.code) || e.target.closest('input,textarea,button,select')) return;
    e.preventDefault();
    if (s.phase === 'lobby') cmd('start');
    else if (s.phase === 'grading') cmd('gradeDone');
    else if (s.phase !== 'final') cmd('next');
  };
  document.addEventListener('keydown', onKey);
  root.cleanup = () => { conn.close(); cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); removeEventListener('resize', onResize); };
  return root;
}
