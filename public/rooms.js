// Подсказывает аудитории выбранного предмета. Данные берёт из расписания занятий.
// Свой вариант можно вписать в поле вручную.
async function setUpRooms() {
  const response = await fetch('/api/timetable');
  if (!response.ok) return; // поле остаётся обычным текстовым
  const timetable = await response.json();

  const form = document.querySelector('.rooms').closest('form');
  const list = form.querySelector('.rooms');
  const { subject, room } = form.elements;
  let picked = ''; // аудитория, выбранная кнопкой

  // Аудитория -> типы занятий, которые в ней проходят.
  function roomsOf(subjectName) {
    const rooms = new Map();
    for (const lesson of timetable) {
      if (lesson.subject !== subjectName) continue;
      if (!rooms.has(lesson.room)) rooms.set(lesson.room, new Set());
      rooms.get(lesson.room).add(lesson.type === 'Лекции' ? 'лекция' : 'практика');
    }
    return rooms;
  }

  function markPicked() {
    for (const button of list.children) {
      button.setAttribute('aria-pressed', String(button.dataset.room === room.value));
    }
  }

  function showRooms() {
    const buttons = [...roomsOf(subject.value.trim())].map(([name, types]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.room = name;
      button.textContent = `${name}: ${[...types].join(', ')}`;
      button.addEventListener('click', () => {
        room.value = name;
        picked = name;
        markPicked();
      });
      return button;
    });
    list.replaceChildren(...buttons);
    markPicked();
  }

  subject.addEventListener('input', () => {
    // Кабинет прошлого предмета убираем, а вписанный вручную не трогаем.
    if (picked && room.value === picked) room.value = '';
    picked = '';
    showRooms();
  });
  room.addEventListener('input', markPicked);
  showRooms();
}

setUpRooms();
