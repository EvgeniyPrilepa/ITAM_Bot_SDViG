(() => {
  'use strict';

  const education = 'https://edu.itatmisis.ru';
  const bannerIds = {
    "2025-autumn-android": "99b1ff815840a1d93c20f52568f941f7",
    "2025-autumn-blender": "2521e8fd90b2f1a81ef4204160a8338e",
    "2025-autumn-ctf": "6fddb781b344175f2a6ec98c5e31099f",
    "2025-autumn-design-lab": "01ad17fa83865e8b42ed94c7cb25bd8d",
    "2025-autumn-devops": "b95b71e2450ad74dd8e845def4c7d2b8",
    "2025-autumn-engine-design": "4d659235f04546fcd1100f3e51c0179c",
    "2025-autumn-frontend": "dd807b1b527e7578054456dc5ebc101c",
    "2025-autumn-godot": "65b82179986c07b3dd41d6038924f591",
    "2025-autumn-golang": "558030287046310e6de85227de93e09e",
    "2025-autumn-management": "4c775e92acb8cfd8df2ce42f4ac52d62",
    "2025-autumn-motion": "a7c48db42d357400819b8cb30aff59ba",
    "2025-autumn-python": "01de64206c853176208ce97d8024d777",
    "2025-autumn-react": "08f02cbc1f7661595a5a6637c84c365e",
    "2025-autumn-ue5": "5758e19a3989836fa611a4358ee95c29",
    "2025-autumn-uiux": "2f58c22685133ab98e707926b2c155f5",
    "2025-autumn-unityvania": "db84c2e414612126dbafe07802acf82c",
    "2025-autumn-vue": "a7daf1e99184156f451ab9d5cab709d7",
    "2026-autumn-3d-game-art": "b773e619c94e232d788d436d3897c978",
    "2026-autumn-analytics": "f9bbe4597869b9547c94d161d92db53f",
    "2026-autumn-backend-golang": "4050cb49f71f5e984d8f4101c587bfb6",
    "2026-autumn-classic-ml": "b6af38fd9daf2283de23fb0430f1bfce",
    "2026-autumn-ctf": "6fddb781b344175f2a6ec98c5e31099f",
    "2026-autumn-flutter": "ba69be15b60df8d56a51a5a5e37f71fd",
    "2026-autumn-frontend": "b9f4934de876530e7eb710c44dc38bdb",
    "2026-autumn-graphic-design": "9a4fd9f7bbcf7be09c9b1b0985b8de07",
    "2026-autumn-product-design": "594c23ce2042410f402b1896e9115773",
    "2026-autumn-touchdesigner": "efbb2e31790fbcc8a6adac33009f0965",
    "2026-spring-blender": "348c9a3e7ba7dd0c1841a3e9906a4284",
    "2026-spring-motion": "95b092beb6a15a11043849b7df780064",
    "2026-spring-touchdesigner": "c3db1928a1e67c641aa2cc87e557d0c9",
    "2026-spring-uiux": "c16598c33c09ea0a4afb08088ac05d73"
  };

  function bannerFor(url) {
    if (!url || !url.startsWith(education + '/c/')) return '';
    const key = url.slice(education.length + 3).replaceAll('/', '-');
    return Object.hasOwn(bannerIds, key) ? '/community/photos/' + bannerIds[key] : '';
  }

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

  const clubNames = {
    'acm-misis': 'ACM Клуб',
    'classic-ml': 'AI Knowledge Club',
    ctf: 'CTF Клуб',
  };
  const courseDate = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Moscow',
  });

  function courseFooter({ club, start, archived }) {
    const footer = element('div', 'archive-courses__footer');
    const badge = element('span', 'archive-courses__club', club || 'Клуб уточняется');
    if (!club) badge.classList.add('archive-courses__club--unknown');
    footer.append(badge);
    if (archived) {
      footer.append(element('span', 'archive-courses__link', 'Открыть в LMS ↗'));
      return footer;
    }

    const date = start && new Date(start);
    const validDate = date && Number.isFinite(date.getTime());
    const row = element('div', 'archive-courses__start');
    row.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>';
    if (validDate) {
      const time = element('time', '', courseDate.format(date));
      time.dateTime = date.toISOString();
      row.append('Старт ', time);
    } else {
      row.append('Дата старта уточняется');
    }
    footer.append(row);
    return footer;
  }

  function fillCard(card, { name, summary, semester, source, fallback, club, start }) {
    const banner = element('div', 'archive-courses__banner');
    const heading = element('div', 'archive-courses__card-heading');
    if (semester) heading.append(element('span', 'archive-courses__semester', semester));
    heading.append(element('h3', 'archive-courses__name', name));

    if (source || fallback) {
      const image = element('img', 'archive-courses__cover');
      image.alt = '';
      image.loading = 'lazy';
      image.onerror = () => {
        if (fallback && image.getAttribute('src') !== fallback) image.src = fallback;
        else image.remove();
      };
      image.src = source || fallback;
      banner.append(image);
    }
    banner.append(heading);
    card.append(banner);
    if (summary) card.append(element('p', 'archive-courses__summary', summary));
    const title = name.toLowerCase();
    const displayClub = title.includes('game') ? 'GameDev' : title.includes('design') ? 'DAMN' : club;
    card.append(courseFooter({ club: displayClub, start, archived: card.tagName === 'A' }));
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
      fillCard(card, { name, summary, semester, source: bannerFor(card.href), club: clubNames[path.split('/').pop()] });
      grid.append(card);
    }

    if (query && !grid.childElementCount) {
      anchor.replaceChildren();
      return;
    }
    section.append(title, grid);
    anchor.replaceChildren(section);
  }

  window.ITAMCourseArchive = Object.freeze({ mount, bannerFor, fillCard, clubNames, hasMatches: query => matchingCourses(query).length > 0 });
})();
