(() => {
  'use strict';

  const education = 'https://edu.itatmisis.ru';
  const catalog = [
    ['2026/spring/blender', '3D Design', 'Трёхмерная графика в Blender', 'design'],
    ['2026/spring/motion', 'Motion Design', 'Анимация и дизайн в движении', 'design'],
    ['2026/spring/touchdesigner', 'TouchDesigner', 'Нодовая графика и первый проект', 'design'],
    ['2026/spring/uiux', 'ПО/ПИ Дизайн', 'Пользовательский опыт и интерфейсы', 'design'],
    ['2025/autumn/blender', '3D Game Art', 'Blender для игровой графики', 'game'],
    ['2025/autumn/ctf', 'CTF Crash Course', 'Введение в соревнования по кибербезопасности', 'engineering'],
    ['2025/autumn/design-lab', 'Design Lab', '', 'design'],
    ['2025/autumn/devops', 'DevOps', 'Linux, Docker, CI/CD и мониторинг', 'engineering'],
    ['2025/autumn/godot', 'Godot Engine', 'Создание 3D-игр на Godot', 'game'],
    ['2025/autumn/android', 'Koltin for Android', 'Разработка мобильных приложений', 'engineering'],
    ['2025/autumn/motion', 'Motion Design', 'Анимация и монтаж', 'design'],
    ['2025/autumn/unityvania', 'Unityvania', 'Собственная игра и финальная сборка в Unity', 'game'],
    ['2025/autumn/ue5', 'Unreal Engine 5', 'Уровни, физика и Blueprint', 'game'],
    ['2025/autumn/uiux', 'UX/UI (Product) Design', 'Основы продуктового дизайна', 'design'],
    ['2025/autumn/golang', 'Большой Golang: 2nd Edition', 'Распределённые системы и продвинутый Go', 'engineering'],
    ['2025/autumn/python', 'Бэкенд на Python', 'HTTP, базы данных и развёртывание', 'engineering'],
    ['2025/autumn/engine-design', 'Игровой движок внутри', 'Архитектура игровых движков', 'game'],
    ['2025/autumn/frontend', 'Основы Frontend-разработки', 'Введение в HTML, CSS и JavaScript', 'engineering'],
    ['2025/autumn/management', 'Продакт-менеджмент', 'Продуктовая стратегия и работа над кейсом', 'product'],
    ['2025/autumn/react', 'Фронтенд на React', 'Компоненты, роутинг и состояние', 'engineering'],
    ['2025/autumn/vue', 'Фронтенд на Vue', 'Компоненты и экосистема Vue', 'engineering'],
  ];

  function element(tag, className, value = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = value;
    return node;
  }

  function matchingCourses(value) {
    const query = value.trim().toLocaleLowerCase('ru-RU');
    return catalog
      .map(([path, name, summary, category]) => ({
        path, name, summary, category,
        semester: path.startsWith('2026/') ? 'Весна 2026' : 'Осень 2025',
      }))
      .filter(({ name, summary, semester }) => `${name} ${summary} ${semester}`.toLocaleLowerCase('ru-RU').includes(query));
  }

  function mount(anchor) {
    if (!anchor) return;
    const query = (anchor.dataset.archiveQuery || '').trim().toLocaleLowerCase('ru-RU');
    if (anchor.dataset.renderedArchive === query) return;
    anchor.dataset.renderedArchive = query;

    const section = element('section', 'archive-courses');
    const title = element('h2', 'archive-courses__heading', 'Архивные курсы');
    const grid = element('div', 'archive-courses__grid');
    for (const { path, name, summary, category, semester } of matchingCourses(query)) {
      const card = element('a', 'archive-courses__card');
      card.dataset.category = category;
      card.href = `${education}/c/${path}`;
      card.target = '_blank';
      card.rel = 'noopener noreferrer';
      const heading = element('div', 'archive-courses__card-heading');
      heading.append(element('span', 'archive-courses__semester', semester),
        element('h3', 'archive-courses__name', name));
      card.append(heading);
      if (summary) card.append(element('p', 'archive-courses__summary', summary));
      card.append(element('span', 'archive-courses__link', 'Открыть курс ↗'));
      grid.append(card);
    }

    if (query && !grid.childElementCount) {
      anchor.replaceChildren();
      return;
    }
    section.append(title, grid);
    anchor.replaceChildren(section);
  }

  window.ITAMCourseArchive = Object.freeze({ mount, hasMatches: query => matchingCourses(query).length > 0 });
})();
