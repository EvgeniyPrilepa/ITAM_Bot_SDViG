/* Shared experimental recommendation panel for the original and local interfaces. */
(() => {
  'use strict';
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function showProfile(dialog, person, load) {
    dialog.replaceChildren(element('h2', person.display_name), element('p', 'Загружаем профиль…'));
    dialog.showModal();
    load('members/' + encodeURIComponent(person.id)).then(p => {
      if (!dialog.open || dialog.dataset.person !== String(person.id)) return;
      const title = element('h2', p.display_name);
      const group = element('p', p.educational_group || 'Участник ITAM', 'interest-recs__muted');
      const bio = element('p', p.bio || '');
      const interests = element('p', 'Интересы: ' + (p.communication_topics || []).join(', '));
      const row = element('div', '', 'interest-recs__actions');
      const close = element('button', 'Закрыть', 'interest-recs__action');
      close.type = 'button';
      close.addEventListener('click', () => dialog.close());
      if (/^[A-Za-z0-9_]{5,32}$/.test(p.username || '')) {
        const link = element('a', 'Написать в Telegram', 'interest-recs__action');
        link.href = 'https://t.me/' + p.username;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        row.append(link);
      }
      row.append(close);
      dialog.replaceChildren(title, group, bio, interests, row);
      close.focus();
    }).catch(error => {
      if (!dialog.open || dialog.dataset.person !== String(person.id)) return;
      const close = element('button', 'Закрыть', 'interest-recs__action');
      close.type = 'button';
      close.addEventListener('click', () => dialog.close());
      dialog.replaceChildren(element('h2', person.display_name), element('p', error.message || 'Профиль недоступен'), close);
      close.focus();
    });
  }

  function mount(anchor, load) {
    if (!anchor || anchor.nextElementSibling?.classList.contains('interest-recs')) return;
    const widget = element('details', '', 'interest-recs');
    const toggle = element('summary', 'Рекомендации по интересам', 'interest-recs__summary');
    const sub = element('small', 'Люди, с которыми есть общие темы', 'interest-recs__muted');
    toggle.append(sub);
    const inner = element('div', '', 'interest-recs__body');
    const results = element('div', '', 'interest-recs__results');
    const note = element('p', '', 'interest-recs__muted');
    note.setAttribute('role', 'status');
    const refresh = element('button', 'Обновить', 'interest-recs__action');
    refresh.type = 'button';
    const dialog = element('dialog', '', 'interest-recs__dialog');
    dialog.setAttribute('aria-label', 'Карточка участника');
    inner.append(note, results, refresh);
    widget.append(toggle, inner, dialog);
    anchor.after(widget);

    async function refreshRecommendations() {
      if (refresh.disabled) return;
      refresh.disabled = true;
      results.replaceChildren();
      note.textContent = 'Ищем общие темы…';
      try {
        const data = await load('members/recommendations');
        if (data.state === 'no_interests') {
          note.textContent = 'Добавьте интересы в профиле. По ним мы найдём участников с похожими темами.';
          return;
        }
        if (data.state === 'no_matches') {
          note.textContent = 'Среди открытых профилей пока нет участников с такими интересами.';
          return;
        }
        note.textContent = 'Выше те, у кого выше доля общих тем.';
        for (const person of data.items) {
          const card = element('button', '', 'interest-recs__card');
          card.type = 'button';
          const identity = element('span', '', 'interest-recs__identity');
          identity.append(element('strong', person.display_name), element('small', person.educational_group || 'Участник ITAM'));
          const score = element('span', Math.round(person.score * 100) + '%', 'interest-recs__score');
          score.title = 'Пересечение интересов: ' + person.shared_count + ' из ' + person.union_count;
          const shared = element('span', 'Общие темы: ' + person.common_interests.join(', '), 'interest-recs__muted');
          card.append(identity, score, shared);
          card.addEventListener('click', () => {
            dialog.dataset.person = String(person.id);
            showProfile(dialog, person, load);
            dialog.addEventListener('close', () => card.focus(), { once: true });
          });
          results.append(card);
        }
      } catch (error) {
        note.textContent = error.message || 'Не удалось загрузить рекомендации.';
      } finally {
        refresh.disabled = false;
      }
    }

    widget.addEventListener('toggle', () => {
      if (widget.open) refreshRecommendations();
    });
    refresh.addEventListener('click', refreshRecommendations);
  }

  window.ITAMRecommendations = Object.freeze({ mount });
})();
