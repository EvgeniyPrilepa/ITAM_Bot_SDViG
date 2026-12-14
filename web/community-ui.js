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

  // Keep the ten-image multipart request below the server transport ceiling.
  async function preparePhoto(file) {
    const target = 5 * 1024 * 1024;
    if (file.size <= target && ['image/jpeg','image/png','image/webp'].includes(file.type)) return file;
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) throw new Error('Не удалось открыть фото «' + file.name + '». Попробуйте JPEG, PNG или WebP.');
    const canvas = el('canvas');
    try {
      let scale = Math.min(1, 3200 / Math.max(bitmap.width, bitmap.height));
      while (true) {
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
        if (!blob) throw new Error('Не удалось подготовить фото');
        if (blob.size <= target) return blob;
        scale *= 0.75;
      }
    } finally { bitmap.close(); canvas.width = canvas.height = 0; }
  }

  function photo(url, alt) {
    const frame = el('span', '', 'news-feed__photo');
    const image = el('img');
    image.alt = alt || 'Фото к статье';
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
    if (post.topics) {
      for (const name of post.topics) line.append(el('span', name, 'lab-topic'));
    }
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

  function mount(anchor, api, user) {
    if (!anchor || anchor.querySelector(':scope > .news-feed')) return;
    const root = el('section', '', 'news-feed');
    const header = el('div', '', 'news-feed__header');
    const create = button('Написать статью');
    header.append(el('h2', 'Сообщество'), create);
    const sorting = el('div', '', 'lab-controls');
    sorting.setAttribute('role', 'group');
    sorting.setAttribute('aria-label', 'Разделы сообщества');
    const status = el('p', 'Загружаем статьи…', 'news-feed__status');
    status.setAttribute('role', 'status');
    const list = el('div', '', 'news-feed__list');
    const detail = dialog('Статья');
    const editor = dialog('Новая статья');
    header.insertBefore(sorting, create);
    root.append(header, status, list, detail, editor);
    anchor.append(root);

    const states = new Map();
    const pendingLikes = new Set();
    let feedRequest = 0;
    let detailRequest = 0;
    const route = id => 'community/articles/' + encodeURIComponent(id);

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
      open.setAttribute('aria-label', 'Открыть статью «' + post.team + '»');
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
      heading.append(controls.close, authorButton(post));
      const gallery = el('div', '', 'news-feed__gallery');
      for (const entry of post.photos) gallery.append(photo(entry.url, entry.alt));
      const links = el('div', '', 'news-feed__links');
      for (const link of [source(post.source_url, post.source_label || 'Источник'),
        source(post.report_url, 'Подробнее о результате')]) {
        if (link) links.append(link);
      }
      const discussion = el('section', '', 'news-feed__discussion');
      const comments = el('div', '', 'news-feed__comments');
      const branches = new Map();
      for (const comment of post.comments) {
        const line = el('article', '', 'news-feed__comment');
        const date = new Date(comment.created_at);
        const info = el('div', '', 'news-feed__meta');
        info.append(el('strong', comment.author), el('time', date.toLocaleString('ru-RU', {
          day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
        })));
        const parent = branches.get(comment.parent_id);
        const depth = parent ? parent.depth + 1 : 0;
        const children = el('div', '', depth < 4 ? 'lab-branch' : 'lab-deep');
        branches.set(comment.id, {children, depth, author:comment.author});
        if (parent) info.append(el('span', '↳ ' + parent.author));
        const actions = el('div', '', 'lab-feedback');
        const like = button('');
        const reply = button('Ответить');
        const error = el('span', '', 'news-feed__status');
        function refreshLike() {
          like.textContent = (comment.liked ? '♥ ' : '♡ ') + comment.likes;
          like.setAttribute('aria-pressed', String(comment.liked));
          like.setAttribute('aria-label', 'Лайк комментария · ' + comment.likes);
        }
        refreshLike();
        like.onclick = async () => {
          like.disabled = true;
          error.textContent = '';
          try {
            Object.assign(comment, await api(route(post.id) + '/comments/' + comment.id + '/like',
              'PUT', {liked: !comment.liked}));
            refreshLike();
          } catch (failure) { error.textContent = failure.message; }
          finally { like.disabled = false; }
        };
        reply.onclick = () => controls.replyTo(comment, actions);
        actions.append(like, reply, error);
        line.dataset.comment = comment.id;
        line.append(info, el('p', comment.body), actions, children);
        (parent ? parent.children : comments).append(line);
      }
      if (!post.comments.length) comments.append(el('p', 'Комментариев пока нет.', 'news-feed__status'));
      discussion.append(el('h3', 'Комментарии'), comments, controls.form);
      const body = el('p', '', 'news-feed__body');
      for (const part of post.description.split(/(https?:\/\/[^\s<>"«»]+)/gi)) {
        if (!/^https?:\/\//i.test(part)) { body.append(part); continue; }
        const url = part.replace(/[.,!?;:]+$/, '');
        const link = el('a', url);
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        body.append(link, part.slice(url.length));
      }
      detail.replaceChildren(heading, el('h2', post.team), meta(post),
        body, gallery, links, reactions(post.id), discussion);
      if (post.status !== 'published') {
        discussion.remove();
        detail.querySelector('.news-feed__reactions').remove();
        detail.append(moderation(post));
      }
      updateReactions(post.id);
    }

    async function openDetail(post, focusComments = false) {
      const request = ++detailRequest;
      const close = button('', 'news-feed__button lab-post-back');
      close.innerHTML = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';
      close.setAttribute('aria-label', 'Назад');
      close.addEventListener('click', () => detail.close());
      detail.setAttribute('aria-label', post.team);
      const loading = el('p', 'Загрузка…', 'news-feed__status');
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
        const cancel = button('Отменить ответ');
        cancel.hidden = true;
        form.append(comment, error, submit, cancel);
        let parentId = null;
        function replyTo(target, actions) {
          if (submit.disabled) return;
          parentId = target?.id ?? null;
          cancel.hidden = !target;
          comment.firstChild.textContent = target ? 'Ответ для ' + target.author : 'Ваш комментарий';
          if (actions) actions.after(form);
          else detail.querySelector('.news-feed__discussion').append(form);
          input.focus();
        }
        cancel.onclick = () => replyTo(null);
        const controls = { close, form, replyTo };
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
            const updated = await api(route(post.id) + '/comments', 'POST', { body, parent_id: parentId });
            saveStats(post.id, updated);
            if (request !== detailRequest || !detail.open) return;
            input.value = '';
            parentId = null;
            cancel.hidden = true;
            comment.firstChild.textContent = 'Ваш комментарий';
            renderDetail(updated, controls);
            const latest = updated.comments.at(-1);
            detail.querySelector('[data-comment="' + latest.id + '"]')?.scrollIntoView({block:'nearest'});
          } catch (failure) {
            error.textContent = failure.message || 'Не удалось отправить комментарий.';
          } finally {
            submit.disabled = false;
          }
        });
      } catch (failure) {
        if (request === detailRequest) loading.textContent = failure.message || 'Не удалось открыть статью.';
      }
    }

    function authorButton(post) {
      const byline = authorHeader(post);
      if (!post.profile) return byline;
      const link = button('', 'lab-author');
      link.append(byline);
      link.onclick = () => {
        const profile = dialog('Профиль автора');
        const close = button('←', 'lab-back');
      close.setAttribute('aria-label', 'Назад');
        close.onclick = () => profile.close();
        const data = post.profile;
        profile.append(el('h2', post.author), el('p', data.educational_group || ''),
          el('p', data.bio || ''));
        for (const [label, values] of [['Интересы', data.communication_topics],
          ['Могу помочь', data.can_help_with], ['Клубы', data.clubs]]) {
          if (values?.length) profile.append(el('strong', label), el('p', values.join(' · ')));
        }
        profile.append(close);
        root.append(profile);
        profile.onclose = () => profile.remove();
        profile.showModal();
      };
      return link;
    }

    function startArticles() {
      root.classList.add('lab');
      create.classList.add('news-feed__primary');
      let tab = 'best';
      let initialLoad = true;
      let selectedTopics = new Set();
      let topics = [];
      const labels = {draft:'Черновик', review:'На проверке', revision:'Нужны правки', published:'Опубликовано'};
      const sortBox = el('div', '', 'lab-dropdown');
      const caption = button('Лучшее за неделю', 'lab-sort news-feed__button');
      const menu = el('div', '', 'lab-options');
      const modes = {best:'Лучшие за неделю', new:'Новые', mine:'Мои статьи'};
      if (user.role === 'admin') modes.review = 'Модерация';
      function toggleMenu(open) {
        menu.hidden = !open;
        caption.setAttribute('aria-expanded', String(open));
      }
      for (const [value, label] of Object.entries(modes)) {
        const option = button(label);
        option.dataset.mode = value;
        option.setAttribute('aria-pressed', String(value === tab));
        option.onclick = () => { caption.focus(); chooseTab(value); };
        menu.append(option);
      }
      toggleMenu(false);
      caption.onclick = () => toggleMenu(menu.hidden);
      sortBox.onkeydown = e => {
        if (e.key === 'Escape') { toggleMenu(false); caption.focus(); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          toggleMenu(true);
          const next = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling;
          (e.target === caption ? menu.querySelector('[aria-pressed=true]') :
            next || (e.key === 'ArrowDown' ? menu.firstChild : menu.lastChild)).focus();
        }
      };
      sortBox.onfocusout = e => {
        if (e.relatedTarget && !sortBox.contains(e.relatedTarget)) toggleMenu(false);
      };
      const outside = e => { if (!sortBox.contains(e.target)) toggleMenu(false); };
      caption.addEventListener('click', () => {
        if (!menu.hidden) document.addEventListener('pointerdown', outside, {once:true});
      });
      sortBox.append(caption, menu);
      const filter = button('Все темы');
      filter.setAttribute('aria-haspopup', 'dialog');
      filter.disabled = true;
      sorting.append(sortBox, filter);
      const picker = dialog('Темы статей');
      picker.classList.add('lab-picker');
      root.append(picker);

      function chooseTab(next) {
        initialLoad = false;
        if (next === 'mine' || next === 'review') selectedTopics.clear();
        tab = next;
        toggleMenu(false);
        caption.textContent = next === 'best' ? 'Лучшее за неделю' : modes[next];
        for (const option of menu.children)
          option.setAttribute('aria-pressed', String(option.dataset.mode === next));
        load();
      }

      filter.onclick = () => pickTopics(selectedTopics, result => {
        selectedTopics = result.size === topics.length ? new Set() : result;
        load();
      });

      function pickTopics(current, commit) {
        const draft = new Set(current);
        const top = el('div', '', 'news-feed__header');
        const cancel = button('×');
        cancel.setAttribute('aria-label', 'Закрыть');
        cancel.onclick = () => picker.close();
        top.append(cancel, el('h2', 'Темы статей'));
        const choices = el('div', '', 'news-feed__sorting');
        const refresh = () => {
          for (const item of choices.children)
            item.setAttribute('aria-pressed', String(draft.has(item.textContent)));
        };
        for (const name of topics) {
          const item = button(name);
          item.onclick = () => {
            if (draft.has(name)) draft.delete(name);
            else draft.add(name);
            refresh();
          };
          choices.append(item);
        }
        refresh();
        const actions = el('div', '', 'news-feed__actions');
        const reset = button('Сбросить', 'news-feed__button lab-danger');
        reset.onclick = () => { draft.clear(); refresh(); };
        const apply = button('Применить', 'news-feed__button news-feed__primary');
        apply.onclick = () => {
          picker.close();
          commit(draft);
        };
        actions.append(reset, apply);
        picker.replaceChildren(top, el('p', 'Можно выбрать несколько тем', 'lab-hint'), choices, actions);
        picker.showModal();
      };

      async function load() {
        const request = ++feedRequest;
        filter.textContent = selectedTopics.size ? 'Темы · ' + selectedTopics.size : 'Все темы';
        filter.title = [...selectedTopics].join(', ');
        filter.classList.toggle('is-filtered', selectedTopics.size > 0);
        status.textContent = 'Загружаем статьи…';
        list.replaceChildren();
        try {
          const data = await api('community/articles?' + new URLSearchParams({tab}));
          if (request !== feedRequest || !root.isConnected) return;
          if (initialLoad && tab === 'best' && !data.posts.length) {
            const latest = await api('community/articles?tab=new');
            if (request !== feedRequest || !root.isConnected) return;
            if (latest.posts.length) return chooseTab('new');
          }
          initialLoad = false;
          topics = data.topics;
          filter.disabled = false;
          const posts = selectedTopics.size
            ? data.posts.filter(post => post.topics.some(name => selectedTopics.has(name)))
            : data.posts;
          status.textContent = posts.length ? '' : selectedTopics.size ? 'По выбранным темам статей пока нет'
            : tab === 'review' ? 'Очередь пуста' : 'Здесь пока нет статей';
          for (const post of posts) {
            const item = card(post);
            const preview = item.querySelector('.news-feed__preview');
            preview.firstChild.remove();
            item.prepend(authorButton(post));
            if (post.status !== 'published') {
              item.querySelector('.news-feed__reactions').remove();
              item.append(el('p', labels[post.status], 'lab-state'));
              if (post.note) item.append(el('p', post.note, 'lab-note'));
              if (['revision','draft'].includes(post.status)) {
                const edit = button('Редактировать');
                edit.onclick = () => compose(post);
                item.append(edit);
              }
            }
            list.append(item);
            saveStats(post.id, post);
          }
        } catch (error) {
          if (request === feedRequest) status.textContent = error.message;
        }
      }

      function compose(post = {}) {
        const form = el('form', '', 'news-feed__form');
        const title = field('Заголовок', 'team', 160);
        const text = field('Текст статьи', 'description', 20000, true);
        title.lastChild.value = post.team || '';
        text.lastChild.value = post.description || '';
        text.lastChild.rows = 8;
        const picks = el('div', '', 'lab-chosen');
        const choose = button('Выбрать темы');
        const topicHead = el('div', '', 'lab-topic-head');
        topicHead.append(el('strong','Темы'), choose);
        let selected = new Set(post.topics || []);
        function showSelected(result) {
          selected = result;
          picks.replaceChildren(...[...selected].map(name => el('span', name, 'lab-topic')));
        }
        showSelected(selected);
        choose.onclick = () => pickTopics(selected, showSelected);
        const file = el('input');
        file.type = 'file';
        file.accept = 'image/*';
        file.multiple = true;
        file.hidden = true;
        const attach = button(matchMedia('(pointer:coarse)').matches ? 'Выбрать фото' : 'Выбрать файлы');
        attach.onclick = () => file.click();
        const files = [];
        const attachments = el('div', '', 'lab-attachments');
        function drawFiles() {
          attachments.replaceChildren(...files.map((image, index) => {
            const remove = button(image.name + ' ×');
            remove.setAttribute('aria-label', 'Убрать ' + image.name);
            remove.onclick = () => { files.splice(index, 1); drawFiles(); };
            return remove;
          }));
          attach.disabled = files.length >= 10;
        }
        file.onchange = () => {
          notice.textContent = '';
          if (files.length + file.files.length > 10) notice.textContent = 'Можно добавить до 10 фото';
          else files.push(...file.files);
          file.value = '';
          drawFiles();
        };
        const actions = el('div', '', 'news-feed__actions');
        const cancel = button('Отмена', 'news-feed__button lab-danger');
        cancel.onclick = () => editor.close();
        const draft = button('В черновики','news-feed__button','submit');
        const submit = button('На проверку','news-feed__button news-feed__primary','submit');
        actions.append(cancel, draft, submit);
        const notice = el('p', '', 'news-feed__status');
        notice.setAttribute('role','alert');
        form.append(el('h2',post.id ? 'Правка статьи' : 'Новая статья'));
        if (post.note) form.append(el('p',post.note,'lab-note'));
        form.append(title, topicHead, picks, text,
          el('small',post.photo_url ? 'До 10 фото. Новые фото заменят текущие' : 'До 10 фото'),
          attach, file, attachments, notice, actions);
        form.onsubmit = async event => {
          event.preventDefault();
          if (submit.disabled) return;
          if (!selected.size) {
            notice.textContent = 'Выберите тему';
            return;
          }
          const data = new FormData(form);
          data.set('topics', [...selected].join(','));
          data.set('action', event.submitter === draft ? 'draft' : 'review');
          submit.disabled = draft.disabled = true;
          notice.textContent = '';
          try {
            for (const image of files.slice()) {
              notice.textContent = 'Подготовка фотографий…';
              data.append('photo', await preparePhoto(image));
            }
            notice.textContent = 'Сохранение…';
            await api(post.id ? route(post.id) : 'community/articles','POST',data);
            editor.close();
            chooseTab('mine');
          } catch (error) {
            notice.textContent = error.message;
          } finally {
            submit.disabled = draft.disabled = false;
          }
        };
        editor.setAttribute('aria-label','Редактор статьи');
        editor.replaceChildren(form);
        editor.showModal();
      }
      create.onclick = () => compose();
      detail.addEventListener('close', load);
      load();
    }

    function moderation(post) {
      const panel = el('section', '', 'news-feed__form');
      panel.append(el('strong', {draft:'Черновик',review:'На проверке',revision:'Нужны правки'}[post.status]));
      if (post.note) panel.append(el('p', post.note, 'lab-note'));
      if (user.role !== 'admin' || post.status !== 'review') return panel;
      const note = field('Комментарий для доработки','note',1000,true,false);
      const error = el('span', '', 'news-feed__status');
      const publish = button('Опубликовать','news-feed__button news-feed__primary');
      const revise = button('Вернуть на доработку');
      async function decide(status) {
        publish.disabled = revise.disabled = true;
        try {
          await api(route(post.id) + '/moderate','POST',{status, note:note.lastChild.value});
          detail.close();
        } catch (failure) {
          error.textContent = failure.message;
          publish.disabled = revise.disabled = false;
        }
      }
      publish.onclick = () => decide('published');
      revise.onclick = () => decide('revision');
      panel.append(note,error,publish,revise);
      return panel;
    }

    startArticles();
  }

  window.ITAMCommunity = Object.freeze({ mount });
})();

