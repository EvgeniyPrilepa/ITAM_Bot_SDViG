(() => {
  const tabs = [
    ['clubs','Клубы','<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 5a3.5 3.5 0 0 1 0 7m2 2q4 1 4 6"/>'],
    ['courses','Курсы','<path d="m2 9 10-5 10 5-10 5zM6 11v6q6 5 12 0v-6m4-2v7"/>'],
    ['mentors','Менторы','<circle cx="10" cy="8" r="4"/><path d="M3 20a7 7 0 0 1 14 0m3-16v6m-3-3h6"/>'],
    ['knowledge','Знания','<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>']
  ];
  function el(tag, cls, text='') {
    const n=document.createElement(tag);
    n.className=cls;
    n.textContent=text;
    return n;
  }
  function dock(nav, active, change) {
    if (!nav) return;
    let group=nav.querySelector('.op-dock');
    if (!group) {
      group=el('div','op-dock');
      group.setAttribute('role','group');
      group.setAttribute('aria-label','Разделы возможностей');
      for (const [key,label,path] of tabs) {
        const button=el('button','op-switch');
        button.type='button';
        button.dataset.section=key;
        button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
        button.append(el('span','',label));
        group.append(button);
      }
      nav.append(group);
    }
    for (const button of group.children) {
      const key=button.dataset.section;
      button.setAttribute('aria-pressed',String(key===active));
      button.onclick=()=>{ change(key); window.scrollTo({top:0,behavior:'instant'}); };
    }
    return group;
  }

  function catalog(root, section, items, open, loading, error) {
    const courses=section==='courses';
    const intro=el('div','op-intro');
    intro.append(el('h1','',courses?'Курсы ITAM':'Клубы ITAM'),
      el('p','',courses?'Выберите курс текущего семестра или изучайте материалы прошлых лет в архиве.':
      'Выберите клуб, чтобы узнать о его проектах, встречах и участниках.'));
    const grid=el('div','op-grid');
    root.replaceChildren(intro,grid);
    if (error || loading || !items.length) {
      grid.append(el('p','op-empty',error || (loading?'Загрузка…':courses?'Пока нет действующих курсов':'Пока нет клубов')));
    }
    for (const [index,item] of items.entries()) {
      const link=courses && /^https:\/\//.test(item.source_url || '');
      const card=el(link?'a':'button','op-tile '+(courses?'op-course':'op-club'));
      const palette=['violet','pink','green','red','gold','cyan','amber'];
      card.dataset.tone=palette[index%palette.length];
      if (link) {
        card.href=item.source_url;
        card.target='_blank';
        card.rel='noopener noreferrer';
      } else {
        card.type='button';
        card.onclick=()=>open(item);
      }
      const art=el('span','op-art');
      const src=item.cover_image_url || item.logo_url || item.image_url;
      if (src) {
        const image=el('img','');
        image.loading='lazy';
        image.alt='';
        image.onerror=()=>image.remove();
        image.src=src;
        art.append(image);
      }
      card.append(art,el('strong','op-name',item.title));
      if (!courses && item.description) card.append(el('span','op-club-summary',item.description));
      if (courses) {
        const meta=el('span','op-meta');
        const club=item.club_name || item.attribution?.lead_club?.title;
        const level=item.level || item.difficulty;
        const start=item.start_date || item.date;
        const date=start ? new Date(start) : null;
        const label=date && Number.isFinite(date.getTime())
          ? 'Начало ' + date.toLocaleDateString('ru-RU',{year:'2-digit',month:'2-digit',day:'2-digit'})
          : '';
        meta.append(el('span','op-tag',club),el('span','op-level',level),el('span','op-start',label));
        card.append(meta);
        card.title=[item.category,item.description].filter(Boolean).join(' · ');
        if(!link) card.append(el('span','op-join',item.subscribed?'Вы записаны':'Записаться на курс'));
      }
      grid.append(card);
    }
    if(courses) {
      const archive=el('div','op-archive');
      archive.dataset.archiveQuery='';
      root.append(archive);
      window.ITAMCourseArchive.mount(archive);
    }
  }
  window.ITAMOpportunities={dock,catalog};
})();
