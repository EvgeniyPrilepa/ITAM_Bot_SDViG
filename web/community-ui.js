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

  const albumRows = [[], [1], [2], [1, 2], [2, 2], [2, 3], [3, 3], [2, 2, 3], [2, 3, 3], [3, 3, 3]];

  function album(photos, onOpen) {
    const gallery = el('span', '', 'news-feed__album');
    let index = 0;
    for (const columns of albumRows[photos.length]) {
      const row = el('span', '', 'news-feed__album-row');
      row.dataset.columns = columns;
      for (const entry of photos.slice(index, index + columns)) {
        const position = index++;
        const frame = photo(entry.url, entry.alt);
        if (onOpen) {
          const tile = button('', 'news-feed__album-tile');
          tile.setAttribute('aria-label', 'Открыть фото ' + (position + 1));
          tile.append(frame);
          tile.addEventListener('click', () => onOpen(photos, position));
          row.append(tile);
        } else {
          row.append(frame);
        }
      }
      gallery.append(row);
    }
    return gallery;
  }

  function excerpt(text) {
    const paragraphs = text.split(/\r?\n(?:[ \t]*\r?\n)+/);
    const preview = el('span', paragraphs.slice(0, 3).join('\n\n'), 'news-feed__excerpt');
    if (paragraphs.length > 3) preview.classList.add('news-feed__excerpt--fade');
    return preview;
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
    const create = button('Добавить пост', 'news-feed__button news-feed__create');
    const sorting = el('select', '', 'news-feed__sorting');
    sorting.setAttribute('aria-label', 'Сортировка постов');
    for (const [value, label] of [['relevance', 'Популярные'], ['newest', 'Новые']]) {
      const option = el('option', label);
      option.value = value;
      sorting.append(option);
    }
    header.append(el('h2', 'Сообщество'), sorting, create);
    const status = el('p', '', 'news-feed__status');
    status.setAttribute('role', 'status');
    const list = el('div', '', 'news-feed__list');
    const detail = dialog('Пост');
    const editor = dialog('Добавить пост');
    editor.classList.add('news-feed__editor');
    const viewer = dialog('Фото поста');
    viewer.classList.add('news-feed__viewer');
    const viewerBack = button('←');
    viewerBack.setAttribute('aria-label', 'Назад к посту');
    const viewerPrevious = button('‹');
    viewerPrevious.setAttribute('aria-label', 'Предыдущее фото');
    const viewerNext = button('›');
    viewerNext.setAttribute('aria-label', 'Следующее фото');
    const viewerCount = el('span', '', 'news-feed__viewer-count');
    viewerCount.setAttribute('aria-live', 'polite');
    const viewerImage = el('div', '', 'news-feed__viewer-image');
    const viewerNav = el('div', '', 'news-feed__viewer-nav');
    viewerNav.append(viewerPrevious, viewerCount, viewerNext);
    viewer.append(viewerBack, viewerImage, viewerNav);
    root.append(header, status, list, detail, editor, viewer);
    anchor.append(root);

    const states = new Map();
    const pendingLikes = new Set();
    let feedRequest = 0;
    let detailRequest = 0;
    let viewerPhotos = [];
    let viewerIndex = 0;
    const route = id => 'community/posts/' + encodeURIComponent(id);

    function showPhoto(index) {
      if (index < 0 || index >= viewerPhotos.length) return;
      viewerIndex = index;
      const entry = viewerPhotos[index];
      viewerImage.replaceChildren(photo(entry.url, entry.alt));
      viewerCount.textContent = `${index + 1} / ${viewerPhotos.length}`;
      viewerPrevious.disabled = index === 0;
      viewerNext.disabled = index === viewerPhotos.length - 1;
      viewerNav.hidden = viewerPhotos.length === 1;
    }

    function openPhoto(photos, index) {
      viewerPhotos = photos;
      viewer.showModal();
      showPhoto(index);
    }

    viewerBack.addEventListener('click', () => viewer.close());
    viewerPrevious.addEventListener('click', () => showPhoto(viewerIndex - 1));
    viewerNext.addEventListener('click', () => showPhoto(viewerIndex + 1));
    viewer.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft') showPhoto(viewerIndex - 1);
      if (event.key === 'ArrowRight') showPhoto(viewerIndex + 1);
    });
    let swipeStart;
    viewerImage.addEventListener('touchstart', event => {
      swipeStart = event.changedTouches[0].clientX;
    }, { passive: true });
    viewerImage.addEventListener('touchend', event => {
      const distance = event.changedTouches[0].clientX - swipeStart;
      if (Math.abs(distance) >= 50) showPhoto(viewerIndex + (distance < 0 ? 1 : -1));
      swipeStart = undefined;
    }, { passive: true });

    function updateReactions(id) {
      const current = states.get(id);
      for (const bar of root.querySelectorAll('.news-feed__reactions')) {
        if (bar.dataset.post !== String(id)) continue;
        const like = bar.querySelector('[data-like]');
        like.textContent = (current.liked ? '♥ ' : '♡ ') + current.likes;
        like.setAttribute('aria-pressed', String(current.liked));
        like.setAttribute('aria-label', (current.liked ? 'Убрать лайк' : 'Поставить лайк') + ', ' + current.likes);
        like.disabled = pendingLikes.has(id);
      }
    }

    function saveStats(id, stats) {
      states.set(id, { likes: stats.likes, liked: stats.liked });
      updateReactions(id);
    }

    function reactions(id) {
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
      bar.append(error);
      return bar;
    }

    function card(post) {
      const item = el('article', '', 'news-feed__card');
      item.dataset.theme = post.author_theme || '';
      const open = button('', 'news-feed__preview');
      open.setAttribute('aria-label', post.team ? 'Открыть пост «' + post.team + '»' : 'Открыть пост');
      open.append(authorHeader(post));
      if (post.photos.length) open.append(album(post.photos));
      if (post.team) open.append(el('span', post.team, 'news-feed__title'));
      open.append(meta(post));
      if (post.description) open.append(excerpt(post.description));
      open.addEventListener('click', () => openDetail(post));
      item.append(open, reactions(post.id));
      return item;
    }

    function renderDetail(post, back) {
      detail.setAttribute('aria-label', post.team || 'Пост');
      detail.replaceChildren(back, authorHeader(post));
      if (post.photos.length) detail.append(album(post.photos, openPhoto));
      if (post.team) detail.append(el('h2', post.team));
      detail.append(meta(post));
      if (post.description) detail.append(el('p', post.description, 'news-feed__body'));
      const links = el('div', '', 'news-feed__links');
      for (const link of [source(post.source_url, post.source_label || 'Источник'),
        source(post.report_url, 'Подробнее о результате')]) {
        if (link) links.append(link);
      }
      detail.append(links, reactions(post.id));
      back.focus({ preventScroll: true });
      updateReactions(post.id);
    }

    async function openDetail(post) {
      const request = ++detailRequest;
      const back = button('←', 'news-feed__button news-feed__back');
      back.setAttribute('aria-label', 'Назад к ленте');
      back.addEventListener('click', () => detail.close());
      detail.setAttribute('aria-label', post.team || 'Пост');
      const loading = el('p', 'Загружаем пост…', 'news-feed__status');
      loading.setAttribute('role', 'status');
      detail.replaceChildren(back, loading);
      detail.showModal();
      try {
        const fullPost = await api(route(post.id));
        saveStats(post.id, fullPost);
        if (request !== detailRequest || !detail.open) return;
        renderDetail(fullPost, back);
      } catch (failure) {
        if (request === detailRequest) loading.textContent = failure.message || 'Не удалось открыть пост.';
      }
    }

    async function refresh() {
      const request = ++feedRequest;
      status.textContent = 'Загружаем посты…';
      try {
        const posts = await api('community/posts?sort=' + sorting.value);
        if (request !== feedRequest || !root.isConnected) return;
        status.textContent = posts.length ? '' : 'Постов пока нет.';
        list.replaceChildren(...posts.map(card));
        for (const post of posts) saveStats(post.id, post);
      } catch (error) {
        if (request === feedRequest) status.textContent = error.message || 'Не удалось загрузить посты.';
      }
    }

    sorting.addEventListener('change', refresh);

    const form = el('form', '', 'news-feed__form');
    const draft = el('textarea', '', 'news-feed__draft');
    draft.setAttribute('aria-label', 'Текст поста');
    draft.placeholder = 'Напишите пост…';
    draft.maxLength = 1600;
    draft.rows = 1;
    const attach = button('📎', 'news-feed__button news-feed__attach');
    attach.setAttribute('aria-label', 'Прикрепить фото');
    const files = el('input');
    files.type = 'file';
    files.accept = 'image/jpeg,image/png,image/webp';
    files.multiple = true;
    files.hidden = true;
    const attachments = [];
    const thumbnails = el('div', '', 'news-feed__attachments');
    thumbnails.setAttribute('aria-label', 'Прикреплённые фото');
    const notice = el('p', '', 'news-feed__status');
    notice.setAttribute('role', 'alert');
    const send = button('Опубликовать', 'news-feed__button news-feed__primary', 'submit');
    const cancel = button('Отмена');
    const editorHeader = el('div', '', 'news-feed__header');
    editorHeader.append(el('h2', 'Добавить пост'), cancel);
    const compose = el('div', '', 'news-feed__compose');
    compose.append(attach, draft, send);
    form.append(editorHeader, thumbnails, notice, compose, files);
    editor.append(form);

    function renderAttachments() {
      thumbnails.replaceChildren();
      attachments.forEach(({ url }, index) => {
        const preview = el('div', '', 'news-feed__attachment');
        const remove = button('×', 'news-feed__button news-feed__remove-photo');
        remove.setAttribute('aria-label', 'Убрать фото ' + (index + 1));
        remove.addEventListener('click', () => {
          URL.revokeObjectURL(url);
          attachments.splice(index, 1);
          notice.textContent = '';
          renderAttachments();
        });
        preview.append(photo(url, 'Фото ' + (index + 1)), remove);
        thumbnails.append(preview);
      });
    }

    attach.addEventListener('click', () => files.click());
    files.addEventListener('change', () => {
      const selected = Array.from(files.files);
      files.value = '';
      notice.textContent = '';
      if (selected.some(file => file.size > 6 * 1024 * 1024)) {
        notice.textContent = 'Каждое фото должно быть до 6 МиБ.';
        return;
      }
      if (selected.length + attachments.length > 9) {
        notice.textContent = 'Можно прикрепить до девяти фотографий.';
        return;
      }
      for (const file of selected) attachments.push({ file, url: URL.createObjectURL(file) });
      renderAttachments();
    });

    const viewport = window.visualViewport;
    function placeEditor() {
      if (!viewport) return;
      const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      editor.style.setProperty('--news-editor-bottom', bottom + 'px');
      editor.style.setProperty('--news-editor-height', viewport.height + 'px');
    }

    create.addEventListener('click', () => {
      notice.textContent = '';
      editor.showModal();
      placeEditor();
      viewport?.addEventListener('resize', placeEditor);
      viewport?.addEventListener('scroll', placeEditor);
      draft.focus();
    });
    cancel.addEventListener('click', () => editor.close());
    editor.addEventListener('cancel', event => {
      if (send.disabled) event.preventDefault();
    });
    editor.addEventListener('close', () => {
      viewport?.removeEventListener('resize', placeEditor);
      viewport?.removeEventListener('scroll', placeEditor);
      for (const { url } of attachments) URL.revokeObjectURL(url);
      attachments.length = 0;
      renderAttachments();
      form.reset();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (send.disabled) return;
      const text = draft.value.trim();
      if (!text && !attachments.length) {
        notice.textContent = 'Напишите пост или прикрепите фото.';
        return;
      }
      const body = new FormData();
      body.append('description', text);
      for (const { file } of attachments) body.append('photo', file);
      send.disabled = cancel.disabled = attach.disabled = true;
      notice.textContent = '';
      try {
        await api('community/posts', 'POST', body);
        editor.close();
        await refresh();
      } catch (error) {
        notice.textContent = error.message || 'Не удалось опубликовать пост.';
      } finally {
        send.disabled = cancel.disabled = attach.disabled = false;
      }
    });
    refresh();
  }

  window.ITAMCommunity = Object.freeze({ mount });
})();
