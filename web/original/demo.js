/* Compatibility adapter for the captured ITAM frontend. Mounted only in local demo mode. */
(function () {
  'use strict';
  const base = '/community/api/v1/';
  const role = new URLSearchParams(location.search).get('role') === 'admin' ? 'admin' : 'student';
  const request = window.fetch.bind(window);
  const started = (file) => {
    const script = document.createElement('script');
    script.type = 'module';
    script.src = file;
    document.body.append(script);
  };
  const blank = () => {};
  const button = { show: blank, hide: blank, onClick: blank, offClick: blank };
  window.Telegram = { WebApp: {
    initData: 'local-demo', initDataUnsafe: {}, platform: 'tdesktop', colorScheme: 'dark', version: '9.0',
    ready: blank, expand: blank, close: () => { location.href = '/local'; },
    openLink: (url) => { if (/^https:\/\//i.test(url)) window.open(url, '_blank', 'noopener'); },
    setHeaderColor: blank, setBackgroundColor: blank, setBottomBarColor: blank,
    disableVerticalSwipes: blank, isVersionAtLeast: () => true,
    showAlert: (message) => window.alert(message),
    showScanQrPopup: (_options, callback) => {
      const code = window.prompt('Введите код чекина с экрана организатора');
      if (code) callback(code);
    },
    closeScanQrPopup: blank, BackButton: button, HapticFeedback: {
      selectionChanged: blank, impactOccurred: blank, notificationOccurred: blank,
    },
  }};
  let token = '';
  let login;
  const consent = (accepted) => ({ accepted: Boolean(accepted), accepted_version: 'demo-1' });
  const facets = (values) => (values || []).map(x => typeof x === 'string' ? { key: x, label: x } : x);
  const strings = (values) => (values || []).map(x => typeof x === 'string' ? x : x.key || x.label).filter(Boolean);
  const array = (value) => Array.isArray(value) ? value : [];
  const slug = (record) => record.slug || String(record.id);
  const plannedTime = (event) => {
    const stamp = new Date(event.date || Date.now());
    return (Number.isNaN(stamp.getTime()) ? new Date() : stamp).toISOString();
  };
  const attribution = { lead_club_id: null, lead_club: null, units: [], organization_units: [], partners: [], organizers: [] };
  function profile(p) {
    return { ...p, fio: p.fio || '', communication_topics: array(p.communication_topics),
      looking_for: strings(p.looking_for), can_help_with: strings(p.can_help_with) };
  }
  function user(u) {
    return { ...u, user_id: u.id, first_name: u.name || u.profile.public_name, last_name: null, photo_url: null,
      profile: profile(u.profile), personal_data_consent: consent(u.consent),
      roles: u.role === 'admin' ? [{ role: 'owner', scope_type: 'platform', scope_id: null }] : [],
      legacy_rights: [] };
  }
  function event(e) {
    const starts = plannedTime(e);
    const ends = e.end_date || new Date(new Date(starts).getTime() + 7200000).toISOString();
    const occurrence = { id: e.id, starts_at: starts, ends_at: ends, place_name: e.venue || '', status: 'scheduled',
      planned: !!e.planned, attended: !!e.next_occurrence?.attended, ...(e.next_occurrence || {}) };
    return { ...e, community_id: 1, slug: slug(e), event_type: 'event', terms: '', participation_policy: e.participation_policy || 'open',
      campaign_id: null, series_id: e.series_id ?? null, series_type: e.series_type ?? null, attribution,
      description: e.description || '', summary: e.description || '', body: e.description || '', cover_image_url: e.cover_image_url || null, image_url: null,
      links: [], tags: [], settings: {}, application_form: [], application_fields: [], approved_places: 0,
      remaining_capacity: null, next_occurrence: occurrence, occurrences: [occurrence], upcoming_occurrences: [occurrence] };
  }
  function course(e) {
    return { ...event(e), series_type: 'course', entity_type: 'series', subscribed: !!e.subscribed, description: e.description||'' };
  }
  function article(a, club = false) {
    return { ...a, id: club ? a.id + 1000000 : a.id, slug: slug(a), description: a.description || '',
      body: a.body || a.description || '', summary: a.description || '', excerpt: a.description || '',
      article_type: club ? 'club' : (a.article_type || 'opportunity'), section_slug: club ? 'clubs' : (a.section_slug || 'opportunities'),
      entity_type: club ? 'club' : 'article', entity_id: a.id,
      links: a.source_url ? [{label: 'Открыть источник', url: a.source_url}] : [], sections: [], tags: [],
      cover_image_url: a.cover_image_url || null, attribution };
  }
  function member(p) {
    return { ...p, photo_url: null, club_positions: [], achievements: [],
      communication_topics: array(p.communication_topics), looking_for: facets(p.looking_for), can_help_with: facets(p.can_help_with) };
  }
  function mentor(m) {
    return { ...m, display_name: m.title, photo_url: m.photo_url || null, bio: m.description || '', work_experience: m.work_experience || '',
      availability_status: m.availability_status || 'open', help_topics: m.help_topics || '', formats: [],
      source_url: null, links: m.source_url ? [{label: 'Открыть источник', url: m.source_url}] : [],
      specialties: m.specialties || (m.category ? [m.category] : []), tags: m.tags || m.specialties || (m.category ? [m.category] : []) };
  }
  const application = (item) => ({ ...item, status: item.status==='pending'?'submitted':item.status, answers: {}, team_name: item.team });
  const json = (body,status=200) => new Response(JSON.stringify(body), { status, headers: {'Content-Type':'application/json'} });
  async function local(route, method='GET', body, signal) {
    const headers = token ? { Authorization: 'Bearer '+token } : {};
    const multipart = body instanceof FormData;
    if(body!==undefined&&!multipart)headers['Content-Type']='application/json';
    return request(base+route, { method, headers, body: body===undefined?undefined:multipart?body:JSON.stringify(body), signal });
  }
  async function data(route, method='GET', body, signal) {
    const response=await local(route,method,body,signal);
    if(!response.ok)throw response;
    return response.json();
  }
  async function identity() {
    if(!login){
      login=data('demo/session','POST',{role}).then(session=>{
        token=session.token;
        return user(session.user);
      }).catch(e=>{login=null;throw e;});
    }
    return login;
  }
  const listSections = [
    { id:1, slug:'clubs', title:'Клубы' }, { id:2, slug:'courses', title:'Курсы' }, { id:3, slug:'opportunities', title:'Возможности' },
  ];
  window.fetch = async (input, options={}) => {
    const url = new URL(typeof input==='string' || input instanceof URL ? input : input.url, location.href);
    if(url.origin!==location.origin){
      return json({ detail: 'Внешняя отправка отключена в локальном демо' }, 403);
    }
    if(!url.pathname.startsWith(base))return request(input,options);
    const method=(options.method || 'GET').toUpperCase();
    const key=url.pathname.slice(base.length);
    const signal=options.signal;
    let payload;
    if(typeof options.body==='string'){
      try{payload=JSON.parse(options.body);}catch{payload={};}
    }
    try{
      if(key==='telemetry/boot'||key==='analytics/events')return json({recorded:true});
      if(key==='auth/me'||key==='auth/telegram'){
        const current=await identity();
        if(key==='auth/me')return json(current);
        const [feed,apps]=await Promise.all([data('events'),data('me/applications')]);
        return json({ user:current, token, events:feed.map(event), applications:apps.map(application), bootstrap_errors:[] });
      }
      await identity();
      if(key==='me/profile'&&method==='PATCH'){
        const p={...payload, looking_for:strings(payload.looking_for), can_help_with:strings(payload.can_help_with)};
        return json(profile(await data(key,method,p,signal)));
      }
      if(key==='me/profile/visibility'&&method==='POST')return json(profile(await data(key,method,payload,signal)));
      if(key==='me/personal-data-consent'&&method==='POST'){
        const updated=await data(key,method,payload,signal);
        login=Promise.resolve(user(updated));
        return json(consent(updated.consent));
      }
      if(key==='events'&&method==='GET')return json((await data(key,method,payload,signal)).map(event));
      if(/^events\/\d+$/.test(key)&&method==='GET')return json(event(await data(key,method,payload,signal)));
      if(key==='series'&&method==='GET'){
        const [courses,subscriptions]=await Promise.all([data('series'),data('me/subscriptions')]);
        return json(courses.map(item=>course({...item,subscribed:subscriptions.includes('series:'+item.id)})));
      }
      if(key==='knowledge/sections'&&method==='GET')return json(listSections);
      if(key==='knowledge/articles'&&method==='GET'){
        const [articles,clubs]=await Promise.all([data('knowledge/articles'),data('clubs')]);
        return json([...clubs.map(x=>article(x,true)),...articles.map(x=>article(x))]);
      }
      if(/^knowledge\/articles\/\d+$/.test(key)&&method==='GET'){
        const id=Number(key.split('/').at(-1));
        if(id>=1000000){
          const p=(await data('clubs')).find(x=>x.id===id-1000000);
          return p?json(article(p,true)):json({detail:'Клуб не найден'},404);
        }
        return json(article(await data(key)));
      }
      if(key.startsWith('knowledge/article-by-slug/')&&method==='GET')return json(article(await data(key)));
      if(key==='members'&&method==='GET')return json((await data(key+url.search,method,payload,signal)).map(member));
      if(/^members\/\d+$/.test(key)&&method==='GET')return json(member(await data(key)));
      if(/^clubs\/\d+\/members$/.test(key)&&method==='GET')return json((await data(key)).map(member));
      if(key==='mentors'&&method==='GET')return json((await data(key)).map(mentor));
      if(/^mentors\/\d+$/.test(key)&&method==='GET')return json(mentor(await data(key)));
      if(key==='me/mentorship/requests'&&method==='GET'){
        return json((await data(key)).map(e=>({...application(e),mentor_name:e.title})));
      }
      if(key==='mentorship/requests'&&method==='POST'){
        const e=await data(key,method,payload,signal);
        return json({...application(e),mentor_name:e.title});
      }
      if(key==='me/applications'&&method==='GET')return json((await data(key)).map(application));
      if((/^events\/\d+\/applications$/.test(key)||/^me\/applications\/\d+$/.test(key))&&['POST','PATCH'].includes(method)){
        return json(application(await data(key,method,payload,signal)));
      }
      if(/^events\/\d+\/teams$/.test(key)&&method==='POST')return json({application:application(await data(key,method,payload,signal))});
      if(key==='me/activity'&&method==='GET'){
        const a=await data(key);
        return json({...a, attended:a.attended.map(event),planned:a.planned.map(event)});
      }
      if(key==='me/achievements'&&method==='GET'){
        return json((await data(key)).map(a=>({...a,has_levels:false,image_url:null})));
      }
      if(key==='me/onboarding'&&method==='GET'){
        const a=await data(key);
        return json({...a, active:false, completed_tasks:0, requirements:[], tasks:array(a.tasks)});
      }
      if(key==='admin/events'&&method==='GET')return json((await data(key)).map(event));
      if(key==='admin/series'&&method==='GET')return json((await data('series')).map(course));
      if(key==='admin/campaigns'&&method==='GET')return json([]);
      if(key==='admin/attribution/catalog'&&method==='GET')return json({units:[],partners:[],activity_types:[],semesters:[],origins:[],communities:[]});
      if(/^admin\/events\/\d+$/.test(key)&&method==='GET'){
        const id=Number(key.split('/').at(-1));
        const e=(await data('admin/events')).find(r=>r.id===id);
        return e?json(event(e)):json({detail:'Событие не найдено'},404);
      }
      if(key==='attendance/check-in'&&method==='POST'){
        await data(key,method,payload,signal);
        return json({status:'confirmed',awarded_points:0,already_checked_in:false});
      }
      if(key==='credit/bootstrap'&&method==='GET'){
        const b=await data(key);
        return json({...b, name:(await identity()).first_name, educational_group:(await identity()).profile.educational_group,
          settings:{}, campaigns:b.campaigns.map(c=>({...c,config:{accepting:true},selection_open:true}))});
      }
      if(payload!==undefined || !options.body)return local(key+url.search,method,payload,signal);
      return request(url.href,{...options,headers:new Headers([...new Headers(options.headers || {}),['Authorization','Bearer '+token]])});
    }catch(error){
      if(error instanceof Response)return error;
      if(error?.name==='AbortError')throw error;
      return json({detail:'Локальный демо-сервер временно недоступен'},503);
    }
  };
  function mountExtensions() {
    window.ITAMCourseArchive.mount(document.querySelector('[data-archive-query]'));
    const target = document.querySelector('.people-page .member-filter-toolbar');
    window.ITAMRecommendations.mount(target, data);
    const home = document.querySelector('.hero-page');
    window.ITAMCommunity.mount(home, async (route, method, body) => {
      await identity();
      const response = await local(route, method, body);
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Не удалось выполнить действие.');
      return result;
    }, { role });
  }
  const observer = new MutationObserver(mountExtensions);
  observer.observe(document.getElementById('root'), {
    childList: true, subtree: true, attributes: true, attributeFilter: ['data-archive-query'],
  });
  started('/community/app/assets/index-Cj29zyWv.js');
})();
