const http = require('http');
const fs = require('fs');
const path = require('path');
const defaultTimetable = require('./defaultTimetable'); 

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';

const VIEWS_DIR = path.join(__dirname, 'views');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');

const TIME_ZONE = '+05:00'; 
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MIN_WINDOW = 15; 
const TIME_FORMAT = /^([01]?\d|2[0-3]):?([0-5]\d)$/; 
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const MAX_LECTURE_CHARS = 200000;

const DAYS = [
  { key: 'mon', short: 'Mon', name: 'Monday' },
  { key: 'tue', short: 'Tue', name: 'Tuesday' },
  { key: 'wed', short: 'Wed', name: 'Wednesday' },
  { key: 'thu', short: 'Thu', name: 'Thursday' },
  { key: 'fri', short: 'Fri', name: 'Friday' },
  { key: 'sat', short: 'Sat', name: 'Saturday' },
  { key: 'sun', short: 'Sun', name: 'Sunday' },
];
const LESSON_TYPES = ['Lectures', 'Practical Classes'];


const DEFAULT_DATA = { timetable: defaultTimetable };

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};


class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}



function readFile(filePath) {
  return new Promise((resolve, reject) => {
    fs.readFile(filePath, 'utf8', (err, content) => (err ? reject(err) : resolve(content)));
  });
}

function writeFile(filePath, content) {
  return new Promise((resolve, reject) => {
    fs.writeFile(filePath, content, 'utf8', (err) => (err ? reject(err) : resolve()));
  });
}


async function saveData(name, items) {
  const filePath = path.join(DATA_DIR, `${name}.json`);
  const tempPath = `${filePath}.${Math.random().toString(36).slice(2)}.tmp`;
  const text = JSON.stringify(items, null, 2) + '\n';
  try {
    await writeFile(tempPath, text);
    const saved = await readFile(tempPath);
    if (saved !== text || !Array.isArray(JSON.parse(saved))) {
      throw new Error(`${name}.json: the recorded data failed verification`);
    }
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    fs.rmSync(tempPath, { force: true });
    throw err;
  }
}

async function readData(name) {
  const filePath = path.join(DATA_DIR, `${name}.json`);
  let text;
  try {
    text = await readFile(filePath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const items = DEFAULT_DATA[name] || [];
    await saveData(name, items);
    return [...items];
  }
  const data = JSON.parse(text.replace(/^﻿/, ''));
  if (!Array.isArray(data)) throw new Error(`${name}.json must contain an array`);
  return data;
}


let writeQueue = Promise.resolve();

function updateData(name, change) {
  const result = writeQueue.then(async () => {
    await saveData(name, change(await readData(name)));
  });
  writeQueue = result.catch(() => {}); 
  return result;
}

function addItem(name, item) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return updateData(name, (items) => [...items, { id, ...item }]);
}

function removeItem(name, id) {
  return updateData(name, (items) => items.filter((item) => item.id !== id));
}

function send(res, status, contentType, body) {
  res.writeHead(status, { 'Content-Type': contentType });
  res.end(body);
}

function redirect(res, location) {
  res.writeHead(303, { Location: location });
  res.end();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendPage(res, view, values = {}, status = 200) {
  const template = await readFile(path.join(VIEWS_DIR, `${view}.html`));
  const html = template.replace(/\{\{(\w+)\}\}/g, (match, key) => values[key] ?? '');
  send(res, status, CONTENT_TYPES['.html'], html);
}


function readForm(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
      else chunks.length = 0; 
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) return reject(new UserError('The text is too long.', 413));
      resolve(new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
  });
}

function requiredField(form, name, label, maxLength = 200) {
  const value = (form.get(name) || '').trim();
  if (!value) throw new UserError(`Fill in the field «${label}».`);
  if (value.length > maxLength) {
    throw new UserError(`The field «${label}» is longer than ${maxLength} characters.`);
  }
  return value;
}


