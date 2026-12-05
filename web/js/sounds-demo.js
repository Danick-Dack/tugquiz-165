// Страница прослушивания звуков: /sounds.html
import { sound, RECIPES } from './core.js';
import { t } from './i18n.js';

const NAMES = {
  win: 'Победа: фанфара, литавры и овации', lose: 'Поражение: грустный тромбон', draw: 'Ничья',
  finish: 'Финал: спокойные аплодисменты', good: 'Верный ответ', bad: 'Неверный ответ', pull: 'Рывок каната',
  go: 'Старт', count: 'Обратный отсчёт', pop: 'Новый игрок в лобби', tick: 'Нажатие кнопки',
};
const list = document.getElementById('list');
document.title = `${t('Звуки')} · TugQuiz`;
document.getElementById('ttl').textContent = `${t('Звуки')} TugQuiz`;
document.getElementById('hint').textContent = t('Нажмите на кнопку, чтобы послушать. На телефоне включите звук и уберите беззвучный режим.');
sound.on = true;
for (const key of Object.keys(NAMES).filter((k) => k in RECIPES)) {
  const b = document.createElement('button');
  b.className = 'btn big';
  b.style.cssText = 'width:100%;justify-content:flex-start';
  b.textContent = `▶ ${t(NAMES[key])}`;
  b.addEventListener('click', () => sound.play(key));
  list.append(b);
}
