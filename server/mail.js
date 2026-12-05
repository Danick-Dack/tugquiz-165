// Письма для восстановления пароля. Почтовый ящик (обычно Gmail с паролем приложения) настраивает администратор.
import nodemailer from 'nodemailer';
import { getSetting } from './db.js';

export const mailConf = () => getSetting('mail', {});
export const mailReady = () => { const m = mailConf(); return Boolean(m.host && m.user && m.pass && m.site); };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function transport(m) {
  const port = Number(m.port) || 465;
  return nodemailer.createTransport({
    host: m.host, port, secure: port === 465, auth: { user: m.user, pass: m.pass },
    connectionTimeout: 15e3, greetingTimeout: 15e3, socketTimeout: 20e3,
  });
}

export async function sendMail(to, subject, text, html, conf = mailConf()) {
  await transport(conf).sendMail({ from: `"TugQuiz" <${conf.user}>`, to, subject, text, html });
}

// В письмо не попадает текст, который пользователь мог вписать сам (имя могло бы стать фишинговой фразой):
// только логин (латиница, цифры, точка, _ и -) и наша ссылка.
const btn = (href, label) => `<a href="${esc(href)}" style="display:inline-block;background:#0f6b38;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${esc(label)}</a>`;
const wrap = (body) => `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1b1d18;max-width:520px">${body}</div>`;

// Язык письма берётся из заголовка X-Lang, который шлёт сайт (ru / kk / en); по умолчанию русский.
export const mailLang = (req) => { const l = String(req?.headers?.['x-lang'] || ''); return l === 'kk' || l === 'en' ? l : 'ru'; };

const TXT = {
  ru: {
    hello: 'Здравствуйте.', subject: 'TugQuiz: новый пароль', login: 'Логин', button: 'Задать новый пароль',
    resetText: 'Чтобы задать новый пароль в TugQuiz, откройте ссылку (действует 30 минут):', resetHtml: 'Чтобы задать новый пароль в TugQuiz, нажмите кнопку. Ссылка действует 30 минут.',
    ignore: 'Если вы не просили сменить пароль, просто удалите это письмо: пароль останется прежним.',
    changedSubject: 'TugQuiz: почта в аккаунте изменена',
    changed: (l) => `В аккаунте TugQuiz с логином ${l} почту для восстановления заменили на другую.`, changedHtml: (l) => `В аккаунте TugQuiz с логином <b>${esc(l)}</b> почту для восстановления заменили на другую.`,
    notYou: 'Если это сделали не вы, сообщите администратору сайта или учителю.',
    testSubject: 'TugQuiz: проверка почты', test: 'Почта настроена: ученики и учителя смогут восстанавливать пароль.',
  },
  kk: {
    hello: 'Сәлеметсіз бе.', subject: 'TugQuiz: жаңа құпиясөз', login: 'Логин', button: 'Жаңа құпиясөз қою',
    resetText: 'TugQuiz-те жаңа құпиясөз қою үшін сілтемені ашыңыз (30 минут жарамды):', resetHtml: 'TugQuiz-те жаңа құпиясөз қою үшін батырманы басыңыз. Сілтеме 30 минут жарамды.',
    ignore: 'Құпиясөзді өзгертуді сұрамаған болсаңыз, бұл хатты жай ғана өшіріп тастаңыз: құпиясөз бұрынғы қалпында қалады.',
    changedSubject: 'TugQuiz: аккаунттағы пошта өзгертілді',
    changed: (l) => `TugQuiz-тегі ${l} логинді аккаунттың қалпына келтіру поштасы басқасына ауыстырылды.`, changedHtml: (l) => `TugQuiz-тегі <b>${esc(l)}</b> логинді аккаунттың қалпына келтіру поштасы басқасына ауыстырылды.`,
    notYou: 'Мұны сіз жасамасаңыз, сайттың әкімшісіне не мұғалімге хабарлаңыз.',
    testSubject: 'TugQuiz: поштаны тексеру', test: 'Пошта бапталды: оқушылар мен мұғалімдер құпиясөзін қалпына келтіре алады.',
  },
  en: {
    hello: 'Hello.', subject: 'TugQuiz: new password', login: 'Login', button: 'Set a new password',
    resetText: 'To set a new password in TugQuiz, open the link (valid for 30 minutes):', resetHtml: 'To set a new password in TugQuiz, press the button. The link is valid for 30 minutes.',
    ignore: 'If you did not ask to change your password, just delete this email: your password will stay the same.',
    changedSubject: 'TugQuiz: the email in your account was changed',
    changed: (l) => `The recovery email in the TugQuiz account with login ${l} was replaced with a different one.`, changedHtml: (l) => `The recovery email in the TugQuiz account with login <b>${esc(l)}</b> was replaced with a different one.`,
    notYou: 'If this was not you, tell the site administrator or your teacher.',
    testSubject: 'TugQuiz: mail check', test: 'Mail is set up: students and teachers will be able to recover their passwords.',
  },
};

export function resetLetter(items, lang = 'ru') {
  const x = TXT[lang] || TXT.ru;
  const many = items.length > 1;
  const text = `${x.hello}\n\n${x.resetText}\n${items.map((i) => `${many ? `${x.login} ${i.login}: ` : ''}${i.link}`).join('\n')}\n\n${x.ignore}`;
  const html = wrap(`<p>${x.hello}</p><p>${x.resetHtml}</p>
${items.map((i) => `<p>${many ? `${x.login} <b>${esc(i.login)}</b><br>` : ''}${btn(i.link, x.button)}</p>`).join('')}
<p style="color:#686c62;font-size:14px">${x.ignore}</p>`);
  return { subject: x.subject, text, html };
}

export function emailChangedLetter(login, lang = 'ru') {
  const x = TXT[lang] || TXT.ru;
  const text = `${x.hello}\n\n${x.changed(login)} ${x.notYou}`;
  const html = wrap(`<p>${x.hello}</p><p>${x.changedHtml(login)}</p>
<p>${x.notYou}</p>`);
  return { subject: x.changedSubject, text, html };
}

export function testLetter(lang = 'ru') {
  const x = TXT[lang] || TXT.ru;
  return { subject: x.testSubject, text: x.test, html: `<p>${x.test}</p>` };
}