function timeField(form, name, label) {
  const match = requiredField(form, name, label).match(TIME_FORMAT);
  if (!match) throw new UserError(`The field «${label}»: specify a time from 00:00 to 23:59, for example 16:30.`);
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function dateFields(form) {
  const date = requiredField(form, 'date', 'Date');
  const time = timeField(form, 'time', 'Time');
  const day = new Date(`${date}T00:00:00Z`);

  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date)
    && !Number.isNaN(day.getTime())
    && day.toISOString().slice(0, 10) === date;
  if (!dateOk) throw new UserError('The date is invalid.');
  return { date, time };
}


function msLeft(item) {
  return new Date(`${item.date}T${item.time}:00${TIME_ZONE}`).getTime() - Date.now();
}

function formatDuration(ms) {
  const total = Math.abs(ms);
  const days = Math.floor(total / DAY);
  const hours = Math.floor((total % DAY) / HOUR);
  if (days === 0 && hours === 0) return 'less than an hour';
  return days === 0 ? `${hours} hr` : `${days} days ${hours} hr`;
}

function formatDate(item) {
  const [year, month, day] = item.date.split('-');
  return `${day}.${month}.${year}, ${item.time}`;
}

const byDate = (a, b) => msLeft(a) - msLeft(b);

function priority(item) {
  const left = msLeft(item);
  if (left < 0) return { css: 'overdue', label: 'Overdue' };
  if (left <= 2 * DAY) return { css: 'urgent', label: 'Urgent' };
  if (left <= 7 * DAY) return { css: 'soon', label: 'Soon' };
  return { css: 'later', label: 'There is time' };
}


