/* News feed shared by both versions of the home tab. */
(() => {
  'use strict';
  function el(tag, text = '', className = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  }

  function button(label, className = 'news-feed__button', type = 'button') {
    const node = el('button', label, className);
    node.type = type;
    return node;
  }

  function field(label, name, maxLength, multiline = false, required = true) {
    const wrapper = el('label', label, 'news-feed__field');
    const control = el(multiline ? 'textarea' : 'input');
    control.name = name;
    control.required = required;
    control.maxLength = maxLength;
    if (multiline) control.rows = 4;
    wrapper.append(control);
    return wrapper;
  }

  function photo(url, alt) {
    const frame = el('span', '', 'news-feed__photo');
    const image = el('img');
    image.alt = alt || 'Фото к новости';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => {
      image.hidden = true;
      frame.append(el('span', image.alt + ' · Фото недоступно', 'news-feed__photo-error'));
    }, { once: true });
    image.src = url;
    frame.append(image);
    return frame;
  }

  function meta(post) {
    const line = el('span', '', 'news-feed__meta');
    if (post.result) line.append(el('span', post.result, 'news-feed__result'));
    if (post.competition) line.append(el('span', post.competition));
    return line;
  }

  const dateFormat = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'short', timeZone: 'Europe/Moscow',
  });
  const timeFormat = new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
  });

  function authorHeader(post) {
    const header = el('span', '', 'news-feed__byline');
    header.dataset.theme = post.author_theme || '';
    const author = post.author || 'Участник ITAM';
    const avatar = el('span', '', 'news-feed__avatar');
    avatar.setAttribute('aria-hidden', 'true');
    avatar.append(el('span', Array.from(author)[0].toLocaleUpperCase('ru-RU')));
    if (post.author_avatar_url) {
      const image = el('img');
      image.alt = '';
      image.addEventListener('error', () => image.remove(), { once: true });
      image.src = post.author_avatar_url;
      avatar.append(image);
    }
    const name = el('span', author, 'news-feed__author-name');
    if (post.author_verified) {
      const badge = el('span', '✓', 'news-feed__verified');
      badge.setAttribute('role', 'img');
      badge.setAttribute('aria-label', 'Официальный аккаунт');
      badge.title = 'Официальный аккаунт';
      name.append(badge);
    }
    header.append(avatar, name);
    const published = new Date(post.created_at);
    if (post.created_at && !Number.isNaN(published.getTime())) {
      const date = el('time', dateFormat.format(published) + ' · ' + timeFormat.format(published), 'news-feed__published');
      date.dateTime = post.created_at;
      header.append(date);
    }
    return header;
  }

  function source(url, label) {
    if (!url || !url.startsWith('https://')) return null;
    const link = el('a', label);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }

  function dialog(label) {
    const node = el('dialog', '', 'news-feed__dialog');
    node.setAttribute('aria-label', label);
    return node;
  }

  function mount(anchor, api) {
    if (!anchor || anchor.querySelector(':scope > .news-feed')) return;
    const root = el('section', '', 'news-feed');
    const header = el('div', '', 'news-feed__header');
    const create = button('Добавить новость');
    header.append(el('h2', 'Новости'), create);
    const sorting = el('div', '', 'news-feed__sorting');
    sorting.setAttribute('role', 'group');
    sorting.setAttribute('aria-label', 'Сортировка новостей');
    const newest = button('По новизне');
    const relevant = button('По релевантности');
    sorting.append(newest, relevant);
    const status = el('p', 'Загружаем новости…', 'news-feed__status');
    status.setAttribute('role', 'status');
    const list = el('div', '', 'news-feed__list');
    const detail = dialog('Новость');
    const editor = dialog('Добавить новость');
    root.append(header, sorting, status, list, detail, editor);
    anchor.append(root);

    const states = new Map();
    const pendingLikes = new Set();
    let order = 'newest';
    let feedRequest = 0;
    let detailRequest = 0;
    const route = id => 'community/posts/' + encodeURIComponent(id);

    function updateReactions(id) {
      const current = states.get(id);
      for (const bar of root.querySelectorAll('.news-feed__reactions')) {
        if (bar.dataset.post !== String(id)) continue;
        const like = bar.querySelector('[data-like]');
        const comments = bar.querySelector('[data-comments]');
        like.textContent = (current.liked ? '♥ ' : '♡ ') + current.likes;
        like.setAttribute('aria-pressed', String(current.liked));
        like.setAttribute('aria-label', (current.liked ? 'Убрать лайк' : 'Поставить лайк') + ', ' + current.likes);
        like.disabled = pendingLikes.has(id);
        if (comments) comments.textContent = 'Комментарии · ' + current.comment_count;
      }
    }

    function saveStats(id, stats) {
      states.set(id, { likes: stats.likes, liked: stats.liked, comment_count: stats.comment_count });
      updateReactions(id);
    }

    function reactions(id, openComments) {
      const bar = el('div', '', 'news-feed__reactions');
      bar.dataset.post = id;
      const like = button('');
      like.dataset.like = '';
      const error = el('span', '', 'news-feed__status');
      error.setAttribute('role', 'alert');
      like.addEventListener('click', async () => {
        if (pendingLikes.has(id)) return;
        error.textContent = '';
        pendingLikes.add(id);
        updateReactions(id);
        try {
          saveStats(id, await api(route(id) + '/like', 'PUT', { liked: !states.get(id).liked }));
        } catch (failure) {
          error.textContent = failure.message || 'Не удалось сохранить лайк.';
        } finally {
          pendingLikes.delete(id);
          updateReactions(id);
        }
      });
      bar.append(like);
      if (openComments) {
        const comments = button('');
        comments.dataset.comments = '';
        comments.addEventListener('click', openComments);
        bar.append(comments);
      }
      bar.append(error);
      return bar;
    }

    function card(post) {
      const item = el('article', '', 'news-feed__card');
      item.dataset.theme = post.author_theme || '';
      const open = button('', 'news-feed__preview');
      open.setAttribute('aria-label', 'Открыть новость «' + post.team + '»');
      open.append(authorHeader(post), el('span', post.team, 'news-feed__title'), meta(post),
        el('span', post.description, 'news-feed__excerpt'));
      if (post.photo_url) open.append(photo(post.photo_url, post.photo_alt));
      open.addEventListener('click', () => openDetail(post));
      item.append(open, reactions(post.id, () => openDetail(post, true)));
      return item;
    }

    function renderDetail(post, controls) {
      detail.setAttribute('aria-label', post.team);
      const heading = el('div', '', 'news-feed__header');
      heading.classList.add('news-feed__detail-header');
      heading.append(authorHeader(post), controls.close);
      const gallery = el('div', '', 'news-feed__gallery');
      for (const entry of post.photos) gallery.append(photo(entry.url, entry.alt));
      const links = el('div', '', 'news-feed__links');
      for (const link of [source(post.source_url, post.source_label || 'Источник'),
        source(post.report_url, 'Подробнее о результате')]) {
        if (link) links.append(link);
      }
      const discussion = el('section', '', 'news-feed__discussion');
      const comments = el('div', '', 'news-feed__comments');
      for (const comment of post.comments) {
        const line = el('article', '', 'news-feed__comment');
        const date = new Date(comment.created_at);
        const info = el('div', '', 'news-feed__meta');
        info.append(el('strong', comment.author), el('time', date.toLocaleString('ru-RU', {
          day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
        })));
        line.append(info, el('p', comment.body));
        comments.append(line);
      }
      if (!post.comments.length) comments.append(el('p', 'Комментариев пока нет.', 'news-feed__status'));
      discussion.append(el('h3', 'Комментарии'), comments, controls.form);
      detail.replaceChildren(heading, el('h2', post.team), meta(post),
        el('p', post.description, 'news-feed__body'), gallery, links, reactions(post.id), discussion);
      updateReactions(post.id);
    }

    async function openDetail(post, focusComments = false) {
      const request = ++detailRequest;
      const close = button('Закрыть');
      close.addEventListener('click', () => detail.close());
      detail.setAttribute('aria-label', post.team);
      const loading = el('p', 'Загружаем новость…', 'news-feed__status');
      loading.setAttribute('role', 'status');
      detail.replaceChildren(close, loading);
      detail.showModal();
      try {
        const fullPost = await api(route(post.id));
        saveStats(post.id, fullPost);
        if (request !== detailRequest || !detail.open) return;
        const form = el('form', '', 'news-feed__form');
        const comment = field('Ваш комментарий', 'body', 1000, true);
        const input = comment.querySelector('textarea');
        const submit = button('Отправить', 'news-feed__button news-feed__primary', 'submit');
        const error = el('p', '', 'news-feed__status');
        error.setAttribute('role', 'alert');
        form.append(comment, error, submit);
        const controls = { close, form };
        renderDetail(fullPost, controls);
        if (focusComments) input.focus();
        form.addEventListener('submit', async event => {
          event.preventDefault();
          if (submit.disabled) return;
          const body = input.value.trim();
          if (!body) {
            error.textContent = 'Введите комментарий.';
            return;
          }
          error.textContent = '';
          submit.disabled = true;
          try {
            const updated = await api(route(post.id) + '/comments', 'POST', { body });
            saveStats(post.id, updated);
            if (request !== detailRequest || !detail.open) return;
            input.value = '';
            renderDetail(updated, controls);
            input.focus();
          } catch (failure) {
            error.textContent = failure.message || 'Не удалось отправить комментарий.';
          } finally {
            submit.disabled = false;
          }
        });
      } catch (failure) {
        if (request === detailRequest) loading.textContent = failure.message || 'Не удалось открыть новость.';
      }
    }

    async function refresh() {
      const request = ++feedRequest;
      newest.setAttribute('aria-pressed', String(order === 'newest'));
      relevant.setAttribute('aria-pressed', String(order === 'relevance'));
      status.textContent = 'Загружаем новости…';
      try {
        const posts = await api('community/posts?sort=' + order);
        if (request !== feedRequest || !root.isConnected) return;
        status.textContent = posts.length ? '' : 'Новостей пока нет.';
        list.replaceChildren(...posts.map(card));
        for (const post of posts) saveStats(post.id, post);
      } catch (error) {
        if (request === feedRequest) status.textContent = error.message || 'Не удалось загрузить новости.';
      }
    }

    newest.addEventListener('click', () => {
      order = 'newest';
      refresh();
    });
    relevant.addEventListener('click', () => {
      order = 'relevance';
      refresh();
    });

    const form = el('form', '', 'news-feed__form');
    const choose = el('label', 'Фотографии', 'news-feed__field');
    const files = el('input');
    files.type = 'file';
    files.name = 'photo';
    files.accept = 'image/jpeg,image/png,image/webp';
    files.required = true;
    files.multiple = true;
    choose.append(files, el('small', 'От 1 до 4 фото, до 6 МиБ каждое', 'news-feed__status'));
    const notice = el('p', '', 'news-feed__status');
    notice.setAttribute('role', 'alert');
    const actions = el('div', '', 'news-feed__actions');
    const send = button('Опубликовать', 'news-feed__button news-feed__primary', 'submit');
    const cancel = button('Отмена');
    actions.append(cancel, send);
    form.append(el('h2', 'Добавить новость'), field('Заголовок', 'team', 160),
      field('Текст новости', 'description', 1600, true), choose,
      field('Событие (необязательно)', 'competition', 160, false, false),
      field('Результат (необязательно)', 'result', 160, false, false), notice, actions);
    editor.append(form);
    create.addEventListener('click', () => {
      notice.textContent = '';
      editor.showModal();
    });
    cancel.addEventListener('click', () => editor.close());
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (send.disabled) return;
      if (files.files.length > 4 || Array.from(files.files).some(file => file.size > 6 * 1024 * 1024)) {
        notice.textContent = 'Выберите до четырёх фотографий размером до 6 МиБ каждая.';
        return;
      }
      send.disabled = true;
      notice.textContent = '';
      try {
        await api('community/posts', 'POST', new FormData(form));
        form.reset();
        editor.close();
        await refresh();
      } catch (error) {
        notice.textContent = error.message || 'Не удалось опубликовать новость.';
      } finally {
        send.disabled = false;
      }
    });
    refresh();
  }

  window.ITAMCommunity = Object.freeze({ mount });
})();