(() => {
  const members = [
    {name:"Евгений", points:700}, {name:"Кирилл", points:500},
    {name:"Глеб", points:400}, {name:"Рома", points:350},
    {name:"Антон", points:300}, {name:"Тимофей", points:200}
  ];
  const products = [
    {id:"avatar", icon:"◉", title:"Обводка аватара", price:250},
    {id:"itam", icon:"✦", title:"Эмодзи ITAM", price:100},
    {id:"hack", icon:"⚡", title:"Эмодзи Hack Club", price:100},
    {id:"design", icon:"🎨", title:"Эмодзи Дизайн клуба", price:100},
    {id:"article", icon:"▣", title:"Обводка статьи", price:300},
    {id:"shirt", icon:"👕", title:"Футболка ITAM", price:20000}
  ];
  const rewards = [
    ["Мастер-класс",150],["Занятие курса",100],["Хакатон",200],
    ["Митап клуба",80],["Дататон",120],["Встреча сообщества",50]
  ];
  const number = new Intl.NumberFormat("ru");
  function node(tag, label = "", cls = "") {
    const element = document.createElement(tag);
    element.textContent = label;
    element.className = cls;
    return element;
  }
  const key = user => "itam.points.purchases." + (user?.id ?? user?.telegram_id ?? "guest");
  function purchases(user) {
    try {
      const owned=JSON.parse(localStorage.getItem(key(user)) || "[]");
      return Array.isArray(owned) ? [...new Set(owned)] : [];
    } catch { return []; }
  }
  function cosmetics(user) {
    const owned=purchases(user);
    return {
      avatar:owned.includes("avatar"),
      article:owned.includes("article"),
      emoji:products.find(product => product.id===owned.filter(id=>["itam","hack","design"].includes(id)).at(-1))?.icon || ""
    };
  }
  function mount(anchor, user, {balance, onPurchase} = {}) {
    if (!anchor) return;
    const root=node("section","","ip-activity");
    const heading=node("h2","Активность участника");
    const leaderboard=node("ol","","ip-leaderboard");
    const history=node("details","","ip-panel");
    const entries=node("ul","","ip-history");
    entries.tabIndex=0;
    entries.setAttribute("aria-label","История получения баллов");
    history.append(node("summary","История получения баллов"),entries);
    const shop=node("section","","ip-shop");
    const goods=node("div","","ip-goods");
    const message=node("p","","ip-message");
    message.setAttribute("role","status");
    shop.append(node("h3","Магазин"),goods,message);
    root.append(heading,node("p","Демо-баллы и рейтинг участников","ip-caption"),
      node("h3","Лидерборд"),leaderboard,shop,history);
    anchor.replaceChildren(root);
    if (balance) {
      const dialog=node("dialog","","ip-info");
      dialog.setAttribute("aria-labelledby","ip-info-title");
      const title=node("h2","Что такое ITAM Points?");
      title.id="ip-info-title";
      const close=node("button","×","ip-info-close");
      close.type="button";
      close.autofocus=true;
      close.setAttribute("aria-label","Закрыть");
      close.onclick=()=>dialog.close();
      const coin=node("img","","ip-info-coin");
      coin.src="/ip-coin.webp";
      coin.alt="";
      dialog.append(
        close,coin,title,
        node("p","ITAM Points (IP) — валюта клуба. За неё можно купить оформление профиля и постов в разделе «Сообщество»."),
        node("p","IP начисляются за посещение занятий и мероприятий, а также за посты, которые попали в топ недели.")
      );
      anchor.append(dialog);
      balance.onclick=()=>dialog.showModal();
    }

    const names=[user?.profile?.public_name,user?.first_name,user?.name];
    const current=members.find(member=>names.some(name=>name?.trim().split(/\s+/)[0]===member.name));
    const total=current?.points ?? 0;
    const earned=current ? rewards.map(([title,points])=>[title,Math.floor(points*total/700)]) : [];
    if(earned.length) earned[0][1]+=total-earned.reduce((sum,row)=>sum+row[1],0);
    for(const [title,points] of earned){
      const row=node("li","","ip-history-row");
      row.append(node("strong",title),amount("strong","+"+number.format(points)));
      entries.append(row);
    }
    if(!earned.length)entries.append(node("li","Начислений пока нет","ip-caption"));
    function render() {
      const owned=purchases(user);
      const points=total-products.filter(item=>owned.includes(item.id)).reduce((sum,item)=>sum+item.price,0);
      if(balance) setAmount(balance,number.format(points));
      leaderboard.replaceChildren();
      const rank=[...members].sort((a,b)=>b.points-a.points);
      for(const [index,entry] of rank.entries()){
        const row=node("li","","ip-rank");
        const label=node("strong",entry.name);
        if(entry.name===current?.name)label.append(node("small","Вы"));
        row.append(node("span",String(index+1),"ip-place"),label,amount("strong",number.format(entry.points)));
        leaderboard.append(row);
      }
      goods.replaceChildren();
      for(const item of products){
        const row=node("div","","ip-product");
        const purchased=owned.includes(item.id);
        const bought=item.id==="shirt"?"Заявка создана":"Куплено";
        const buy=node("button",purchased?bought:"","ip-buy");
        if(!purchased)setAmount(buy,number.format(item.price));
        buy.type="button";
        buy.disabled=purchased||points<item.price;
        buy.setAttribute("aria-label",item.title+" · "+(purchased?bought:number.format(item.price)+" IP"));
        buy.onclick=()=>{
          try {
            localStorage.setItem(key(user),JSON.stringify([...owned,item.id]));
            message.textContent=item.id==="shirt"?"Демо-заявка сохранена в этом браузере.":"Покупка сохранена.";
            render();
            onPurchase?.();
          } catch {
            message.textContent="Не удалось сохранить покупку в браузере.";
          }
        };
        row.append(node("span",item.icon,"ip-product-icon"),node("strong",item.title),buy);
        goods.append(row);
      }
    }
    render();
  }

  function setAmount(element, value) {
    const coin = document.createElement("img");
    coin.className = "ip-coin";
    coin.src = "/ip-coin.webp";
    coin.alt = " IP";
    coin.width = 18;
    coin.height = 18;
    element.classList.add("ip-amount");
    element.replaceChildren(String(value), coin);
  }

  function amount(tag, value) {
    const element = document.createElement(tag);
    setAmount(element, value);
    return element;
  }


  window.ITAMPoints=Object.freeze({mount,cosmetics});
})();