function table(headers, rows) {
  const head = headers.map((h) => `<th scope="col">${h}</th>`).join('');
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

const empty = (text) => `<p class="empty">${text}</p>`;
const errorBox = (text) => (text ? `<p class="notice error" role="alert">${escapeHtml(text)}</p>` : '');

function deleteButton(section, item, title) {
  return `<form method="post" action="/${section}/delete">
    <input type="hidden" name="id" value="${escapeHtml(item.id)}">
    <button class="delete" type="submit" aria-label="Delete: ${escapeHtml(title)}">Delete</button>
  </form>`;
}

async function teamList() {
  const team = await readData('team');
  if (!team.length) return empty('Team composition is not specified.');
  const items = team.map((m) => `<li>${escapeHtml(m.name)}, group ${escapeHtml(m.group)}</li>`);
  return `<ul>${items.join('')}</ul>`;
}



async function homePage(res) {
  await sendPage(res, 'index', { team: await teamList() });
}

async function aboutPage(res) {
  await sendPage(res, 'about', { team: await teamList() });
}

async function contactPage(res) {
  const team = await readData('team');
  const link = (href, text) => `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;
  const cards = team.map((m) => {
    const email = String(m.email || '');
    const github = String(m.github || '');
    return `<section class="card">
      <h2>${escapeHtml(m.name)}</h2>
      <p>Group: ${escapeHtml(m.group)}</p>
      ${email ? `<p>Email: ${link(`mailto:${email}`, email)}</p>` : ''}
      <p>GitHub: ${/^https?:\/\//.test(github) ? link(github, github) : escapeHtml(github)}</p>
    </section>`;
  });
  await sendPage(res, 'contact', { contacts: cards.join('') || empty('Contacts are not specified yet.') });
}

async function timetableSubjects() {
  const timetable = await readData('timetable');
  return [...new Set(timetable.map((lesson) => lesson.subject))].sort((a, b) => a.localeCompare(b, 'ru'));
}

async function subjectOptions() {
  const subjects = await timetableSubjects();
  return subjects.map((s) => `<option>${escapeHtml(s)}</option>`).join('');
}


function buildPlan(deadlines, schedule) {
  return [
    ...deadlines.map((d) => ({ ...d, kind: 'Deadline', title: d.task })),
    ...schedule
      .filter((e) => msLeft(e) >= 0)
      .map((e) => ({ ...e, kind: e.type, title: e.room ? `Auditorium ${e.room}` : '' })),
  ].sort(byDate);
}

function planTable(plan) {
  const rows = plan.map((item) => {
    const p = priority(item);
    return `<tr class="${p.css}">
      <td><span class="badge">${p.label}</span></td>
      <td>${escapeHtml(item.subject)}</td>
      <td>${escapeHtml(item.kind)}</td>
      <td>${escapeHtml(item.title)}</td>
      <td>${escapeHtml(formatDate(item))}</td>
      <td>${msLeft(item) < 0 ? '—' : formatDuration(msLeft(item))}</td>
    </tr>`;
  });
  return table(['Priority', 'Subject', 'Type', 'What', 'When', 'Remaining'], rows);
}

async function deadlinesPage(res, error, status) {
  const items = (await readData('deadlines')).sort(byDate);
  const headers = ['Subject', 'Task', 'Deadline', 'Remaining', ''];
  const row = (item) => {
    const left = msLeft(item);
    return `<tr class="${priority(item).css}">
      <td>${escapeHtml(item.subject)}</td>
      <td>${escapeHtml(item.task)}</td>
      <td>${escapeHtml(formatDate(item))}</td>
      <td>${left < 0 ? 'Overdue by: ' : ''}${formatDuration(left)}</td>
      <td>${deleteButton('deadlines', item, item.task)}</td>
    </tr>`;
  };
  const overdue = items.filter((item) => msLeft(item) < 0);
  const active = items.filter((item) => msLeft(item) >= 0);
  await sendPage(res, 'deadlines', {
    error: errorBox(error),
    subjectOptions: await subjectOptions(),
    overdue: overdue.length
      ? `<section><h2 class="overdue-title">Overdue</h2>${table(headers, overdue.map(row))}</section>`
      : '',
    active: active.length ? table(headers, active.map(row)) : empty('No upcoming deadlines.'),
  }, status);
}

async function schedulePage(res, error, status) {
  const items = (await readData('schedule')).sort(byDate);
  const rows = items.map((item) => {
    const left = msLeft(item);
    return `<tr class="${left < 0 ? 'past' : priority(item).css}">
      <td>${escapeHtml(formatDate(item))}</td>
      <td>${escapeHtml(item.type)}</td>
      <td>${escapeHtml(item.subject)}</td>
      <td>${escapeHtml(item.room)}</td>
      <td>${left < 0 ? 'Passed' : formatDuration(left)}</td>
      <td>${deleteButton('schedule', item, `${item.type}, ${item.subject}`)}</td>
    </tr>`;
  });
  await sendPage(res, 'schedule', {
    subjectOptions: await subjectOptions(),
    error: errorBox(error),
    events: rows.length
      ? table(['Date', 'Event', 'Subject', 'Auditorium', 'Remaining', ''], rows)
      : empty('No events scheduled.'),
  }, status);
}


const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

function formatMinutes(total) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return [hours && `${hours} ч`, (minutes || !hours) && `${minutes} мин`].filter(Boolean).join(' ');
}

function pairsCount(n) {
  const last = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 14;
  if (last === 1 && !teen) return `${n} Class`;
  if (last >= 2 && last <= 4 && !teen) return `${n} Classes`;
  return `${n} Classes`;
}

function almatyNow() {
  const now = new Date(Date.now() + 5 * HOUR);
  return {
    day: DAYS[(now.getUTCDay() + 6) % 7].key,
    minutes: now.getUTCHours() * 60 + now.getUTCMinutes(),
  };
}

const lessonsOf = (timetable, day) => timetable
  .filter((lesson) => lesson.day === day)
  .sort((a, b) => a.start.localeCompare(b.start));


function windowsBefore(lessons) {
  let busyUntil = null;
  return lessons.map((lesson) => {
    const gap = busyUntil === null ? 0 : toMinutes(lesson.start) - busyUntil;
    busyUntil = Math.max(busyUntil ?? 0, toMinutes(lesson.end));
    return gap > MIN_WINDOW ? gap : 0;
  });
}

function nowBlock(timetable, now) {
  const today = lessonsOf(timetable, now.day);
  const current = today.filter((l) => toMinutes(l.start) <= now.minutes && now.minutes < toMinutes(l.end));
  const next = today.find((l) => toMinutes(l.start) > now.minutes);
  const describe = (l) => `<p>${escapeHtml(l.start)}–${escapeHtml(l.end)} · ${escapeHtml(l.subject)} · ${escapeHtml(l.room)}</p>`;
  if (current.length) return `<p class="now-main">Currently in session</p>${current.map(describe).join('')}`;
  if (next) {
    return `<p class="now-main">Next class in ${formatMinutes(toMinutes(next.start) - now.minutes)}</p>${describe(next)}`;
  }
  return '<p class="now-main">No classes scheduled for today</p>';
}

function lessonCard(lesson) {
  const kind = lesson.type === 'Lecture' ? 'lecture' : 'practice';
  return `<li class="lesson ${kind}">
    <div class="lesson-time"><strong>${escapeHtml(lesson.start)}</strong><span>${escapeHtml(lesson.end)}</span></div>
    <div class="lesson-info">
      <p class="lesson-code">${escapeHtml(lesson.code)}</p>
      <h3>${escapeHtml(lesson.subject)}</h3>
      <p>${escapeHtml(lesson.room)}</p>
      <p>${escapeHtml(lesson.teacher)}</p>
      <p class="lesson-type">${escapeHtml(lesson.type)}</p>
    </div>
    <form method="post" action="/timetable/delete">
      <input type="hidden" name="id" value="${escapeHtml(lesson.id)}">
      <input type="hidden" name="day" value="${escapeHtml(lesson.day)}">
      <button class="delete" type="submit" aria-label="Delete: ${escapeHtml(lesson.start)}, ${escapeHtml(lesson.subject)}">Delete</button>
    </form>
  </li>`;
}


async function tasksBlock(day, requestedSubject) {
  const subjects = await timetableSubjects();
  const chosen = subjects.includes(requestedSubject) ? requestedSubject : '';
  const links = ['', ...subjects].map((subject) => {
    const query = new URLSearchParams(subject ? { day, subject } : { day });
    return `<a href="/timetable?${escapeHtml(query)}#tasks"${subject === chosen ? ' aria-current="true"' : ''}>${escapeHtml(subject || 'All subjects')}</a>`;
  });
  const plan = buildPlan(await readData('deadlines'), await readData('schedule'))
    .filter((item) => !chosen || item.subject.toLowerCase() === chosen.toLowerCase());
  return `<nav class="subjects" aria-label="Subject">${links.join('')}</nav>
    ${plan.length ? planTable(plan) : empty('No upcoming deadlines, defenses, or exams.')}`;
}

async function timetablePage(res, error, status, form = new URLSearchParams(), query = form) {
  const timetable = await readData('timetable');
  const now = almatyNow();
  const defaultDay = now.day === 'sun' ? 'mon' : now.day;
  const selected = DAYS.find((d) => d.key === query.get('day')) || DAYS.find((d) => d.key === defaultDay);

  const hasSunday = timetable.some((lesson) => lesson.day === 'sun');
  const tabs = DAYS
    .filter((d) => d.key !== 'sun' || hasSunday || selected.key === 'sun')
    .map((d) => `<a href="/timetable?day=${d.key}" title="${d.name}"${d === selected ? ' aria-current="true"' : ''}>${d.short}</a>`);

  const lessons = lessonsOf(timetable, selected.key);
  const windows = windowsBefore(lessons);
  const totalWindow = windows.reduce((sum, w) => sum + w, 0);
  const cards = lessons.map((lesson, i) => (
    (windows[i] ? `<li class="window">окно ${formatMinutes(windows[i])}</li>` : '') + lessonCard(lesson)
  ));

  const options = (list, chosen) => list
    .map(([value, text]) => `<option value="${value}"${value === chosen ? ' selected' : ''}>${text}</option>`)
    .join('');
  const filled = {};
  for (const name of ['start', 'end', 'code', 'subject', 'room', 'teacher']) {
    filled[name] = escapeHtml(form.get(name));
  }

  await sendPage(res, 'timetable', {
    ...filled,
    error: errorBox(error),
    now: nowBlock(timetable, now),
    subjectOptions: await subjectOptions(),
    tasks: await tasksBlock(selected.key, query.get('subject')),
    tabs: tabs.join(''),
    dayName: selected.name + (selected.key === now.day ? ', today' : ''),
    summary: pairsCount(lessons.length) + (totalWindow ? ` · window ${formatMinutes(totalWindow)}` : ''),
    lessons: cards.length ? `<ol class="lessons">${cards.join('')}</ol>` : empty('No classes scheduled for this day.'),
    dayOptions: options(DAYS.map((d) => [d.key, d.name]), selected.key),
    typeOptions: options(LESSON_TYPES.map((t) => [t, t]), form.get('type')),
  }, status);
}

async function materialsPage(res, error, status) {
  const items = (await readData('materials')).reverse(); 
  const list = items.map((item) => `<details class="card">
    <summary>${escapeHtml(item.subject)}: ${escapeHtml(item.title)}</summary>
    <div class="text">${escapeHtml(item.text)}</div>
    ${deleteButton('materials', item, item.title)}
  </details>`);
  await sendPage(res, 'materials', {
    subjectOptions: await subjectOptions(),
    error: errorBox(error),
    materials: list.join('') || empty('No materials available.'),
  }, status);
}

async function finalPage(res) {
  const [deadlines, schedule, materials] = await Promise.all(
    ['deadlines', 'schedule', 'materials'].map(readData),
  );

  const plan = buildPlan(deadlines, schedule);

  const exam = plan.find((item) => item.kind === 'Exam' && msLeft(item) >= 0);
  const countdown = exam
    ? `<p class="countdown"><strong>${formatDuration(msLeft(exam))}</strong>
       until the next exam: ${escapeHtml(exam.subject)}, ${escapeHtml(formatDate(exam))}</p>`
    : empty('No upcoming exams. Add an exam in the Schedule section.');

  const subjects = new Map();
  for (const item of [...plan, ...schedule, ...materials]) {
    const key = item.subject.toLowerCase();
    if (!subjects.has(key)) subjects.set(key, item.subject);
  }
  const subjectRows = [...subjects].map(([key, name]) => {
    const same = (item) => item.subject.toLowerCase() === key;
    const upcoming = plan.filter((item) => same(item) && msLeft(item) >= 0);
    const cell = (item) => (item ? `${escapeHtml(formatDate(item))} (${formatDuration(msLeft(item))})` : '—');
    return `<tr>
      <td>${escapeHtml(name)}</td>
      <td>${cell(upcoming.find((item) => item.kind === 'Deadline'))}</td>
      <td>${cell(upcoming.find((item) => item.kind === 'Defense'))}</td>
      <td>${cell(upcoming.find((item) => item.kind === 'Exam'))}</td>
      <td>${materials.filter(same).length}</td>
    </tr>`;
  });

  await sendPage(res, 'final', {
    countdown,
    plan: plan.length
      ? planTable(plan)
      : empty('Plan is empty: add deadlines and events.'),
    subjects: subjectRows.length
      ? table(['Subject', 'Deadline', 'Defense', 'Exam', 'Lectures'], subjectRows)
      : empty('No subjects available.'),
  });
}

async function subjectField(form) {
  const subject = requiredField(form, 'subject', 'Subject');
  if (!(await timetableSubjects()).includes(subject)) throw new UserError('Choose a subject from the list.');
  return subject;
}

async function addDeadline(form) {
  await addItem('deadlines', {
    subject: await subjectField(form),
    task: requiredField(form, 'task', 'Assignment'),
    ...dateFields(form),
  });
}

async function addEvent(form) {
  const type = requiredField(form, 'type', 'Event');
  if (!['Defense', 'Exam'].includes(type)) throw new UserError('Unknown event type.');
  await addItem('schedule', {
    type,
    subject: await subjectField(form),
    room: requiredField(form, 'room', 'Auditorium'),
    ...dateFields(form),
  });
}

async function addMaterial(form) {
  await addItem('materials', {
    subject: await subjectField(form),
    title: requiredField(form, 'title', 'Lecture Topic'),
    text: requiredField(form, 'text', 'Lecture Text', MAX_LECTURE_CHARS),
  });
}

async function addLesson(form) {
  const lesson = {
    day: requiredField(form, 'day', 'Day'),
    start: timeField(form, 'start', 'Start'),
    end: timeField(form, 'end', 'End'),
    code: requiredField(form, 'code', 'Group Code'),
    subject: requiredField(form, 'subject', 'Subject'),
    room: requiredField(form, 'room', 'Auditorium'),
    type: requiredField(form, 'type', 'Lesson Type'),
    teacher: requiredField(form, 'teacher', 'Instructor'),
  };
  if (!DAYS.some((d) => d.key === lesson.day)) throw new UserError('Unknown day of the week.');
  if (!LESSON_TYPES.includes(lesson.type)) throw new UserError('Unknown lesson type.');
  if (lesson.end <= lesson.start) throw new UserError('The lesson must end after it starts.');
  await addItem('timetable', lesson);
}

function timetableLocation(form) {
  const day = DAYS.find((d) => d.key === form.get('day'));
  return day ? `/timetable?day=${day.key}` : '/timetable';
}

function formHandler(save, location, showPage) {
  return async (req, res) => {
    let form;
    try {
      form = await readForm(req);
      await save(form);
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      return showPage(res, err.message, err.status, form);
    }
    redirect(res, typeof location === 'function' ? location(form) : location);
  };
}


const sendJson = (name) => async (req, res) => {
  send(res, 200, CONTENT_TYPES['.json'], JSON.stringify(await readData(name), null, 2));
};

const routes = {
  'GET /': (req, res) => homePage(res),
  'GET /about': (req, res) => aboutPage(res),
  'GET /contact': (req, res) => contactPage(res),
  'GET /deadlines': (req, res) => deadlinesPage(res),
  'GET /schedule': (req, res) => schedulePage(res),
  'GET /timetable': (req, res) => {
    const query = new URLSearchParams(req.url.split('?')[1]);
    return timetablePage(res, '', 200, undefined, query);
  },
  'GET /materials': (req, res) => materialsPage(res),
  'GET /final': (req, res) => finalPage(res),

  'GET /style.css': async (req, res) => {
    send(res, 200, CONTENT_TYPES['.css'], await readFile(path.join(PUBLIC_DIR, 'style.css')));
  },
  'GET /rooms.js': async (req, res) => {
    send(res, 200, CONTENT_TYPES['.js'], await readFile(path.join(PUBLIC_DIR, 'rooms.js')));
  },
  'GET /api/deadlines': sendJson('deadlines'),
  'GET /api/schedule': sendJson('schedule'),
  'GET /api/timetable': sendJson('timetable'),

  'POST /deadlines': formHandler(addDeadline, '/deadlines', deadlinesPage),
  'POST /schedule': formHandler(addEvent, '/schedule', schedulePage),
  'POST /timetable': formHandler(addLesson, timetableLocation, timetablePage),
  'POST /timetable/delete': formHandler((form) => removeItem('timetable', form.get('id')), timetableLocation, timetablePage),
  'POST /materials': formHandler(addMaterial, '/materials', materialsPage),
  'POST /deadlines/delete': formHandler((form) => removeItem('deadlines', form.get('id')), '/deadlines', deadlinesPage),
  'POST /schedule/delete': formHandler((form) => removeItem('schedule', form.get('id')), '/schedule', schedulePage),
  'POST /materials/delete': formHandler((form) => removeItem('materials', form.get('id')), '/materials', materialsPage),
};

const server = http.createServer(async (req, res) => {
  console.log(`${req.method} ${req.url}`);
  const pathname = req.url.split('?')[0];
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const route = `${method} ${pathname}`;
  try {
    if (Object.hasOwn(routes, route)) await routes[route](req, res);
    else await sendPage(res, '404', {}, 404);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) send(res, 500, 'text/plain; charset=utf-8', '500: internal server error');
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`StudyApp active: http://${HOST}:${PORT}`);
});
