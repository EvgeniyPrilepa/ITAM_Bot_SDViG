(() => {
  const format = options => new Intl.DateTimeFormat("ru-RU", options);
  const weekday = format({ weekday: "short" });
  const month = format({ month: "short" });
  const time = format({ hour: "2-digit", minute: "2-digit" });
  function capitalize(value) {
    return value.charAt(0).toUpperCase() + value.slice(1).replace(/\.$/, "");
  }
  window.scheduleTime = value => {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return "Дата уточняется";
    return [
      capitalize(weekday.format(date)),
      date.getDate() + " " + capitalize(month.format(date)),
      time.format(date)
    ].join(" · ");
  };
})();

window.isCourseScheduleItem = event => {
  const types = [event.event_type, event.series_type, event.category].map(value => String(value || '').toLowerCase().trim());
  return Boolean(event.course_id) || types.some(type => [
    'course', 'course_lesson', 'course_session', 'lesson', 'regular_course', 'курс', 'курсы', 'занятие курса',
  ].includes(type));
};

const afishaOpenHandlers = new WeakMap();

// Shared by the Telegram and standalone versions of the events tab.
window.mountAfisha = function (root, events, openEvent) {
  afishaOpenHandlers.set(root, openEvent);


  function node(tag, cls, text) {
    const n = document.createElement(tag);
    n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  const clubs = {
    'Хакатон ITAM.Courses':['Хакатон клуб','indigo'],
    'Мастер-класс по ИИ-агентам':['AI Knowledge Club','teal'],
    'Введение в дизайн интерфейсов':['Дизайн клуб','pink']
  };
  const labels = ['Внутренние', 'Внешние'];
  const head = node('div','af-head');
  const intro = node('p','af-intro','Многие события требуют предварительной регистрации и их места могут быть ограничены');
  const tabs = node('div','af-tabs');
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','Тип мероприятий');
  head.append(node('h1','af-title','Мероприятия и соревнования'),intro);
  const grid = node('div','af-grid');
  function eventStyle(event, external) {
    const club = event.club_name || event.attribution?.lead_club?.title || clubs[event.title]?.[0] || 'ITAM';
    const color = {'Дизайн клуб':'pink','Хакатон клуб':'indigo','AI Knowledge Club':'teal'}[club] || 'purple';
    return { club, tone: external ? 'af-external' : 'af-' + color };
  }
  const headingObserver = new ResizeObserver(entries => {
    for (const {target} of entries) {
      target.classList.toggle('af-wrapped', target.firstElementChild.getClientRects().length > 1);
    }
  });
  function card(event, external, timeOnly = false) {
    const { club, tone } = eventStyle(event, external);
    const button = node(timeOnly ? 'article' : 'button', 'af-card ' + tone);
    if (!timeOnly) {
      button.type = 'button';
      button.onclick = () => afishaOpenHandlers.get(root)(event);
    }
    const art = node('span','af-art');
    art.setAttribute('aria-hidden','true');
    if (event.cover_image_url) {
      const img = node('img','');
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = () => img.remove();
      img.src = event.cover_image_url;
      art.append(img);
    } else if (event.title === 'Хакатон ITAM.Courses') art.classList.add('af-courses');
    const heading = timeOnly ? button : node('span','af-heading');
    const title = node('strong','af-name',event.title);
    if (timeOnly) button.append(art,title);
    else {
      heading.append(title);
      button.append(art,heading);
    }
    if (!external) {
      heading.append(' ',node('span','af-club',club));
      if (!timeOnly) headingObserver.observe(heading);
    }
    const data = node('span','af-data');
    const date = node('span','');
    const location = node('span','');
    const svg = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">';
    date.innerHTML = timeOnly
      ? svg + '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
      : svg + '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg>';
    location.innerHTML = svg + '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';
    const start = event.next_occurrence?.starts_at || event.date;
    const validTime = start && Number.isFinite(Date.parse(start));
    if (!timeOnly || validTime) {
      date.append(timeOnly ? eventTime.format(new Date(start)) : window.scheduleTime(start));
      data.append(date);
    }
    location.append(event.next_occurrence?.place_name || event.venue || 'Место уточняется');
    data.append(location);
    button.append(data);
    return button;
  }
  const isExternal = event => event.activity_origin === 'external' || event.attribution?.activity_origin === 'external';
  const ordered = events.filter(event => !window.isCourseScheduleItem(event)).sort((a,b) => (a.poster_order ?? Infinity) - (b.poster_order ?? Infinity));
  const cards = ordered.map(event => card(event,isExternal(event)));
  const empty = node('p','af-empty','Пока нет мероприятий');
  grid.append(...cards,empty);
  function show(index) {
    root.dataset.afSection = index;
    Array.from(tabs.children).forEach((tab,i) => tab.setAttribute('aria-pressed',String(i===index)));
    let count = 0;
    cards.forEach((item,i) => {
      const visible = isExternal(ordered[i]) === Boolean(index);
      item.inert = !visible;
      item.classList.toggle('af-inactive', !visible);
      item.classList.toggle('af-first', visible && count === 0);
      if (visible) count++;
    });
    grid.classList.toggle('af-no-events', !count);
    empty.hidden = !!count;
  }
  const calendarZone = {timeZone:'Europe/Moscow'};
  const eventTime = new Intl.DateTimeFormat('ru-RU', {hour:'2-digit', minute:'2-digit'});
  const dateKey = new Intl.DateTimeFormat('sv-SE', {...calendarZone, year:'numeric', month:'2-digit', day:'2-digit'});
  const monthLabel = new Intl.DateTimeFormat('ru-RU', {...calendarZone, month:'long', year:'numeric'});
  const dayLabel = new Intl.DateTimeFormat('ru-RU', {...calendarZone, dateStyle:'long'});
  function panelButton(text, cls, label) {
    const button = node('button', 'af-calendar-button ' + cls, text);
    button.type = 'button';
    if (label) button.setAttribute('aria-label', label);
    return button;
  }
  function eventDays(event) {
    const occurrences = [...(event.occurrences || []), ...(event.upcoming_occurrences || [])];
    if (event.next_occurrence) occurrences.push(event.next_occurrence);
    if (!occurrences.length && event.date) occurrences.push({starts_at:event.date});
    const days = new Set(occurrences.filter(occurrence =>
      occurrence.status !== 'cancelled' && occurrence.starts_at && Number.isFinite(Date.parse(occurrence.starts_at)))
      .map(occurrence => dateKey.format(new Date(occurrence.starts_at))));
    // The local hackathon lists both dates, with an exact time only for the later meeting.
    if (event.poster_days && days.size === 1) {
      const [year, month] = [...days][0].split('-').map(Number);
      for (const day of String(event.poster_days).split('·').map(Number)) {
        const date = new Date(Date.UTC(year, month - 1, day, 12));
        if (date.getUTCMonth() === month - 1) days.add(dateKey.format(date));
      }
    }
    return days;
  }
  function buildCalendar(launch, panel) {
    const calendar = node('div','af-calendar');
    panel.append(calendar);
    const toolbar = node('div','af-calendar-bar');
    const prev = panelButton('‹','', 'Предыдущий месяц');
    const next = panelButton('›','', 'Следующий месяц');
    const caption = node('h2','af-month');
    caption.setAttribute('aria-live', 'polite');
    toolbar.append(prev,caption,next);
    const dates = node('div','af-dates');
    const preview = node('section','af-day-preview');
    preview.id = 'af-day-preview';
    preview.hidden = true;
    let activeDay;
    let heldPointer;
    calendar.append(toolbar, dates, preview);
    function resetDay() {
      activeDay?.setAttribute('aria-expanded', 'false');
      activeDay = undefined;
      heldPointer = undefined;
      preview.hidden = true;
      preview.replaceChildren();
    }
    const byDate = new Map();
    for (const event of ordered) {
      for (const key of eventDays(event)) {
        if (!byDate.has(key)) byDate.set(key,[]);
        byDate.get(key).push(event);
      }
    }
    const [year, month] = dateKey.format(new Date()).split('-').map(Number);
    const monthStart = new Date(Date.UTC(year,month - 1,1,12));

    if (root.dataset.afMonth) monthStart.setTime(Number(root.dataset.afMonth));
    function renderMonth() {
      root.dataset.afMonth = monthStart.getTime();
      resetDay();
      caption.textContent = monthLabel.format(monthStart).replace(/ г\.$/, '');
      dates.replaceChildren(...['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(label => node('span','af-weekday',label)));
      const start = (monthStart.getUTCDay()+6)%7;
      const monthLength = new Date(Date.UTC(monthStart.getUTCFullYear(),monthStart.getUTCMonth()+1,0)).getUTCDate();
      const cells = Math.max(35, Math.ceil((start+monthLength)/7)*7);
      dates.style.setProperty('--weeks',cells / 7);
      for (let i=0;i<cells;i++) {
        const day = i-start+1;
        if (day<1 || day>monthLength) {
          dates.append(node('span','af-blank-day'));
          continue;
        }
        const date = new Date(monthStart);
        date.setUTCDate(day);
        const items = byDate.get(dateKey.format(date));
        if (!items) {
          dates.append(node('span','af-day',String(day)));
          continue;
        }
        const tones = [...new Set(items.map(event => eventStyle(event, isExternal(event)).tone))];
        const name = dayLabel.format(date);
        const button = panelButton(String(day),'af-day af-day-mark ' + tones[0],name + ' · ' + items.map(event=>event.title).join(', '));
        button.dataset.date = dateKey.format(date);
        button.setAttribute('aria-controls', preview.id);
        button.setAttribute('aria-expanded', 'false');
        if (tones.length > 1) {
          const dots = node('span','af-day-tones');
          dots.setAttribute('aria-hidden','true');
          dots.append(...tones.map(tone=>node('span',tone)));
          button.append(dots);
        }
        button.onpointerenter = event => {
          if (event.pointerType === 'mouse' && heldPointer === undefined) showDay(button,items);
        };
        button.onpointerleave = event => {
          if (event.pointerType === 'mouse' && activeDay === button && heldPointer === undefined) resetDay();
        };
        button.onpointerdown = event => {
          if (event.pointerType === 'mouse' || !event.isPrimary) return;
          heldPointer = event.pointerId;
          button.setPointerCapture(heldPointer);
          showDay(button,items);
        };
        const release = event => {
          if (heldPointer === event.pointerId) resetDay();
        };
        button.onpointerup = button.onpointercancel = button.onlostpointercapture = release;
        button.onpointermove = event => {
          if (event.pointerId !== heldPointer) return;
          const {left,right,top,bottom} = button.getBoundingClientRect();
          if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) resetDay();
        };
        button.oncontextmenu = event => {
          if (event.pointerType !== 'mouse') event.preventDefault();
        };
        dates.append(button);
      }
    }

    function positionPreview() {
      if (!activeDay) return;
      const frame = calendar.getBoundingClientRect();
      const anchor = activeDay.getBoundingClientRect();
      const inset = 8;
      const gap = 4;
      const left = frame.left + calendar.clientLeft;
      const top = frame.top + calendar.clientTop;
      const width = Math.min(preview.classList.contains('af-day-preview--wide') ? 408 : 224,
        calendar.clientWidth - inset * 2);
      const x = anchor.left - left + (anchor.width - width) / 2;
      preview.style.width = width + 'px';
      preview.style.left = Math.max(inset, Math.min(x, calendar.clientWidth - width - inset)) + 'px';
      const header = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
      const nav = document.querySelector('.tabbar, #navigation')?.getBoundingClientRect().top || innerHeight;
      const below = Math.max(0, Math.min(nav, innerHeight) - anchor.bottom - gap - inset);
      const above = Math.max(0, anchor.top - Math.max(header,0) - gap - inset);
      preview.style.maxHeight = '';
      preview.classList.toggle('af-day-preview--compact', preview.firstChild.childElementCount > 2);
      if (preview.offsetHeight > Math.max(above,below)) preview.classList.add('af-day-preview--compact');
      const cardHeight = preview.offsetHeight;
      const openAbove = below < cardHeight && above > below;
      preview.style.maxHeight = (openAbove ? above : below) + 'px';
      const y = openAbove ? anchor.top - gap - preview.offsetHeight : anchor.bottom + gap;
      preview.style.top = (y - top + calendar.scrollTop) + 'px';
    }

    function showDay(button, items) {
      if (activeDay === button) return;
      activeDay?.setAttribute('aria-expanded','false');
      activeDay = button;
      button.setAttribute('aria-expanded','true');
      const cards = node('div','af-grid');
      cards.append(...items.map(event => card(event,isExternal(event),true)));
      preview.replaceChildren(cards);
      preview.classList.toggle('af-day-preview--wide', items.length > 1);
      preview.hidden = false;
      positionPreview();
    }

    prev.onclick = () => { monthStart.setUTCMonth(monthStart.getUTCMonth()-1); renderMonth(); };
    next.onclick = () => { monthStart.setUTCMonth(monthStart.getUTCMonth()+1); renderMonth(); };
    const observer = new ResizeObserver(positionPreview);
    observer.observe(calendar);
    function expand(open) {
      resetDay();
      root.dataset.afOpen = String(open);
      launch.setAttribute('aria-expanded', String(open));
      panel.inert = !open;
    }
    launch.onclick = () => expand(panel.inert);
    renderMonth();
    expand(root.dataset.afOpen === 'true');
  }
  labels.forEach((text,index) => {
    const tab = node('button','',text);
    tab.type = 'button';
    tab.onclick = () => show(index);
    tabs.append(tab);
  });
  const section = node('div','afisha');
  const launch = panelButton('','af-calendar-launch');
  launch.innerHTML = '<span aria-hidden="true">📅</span> Календарь <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
  const panel = node('div','af-panel');
  panel.id = 'af-calendar-panel';
  launch.setAttribute('aria-controls',panel.id);
  buildCalendar(launch,panel);
  section.append(head,launch,panel,tabs,grid);
  root.replaceChildren(section);
  show(root.dataset.afSection === '1' ? 1 : 0);
};
