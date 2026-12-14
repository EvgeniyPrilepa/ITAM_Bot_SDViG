(function browserApp() {
"use strict";
const apiBase = "/community/api/v1";
const $ = id => document.getElementById(id);
const view = $("view");
const dialog = $("modal");
const nav = {today:["◫","Главное"],events:["◷","Афиша"],opportunities:["◇","Возможности"],profile:["◎","Профиль"],admin:["▦","Управление"]};
const badges = {published:"Опубликовано",draft:"Черновик",archived:"Архив",pending:"Ожидает",approved:"Одобрено",review:"На рассмотрении",
  revision:"Требует правок",rejected:"Отклонено",sending:"Отправляется",completed:"Завершено",completed_with_errors:"Есть ошибки",withdrawn:"Отозвано",finalized:"Завершено",resolved:"Решено",queued:"В очереди",cancelled:"Отменено"};
const fields = {title:"Название",date:"Дата и время (ISO 8601)",venue:"Место",category:"Категория",description:"Описание",status:"Статус",url:"Ссылка"};
const state = {config:null,user:null,token:sessionStorage.getItem("itam.session") || "",op:"clubs",admin:"events",filters:{},version:0};
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const tag = (text,sub=false) => text ? `<span class="tag${sub?" subtle":""}">${esc(text)}</span>` : "";
const chips = values => `<div class="tags">${(values||[]).map(x=>tag(x)).join("")}</div>`;
const status = s => tag(badges[s] || s,true);
const btn = (label,action,id="",style="",more="") => `<button type="button" class="btn ${style}" data-action="${esc(action)}" data-id="${esc(id)}" ${more}>${esc(label)}</button>`;
const blank = message => `<div class="blank">${esc(message)}</div>`;
const intro = (title,detail) => `<div class="intro"><h1>${esc(title)}</h1>${detail?`<p>${esc(detail)}</p>`:""}</div>`;
const grid = (cards,empty="Пока здесь пусто") => cards.length ? `<div class="grid">${cards.join("")}</div>` : blank(empty);
const sect = (title,html,extra="") => `<section class="section"><div class="section-title"><h2>${esc(title)}</h2>${extra}</div>${html}</section>`;
const textField = (label,name,value="",type="text") => `<label class="field">${esc(label)}${type==="textarea"?`<textarea name="${esc(name)}">${esc(value)}</textarea>`:`<input name="${esc(name)}" type="${type}" value="${esc(value)}">`}</label>`;
const formButton = (label="Сохранить") => `<div><button class="btn primary">${esc(label)}</button></div>`;
const date = value => {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
};
function notify(message="",error=false) {
  $("notice").textContent=message;
  $("notice").classList.toggle("error",error);
}
async function request(path, method="GET", body, binary=false) {
  const headers = {};
  if (state.token) headers.Authorization = "Bearer " + state.token;
  if (body !== undefined && !binary) headers["Content-Type"]="application/json";
  const response = await fetch(apiBase + path,{method,headers,body:body===undefined?undefined:binary?body:JSON.stringify(body)});
  if (!response.ok) {
    const data = await response.json().catch(()=>({}));
    throw new Error(data.detail || `Ошибка ${response.status}`);
  }
  return response;
}
async function api(...args) {return (await request(...args)).json();}
async function download(path,name) {
  save(await (await request(path)).blob(),name);
}
function save(blob,name) {
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function setSession(result) {
  state.token=result.token;
  state.user=result.user;
  sessionStorage.setItem("itam.session",state.token);
}
function screen() {
  const hash=location.hash.slice(1).split("?")[0];
  return state.achievementsPending ? "profile" : nav[hash] ? hash : "today";
}
function icon(name, cls="icon"){
  const paths={
    today:'<path d="m3 11 9-8 9 8M5.5 10v10h13V10M10 20v-6h4v6"/>',
    events:'<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M7.5 3v4m9-4v4M3.5 10h17"/>',
    location:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    opportunities:'<circle cx="12" cy="12" r="8.5"/><path d="m15.3 8.7-1.6 5-5 1.6 1.6-5z"/>',
    profile:'<circle cx="12" cy="8" r="3.2"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    admin:'<path d="M12 3 4 6v5c0 5 3.5 8 8 10 4.5-2 8-5 8-10V6zM9 12l2 2 4-4"/>',
    qr:'<path d="M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h3v3h-3zm6 0v3m-6 3h3m3 0h.01"/>',
    mentors:'<path d="M2.5 20c0-3.5 2-5.5 5.5-5.5s5.5 2 5.5 5.5m2-5c3 0 5 2 5 5M15.5 4.2a3.1 3.1 0 0 1 0 6"/><circle cx="8" cy="7.5" r="3.2"/>',
    search:'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
    lock:'<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10"/>',
    chevron:'<path d="m9 6 6 6-6 6"/>',
    trophy:'<path d="M8 4h8v6a4 4 0 0 1-8 0zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8"/>',
    book:'<path d="M12 6a8 8 0 0 0-8-1v13a8 8 0 0 1 8 1 8 8 0 0 1 8-1V5a8 8 0 0 0-8 1zm0 0v13"/>',
  };
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||""}</svg>`;
}
function imageBrand(){
  const logo=$("brand-image");
  const reveal=()=>{
    if(!logo.naturalWidth)return;
    logo.hidden=false;
    logo.parentElement.querySelector(".brand-text").hidden=true;
  };
  logo.addEventListener("load",reveal);
  reveal();
}
function chrome() {
  const active=screen();
  $("navigation").innerHTML=state.user ? Object.entries(nav).filter(([id])=>id!=="admin"||state.user.role==="admin")
    .map(([id,[,label]])=>`<a class="navlink" href="#${id}" ${active===id?'aria-current="page"':""}>${icon(id)}<span>${label}</span></a>`).join("") : "";
  if(active==="opportunities" && state.user?.consent){
    window.ITAMOpportunities.dock($("navigation"),state.op,key=>{
      state.op=key;
      window.scrollTo(0,0);
      render();
    });
    $("navigation").querySelector('[href="#opportunities"]').onclick=()=>{
      state.op="clubs";
      window.scrollTo(0,0);
      render();
    };
  }
  $("section-label").textContent=state.user?nav[active][1]:"ITAM.Bot";
  const actions=[];
  if(state.config?.demo&&state.user)actions.push(btn(state.user.role==="admin"?"Студент":"Организатор","switch","", "small"));
  if(state.user?.consent)actions.push(`<button type="button" class="btn small checkin-header" aria-label="Чекин" data-action="checkin">${icon("qr")}<span>Чекин</span></button>`);
  $("actions").innerHTML=actions.join("");
}
function pageIntro(kicker,title,detail,extra=""){
  return `<div class="intro"><div class="kicker">${esc(kicker)}</div><h1 class="${extra}">${esc(title)}</h1><p>${esc(detail)}</p></div>`;
}
function compactButton(iconName,title,caption,action,id=""){
  return `<button type="button" class="card compact-card" data-action="${esc(action)}" data-id="${esc(id)}">${icon(iconName)}<span><strong>${esc(title)}</strong>${caption?`<small>${esc(caption)}</small>`:""}</span>${icon("chevron","icon chevron")}</button>`;
}
function searchBox(name,placeholder,value=""){
  return `<form class="search-form" data-form="${esc(name)}">${icon("search")}<input type="search" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" name="query" value="${esc(value)}"><button class="btn small">Найти</button></form>`;
}
function list(rows,empty="Пока здесь пусто") {
  return rows.length?`<div class="list">${rows.map(([title,sub,extra])=>`<div class="list-row"><div><strong>${esc(title)}</strong>${sub?`<small>${esc(sub)}</small>`:""}</div><div class="row">${extra||""}</div></div>`).join("")}</div>`:blank(empty);
}
function genericCard(item,action,label="Открыть") {
  const actionControl=action==="subscription:series" && item.source_url ? sourceLink(item,"Открыть курс") :
    action ? btn(label,action,item.id,"small") : "";
  return `<article class="card">${tag(item.category)}<h3>${esc(item.title)}</h3><div class="muted">${esc([date(item.date),item.venue].filter(Boolean).join(" · "))}</div><p>${esc(item.description)}</p>${actionControl?`<div class="row">${actionControl}</div>`:""}</article>`;
}
function catalogImage(url, classes) {
  return /^\/community\/photos\/[a-zA-Z0-9_-]{32}$/.test(url || "")
    ? `<img class="${classes}" src="${esc(url)}" alt="" loading="lazy">` : "";
}
function catalogCard(item, action) {
  const mentor = action === "mentor";
  const image = catalogImage(mentor ? item.photo_url : item.cover_image_url,
    mentor ? "catalog-avatar" : "catalog-cover");
  const summary = mentor && item.headline ? item.headline : item.description;
  return `<article class="card">${image}<h3>${esc(item.title)}</h3><p>${esc(summary)}</p>
    ${btn("Подробнее", action, item.id, "small")}</article>`;
}
function knowledgeBody(body) {
  const inline = line => line.split(/(!?\[[^\]\n]+\]\([^\s)]+\))/g).map(part => {
    const match = /^(!?)\[([^\]]+)\]\(([^\s)]+)\)$/.exec(part);
    if (!match) return esc(part);
    const [, image, label, url] = match;
    if (image) return catalogImage(url, "catalog-cover") || esc(label);
    if (/^\/knowledge\/[a-z0-9-]+$/.test(url)) return btn(label, "article", url.split("/").pop(), "small");
    return /^https:\/\//.test(url)
      ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : esc(label);
  }).join("");
  return String(body || "").split(/\n{2,}/).filter(Boolean).map(block => {
    const heading = /^(#{1,4}) (.+)$/.exec(block);
    return heading ? `<h3>${inline(heading[2])}</h3>` :
      `<p>${block.split("\n").map(inline).join("<br>")}</p>`;
  }).join("");
}
function sourceLink(item,label="Открыть источник") {
  return /^https:\/\//.test(item?.source_url||"") ?
    `<a class="btn small" href="${esc(item.source_url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : "";
}
function showModal(title,content) {
  dialog.innerHTML=`<div class="section-title"><h2 id="modal-title">${esc(title)}</h2>${btn("Закрыть","close","", "small")}</div><div class="dialog-body">${content}</div><div id="modal-error" role="alert"></div>`;
  if(!dialog.open) dialog.showModal();
}
function homeScheduleRow(event) {
  const cover=event.cover_image_url?`<img src="${esc(event.cover_image_url)}" alt="">`:"";
  return `<button type="button" class="schedule-row" data-action="event" data-id="${esc(event.id)}">
    <span class="schedule-thumbnail" aria-hidden="true">${cover}</span>
    <span class="schedule-info"><strong>${esc(event.title)}</strong>
      <span class="schedule-meta">
        <span>${icon("events")}${esc(window.scheduleTime(event.date))}</span>
        ${event.venue?`<span>${icon("location")}${esc(event.venue)}</span>`:""}
      </span>
    </span>
  </button>`;
}
async function today() {
  const events = await api("/events");
  const now = Date.now();
  const upcoming = events.flatMap(event => {
    const occurrence = event.next_occurrence;
    if (event.status === "cancelled" || occurrence?.status === "cancelled") return [];
    const start = occurrence?.starts_at || event.date;
    const timestamp = Date.parse(start);
    if (!Number.isFinite(timestamp) || Date.parse(occurrence?.ends_at || event.end_date || start) < now) return [];
    return [{ ...event, date: start, venue: occurrence?.place_name || event.venue, timestamp }];
  }).sort((a, b) => a.timestamp - b.timestamp);
  const planned = upcoming.filter(event => event.planned || event.next_occurrence?.planned);
  const items = (planned.length ? planned : upcoming.filter(event =>
    event.activity_origin !== "external" && event.attribution?.activity_origin !== "external" &&
    !window.isCourseScheduleItem(event))).slice(0, 3);
  const feed = items.length ? `<div class="schedule-list">${items.map(homeScheduleRow).join("")}</div>` : blank("Ближайших событий пока нет");
  return pageIntro("Моё расписание", "Ближайшие события",
    planned.length ? "Занятия и мероприятия из ваших планов" : "Ближайшие мероприятия ITAM", "schedule-title") +
    sect("Занятия и мероприятия", feed) + `<div id="community-anchor"></div>`;
}
async function events() {
  const feed = await api("/events");
  const section = document.createElement("section");
  section.className = "afisha-page";
  window.mountAfisha(section, feed, event => eventDetail(event.id));
  return section;
}
function select(label,name,items,value="") {
  return `<label class="field">${esc(label)}<select name="${esc(name)}"><option value="">Любой вариант</option>${items.map(item=>`<option value="${esc(item.key)}" ${item.key===value?"selected":""}>${esc(item.label)}${item.count===undefined?"":` (${item.count})`}</option>`).join("")}</select></label>`;
}
async function directory() {
  const query=new URLSearchParams(Object.entries(state.filters).filter(([,v])=>v)).toString();
  const [people,facets]=await Promise.all([api("/members"+(query?"?"+query:"")),api("/members/facets")]);
  const search=searchBox("people-search","Имя, группа, клуб или интерес",state.filters.query);
  const filters=`<details class="picker" ${state.filters.looking_for||state.filters.can_help_with?"open":""}>
    <summary class="card compact-card">${icon("search")}<span><strong>Подобрать по запросу</strong><small>Кого ищут и с чем готовы помочь</small></span>${icon("chevron","icon chevron")}</summary>
    <form data-form="filters" class="filters">${select("Ищут","looking_for",facets.looking_for,state.filters.looking_for)}${select("Могут помочь","can_help_with",facets.can_help_with,state.filters.can_help_with)}<button class="btn primary">Показать</button></form></details>`;
  const colors=["#9775c3","#437b81","#7767a3","#a0685a","#6f9060"];
  const cards=people.map((p,i)=>`<button type="button" class="card person" data-action="member" data-id="${esc(p.id)}"><span class="pill avatar-${i%colors.length}" aria-hidden="true">${esc(p.display_name.slice(0,2))}</span><span class="person-main"><strong>${esc(p.display_name)}</strong><small>${esc(p.educational_group||"Участник ITAM")}</small>${chips(p.communication_topics.slice(0,2))}</span>${icon("chevron")}</button>`);
  return pageIntro("Сообщество ITAM","Найдите своих","Ищите одногруппников, участников клубов и людей с похожими интересами")+
    search+`<div class="privacy-line">${icon("lock")}<span>Здесь видны только участники, которые сами открыли профиль</span></div>`+filters+
    sect("Участники",`<p class="muted">${people.length} профилей</p>`+grid(cards,"Открытые профили по этому запросу не найдены"));
}
async function opportunities() {
  let html="";
  if(state.op==="mentors"){
    const mentors=await api("/mentors");
    const q=(state.mentorQuery||"").toLowerCase();
    const results=mentors.filter(m=>[m.title,m.category,m.headline,m.specialties,m.description].join(" ").toLowerCase().includes(q));
    html=pageIntro("ITAM Alumni","Найдите своего ментора","Выпускники помогают с карьерой, технологиями и выбором профессионального трека")+
      compactButton("mentors","Опишите запрос — мы подберём","Не знаете, кого выбрать?","mentor")+
      `<div class="profile-links">${searchBox("mentor-search","Имя или направление",state.mentorQuery)}</div>`+
      sect("Менторы",grid(results.map(m=>catalogCard(m,"mentor")),"Менторы по запросу не найдены"));
  } else {
    if(state.op==="knowledge"){
      const articles=await api("/knowledge/articles");
      const q=(state.catalogQuery||"").toLowerCase();
      const results=articles.filter(r=>[r.title,r.category,r.description].join(" ").toLowerCase().includes(q));
      return searchBox("catalog-search","Поиск по материалам",state.catalogQuery)+
        sect("Знания",grid(results.map(a=>catalogCard(a,"article")),"Материалы по запросу не найдены"));
    }
    const section=state.op;
    const isCourses=section==="courses";
    const [items,subscriptions]=await Promise.all([
      api(isCourses?"/series":"/clubs"),
      isCourses?api("/me/subscriptions"):[],
    ]);
    if(isCourses) for(const item of items) item.subscribed=subscriptions.includes("series:"+item.id);
    const page=document.createElement("section");
    page.className="op-page";
    window.ITAMOpportunities.catalog(page,section,items,item=>{
      const action=section==="courses"?"subscription:series":"club";
      return click({dataset:{action,id:String(item.id),active:String(!!item.subscribed)}}).catch(handleError);
    });
    return page;
  }
  return html;
}
function profileForm(p) {
  return `<form data-form="profile"><div class="grid cols2">${textField("Публичное имя","public_name",p.public_name)}${textField("Учебная группа","educational_group",p.educational_group)}</div>${textField("О себе","bio",p.bio,"textarea")}<div class="grid cols2">${textField("Интересы через запятую","communication_topics",p.communication_topics.join(", "))}${textField("Клубы через запятую","clubs",p.clubs.join(", "))}${textField("Кого ищу через запятую","looking_for",p.looking_for.join(", "))}${textField("С чем помогу через запятую","can_help_with",p.can_help_with.join(", "))}</div><label><input type="checkbox" name="is_alumni" ${p.is_alumni?"checked":""}> Выпускник</label><label><input type="checkbox" name="notifications_enabled" ${p.notifications_enabled?"checked":""}> Получать рассылки ITAM</label>${formButton()}</form>`;
}
async function profile() {
  const [p,activity,applications,mentors,awards,credit,privacy]=await Promise.all([
    api("/me/profile"),api("/me/activity"),api("/me/applications"),api("/me/mentorship/requests"),
    api("/me/achievements"),api("/credit/records"),api("/me/privacy-requests")]);
  state.profileActivity=activity;
  state.profileCredit=credit;
  state.profileAwards=awards;
  const name=p.public_name||"Участник ITAM";
  return `<div class="profile-heading"><span class="pill avatar-1 profile-avatar">${esc(name.slice(0,1))}${p.telegram_photo?`<img src="${esc(p.telegram_photo)}" alt="" referrerpolicy="no-referrer">`:""}</span><div><div class="kicker">Профиль участника</div><h1>${esc(name)}</h1>${p.telegram_name&&p.telegram_name!==name?`<small>${esc(p.telegram_name)}</small>`:""}${p.telegram_url?`<small><a href="${esc(p.telegram_url)}">${p.username?`@${esc(p.username)}`:"Профиль в Telegram"}</a></small>`:p.username?`<small>@${esc(p.username)}</small>`:""}${p.telegram_id?`<small>Telegram ID ${esc(p.telegram_id)}</small>`:""}</div><button type="button" class="ip-total" id="profile-ip-balance" aria-haspopup="dialog"></button></div><div id="participant-activity"></div>
    <div class="card profile-accent"><h3>${icon("trophy")} Перезачёт предметов</h3><p>Загрузите результат соревнования и подтверждающие материалы.</p><div class="row">${btn("＋ Подать достижение","credit-new","","primary")}${btn("Мои заявки","credit-list")}</div></div>
    <div class="grid cols2 profile-links">${compactButton("events","Посещения мероприятий","Мероприятия, на которых вы отметились","attendance-list","events")}${compactButton("book","Посещения курсов","Курсы и даты посещений","attendance-list","courses")}</div>
    <div class="profile-links"><button class="card compact-card" type="button" data-action="visibility" data-active="${p.public_profile}" role="switch" aria-checked="${p.public_profile}">${icon("profile")}<span><strong>Публичный профиль</strong><small>Показывать профиль в поиске участников и на страницах клубов.</small></span><i class="switch-track ${p.public_profile?"is-on":""}"></i></button></div>
    <details class="card profile-row"><summary><h3>Анкета профиля</h3><span class="muted">Имя, группа, интересы и темы для знакомства</span></summary>${profileForm(p)}</details>`+
    sect("Менторская программа",list(mentors.map(e=>[e.title,e.goal,status(e.status)+(["pending","approved"].includes(e.status)?btn("Отозвать","withdraw-mentor",e.id,"small"):"")]),"Заявок пока нет"))+
    `<div class="profile-links">${compactButton("events","Оспорить посещение или баллы","","feedback","privacy")}</div>`+
    sect("Помоги сделать бот лучше",`<div class="card profile-accent"><p>Сообщения об ошибках и идеи помогают улучшать бот.</p><div class="row">${btn("Поделиться идеей","feedback","feedback")}${btn("Сообщить об ошибке","feedback","bug")}</div></div>`)+
    (activity.planned.length?sect("Планы",list(activity.planned.map(e=>[e.title,date(e.date),btn("Открыть","event",e.id,"small")]))):"")+
    (applications.length?sect("Заявки на события",list(applications.map(e=>[e.title,e.team||e.note,status(e.status)+(["pending","approved"].includes(e.status)?btn("Отозвать","withdraw-app",e.id,"small"):"")]))):"")+
    (awards.length?sect("Достижения",list(awards.map(e=>[e.title,e.description,tag("Выдано")]))):"")+
    (privacy.length?sect("Запросы о данных",list(privacy.map(e=>[e.title,e.description,status(e.status)]))):"");
}
async function admin() {
  const groups=await api("/admin");
  const current=groups.find(e=>e.key===state.admin) || groups[0];
  const key=current.key;
  const rows=await api("/admin/"+key);
  let body="";
  const navigation=`<div class="tabs" aria-label="Разделы управления">${groups.map(g=>btn(g.title,"admin-tab",g.key,"small",`aria-pressed="${g.key===key}"`)).join("")}</div>`;
  if(key==="analytics")body=grid(rows.map(x=>`<article class="card"><div class="metric">${x.value}</div><p>${esc(x.metric)}</p></article>`))+`<div class="row section">${btn("Выгрузить CSV","analytics-csv")}</div>`;
  else if(key==="roles")body=list(rows.map(e=>[e.name,e.role==="admin"?"Организатор":"Участник",e.id!==state.user.id?btn(e.role==="admin"?"Сделать участником":"Назначить администратором","role",e.id,"small",`data-role="${e.role}"`):""]));
  else if(key==="checkin"){
    const events=await api("/events");
    body=`<form class="panel" data-form="admin-checkin">${select("Мероприятие","event",events.map(e=>({key:String(e.id),label:e.title})))}${formButton("Открыть чекин")}</form>`+list(rows.map(e=>[`Событие №${e.event}`,e.active&&e.expires>Date.now()/1000?"Активен до "+date(new Date(e.expires*1000)):"Закрыто",e.active?btn("Закрыть","close-checkin",e.event,"small"):""]));
  } else if (current.fields.length) {
    body=`<div class="row section">${btn("Добавить","admin-new",key,"primary")}</div>`+sect(current.title,list(rows.map(e=>[e.title,e.description,status(e.status)+btn("Редактировать","admin-edit",e.id,"small",`data-group="${esc(key)}"`)])));
    if(key==="mentors"){
      const requests=await api("/admin/mentors/requests");
      body+=sect("Заявки на менторство",list(requests.map(e=>[e.title,e.goal,status(e.status)+reviewButtons("mentors/requests",e)])));
    }
  } else if(key==="awards"){
    const users=await api("/admin/roles");
    body=`<form data-form="admin-award" class="panel">${select("Участник","user_id",users.map(u=>({key:String(u.id),label:u.name})))}${textField("Название","title")}${textField("Описание","description","","textarea")}${formButton("Выдать достижение")}</form>`+list(rows.map(e=>[e.title,`Участник №${e.owner}`,tag("Выдано")]));
  } else if(key==="broadcasts"){
    body=`<form data-form="broadcast" class="panel">${textField("Название","title")}${textField("Текст","message","","textarea")}${textField("Время отправки (необязательно)","scheduled_at","","datetime-local")}<div class="row">${btn("Оценить аудиторию","broadcast-preview")}<button class="btn primary">Добавить в очередь</button></div></form>`+
      list(rows.map(e=>[e.title,`Получателей: ${e.recipient_count}`,status(e.status)+(e.status==="queued"?actionStatus("broadcasts",e.id,"cancelled","Отменить"):"")]));
  } else {
    body=list(rows.map(e=>[e.title||`Запись №${e.id}`,e.goal||e.note||e.description||"",status(e.status)+reviewButtons(key,e)]));
  }
  return intro("Управление","Рабочее пространство организатора.")+navigation+body;
}
function actionStatus(group,id,next,label) {
  return btn(label,"admin-status",id,"small",`data-group="${esc(group)}" data-status="${esc(next)}"`);
}
function reviewButtons(group,e) {
  if(group==="credit"){
    if(e.status==="review")return actionStatus(group,e.id,"approved","Одобрить")+actionStatus(group,e.id,"revision","На правки")+actionStatus(group,e.id,"rejected","Отклонить");
    if(e.status==="approved")return actionStatus(group,e.id,"finalized","Закрыть");
  }
  if(e.status!=="pending")return "";
  if (["applications","mentors/requests"].includes(group))return actionStatus(group,e.id,"approved","Одобрить")+actionStatus(group,e.id,"rejected","Отклонить");
  if (group==="privacy") return actionStatus(group,e.id,"resolved","Решено");
  return "";
}
const screens={today,events,opportunities,profile,admin};
async function render() {
  const v=++state.version;
  chrome();
  if (!state.user) {
    view.innerHTML=`<section class="hero"><div><div class="kicker">ITAM</div><h1>Твой кампус.</h1><p>${state.config?.demo?"Выбери тестовую роль, чтобы открыть приложение.":"Открой миниапку через меню бота в Telegram."}</p><div class="row">${state.config?.demo?btn("Войти как студент","login","student","light")+btn("Войти как организатор","login","admin"):""}</div></div></section>`;
    return;
  }
  if (!state.user.consent) {
    view.innerHTML=intro("Настройки приватности","Для работы профиля, заявок и посещений сервис хранит данные аккаунта и действия внутри приложения.")+btn("Подтвердить согласие","consent","","primary");
    return;
  }
  const page=screen();
  if (page==="admin"&&state.user.role!=="admin") {location.hash="today";return;}
  if (view.dataset.page!==page) {
    view.innerHTML=blank("Загружаем раздел…");
    view.dataset.page=page;
  }
  try{
    const html=await screens[page]();
    if(v===state.version){
      if (html instanceof Node) view.replaceChildren(html);
      else view.innerHTML=html;
      if(page==="profile" && state.achievementsPending){
        state.achievementsPending=false;
        history.replaceState(history.state,"","#profile");
        showModal("Мои достижения",list(state.profileAwards.map(e=>[e.title,e.description,tag("Выдано")]),"Достижений пока нет"));
      }
      if(page==="profile")window.ITAMPoints.mount($("participant-activity"),state.user,{balance:$("profile-ip-balance")});
      window.ITAMCourseArchive.mount(view.querySelector("[data-archive-query]"));
      if(page==="today")window.ITAMCommunity.mount(view.querySelector("#community-anchor"),
        (route,method,body)=>api("/"+route,method,body,body instanceof FormData),state.user);
      if(page==="opportunities"&&state.op==="люди"){
        window.ITAMRecommendations.mount(view.querySelector(".picker"),path=>api("/"+path));
      }
    }
  }catch(e){if(v===state.version)view.innerHTML=blank(e.message);}
}
async function login(role) {
  setSession(await api("/demo/session","POST",{role}));
  if (screen()!=="today")location.hash="today";
  else await render();
}
async function editAdmin(group,id) {
  const routes=await api("/admin");
  const schema=routes.find(x=>x.key===group);
  const obj=id?(await api("/admin/"+group)).find(x=>x.id===Number(id))||{}:{};
  const form=schema.fields.map(key=>key==="status"&&group!=="coworking"?
    `<label class="field">Статус<select name="status">${["draft","published","archived"].map(x=>`<option value="${x}" ${obj.status===x?"selected":""}>${badges[x]}</option>`).join("")}</select></label>`:
    textField(fields[key],key,obj[key],key==="description"?"textarea":"text")).join("");
  showModal(id?"Редактирование":schema.title,`<form data-form="admin-edit" data-group="${esc(group)}" data-id="${esc(id||"")}">${form}${formButton()}</form>`);
}
async function eventDetail(id) {
  const e=await api("/events/"+id);
  showModal(e.title,`${tag(e.category)}<p>${esc([date(e.date),e.venue].filter(Boolean).join(" · "))}</p><p>${esc(e.description)}</p>${e.activity_origin==="external"?sourceLink(e,"Сайт организатора"):""}
    <div class="row">${btn("Скачать в календарь","calendar",e.id,"small")}${btn(e.planned?"Убрать из планов":"Добавить в планы","plan",e.id,"small",`data-active="${!!e.planned}"`)}</div><hr class="divider">
    <form data-form="apply" data-id="${e.id}">${textField("Комментарий к заявке","note","","textarea")}${textField("Название команды, если идёте командой","name")}${formButton("Подать заявку")}</form>`);
}
async function creditDetail(id) {
  const e=await api("/credit/records/"+id);
  const editing=["draft","revision"].includes(e.status);
  const options=e.status==="approved"?await api("/credit/catalog/course"):[];
  let content=`${status(e.status)}<p>${esc(e.description)}</p>${e.review_note?`<p>${esc(e.review_note)}</p>`:""}`+
    list((e.files||[]).map(f=>[f.filename,"",btn("Скачать","credit-file",f.id,"small",`data-filename="${esc(f.filename)}"`)]),"Вложений пока нет");
  if(editing) content+=`<form data-form="credit-upload" data-id="${id}" class="panel"><label class="field">Вложение<input type="file" name="proof" accept=".pdf,.jpeg,.jpg,.png,.webp" required></label>${formButton("Прикрепить")}</form>`+
    creditForm(e);
  if(options.length)content+=`<form data-form="credit-subject" data-id="${id}" class="panel">${select("Предмет","course_id",options.map(c=>({key:String(c.id),label:c.title})))}${formButton("Выбрать предмет")}</form>`;
  showModal(e.title,content);
}
function creditForm(e={}) {
  const id=e.request_id||("claim-"+Array.from(crypto.getRandomValues(new Uint32Array(2))).join("-"));
  return `<form data-form="credit" data-rid="${esc(id)}" data-version="${e.version||0}" class="panel">${textField("Название достижения","title",e.title)}${textField("Описание","description",e.description,"textarea")}
  <label><input type="checkbox" name="confirm"> Подтверждаю правила демонстрационного перезачёта</label>
  <div class="row"><button class="btn" value="draft">Сохранить черновик</button><button class="btn primary" value="submit">Отправить</button></div></form>`;
}
function qrMatrix(value) {
  const size=21, data=[], modules=Array.from({length:size},()=>Array(size).fill(null));
  if(!/^[A-Za-z0-9_-]{1,17}$/.test(value))throw new Error("Код не помещается в QR");
  const bits=[];
  const append=(n,w)=>{for(let i=w-1;i>=0;i--)bits.push((n>>i)&1);};
  append(4,4);
  append(value.length,8);
  for(const ch of value)append(ch.charCodeAt(0),8);
  append(0,Math.min(4,152-bits.length));
  while(bits.length%8)bits.push(0);
  for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((n,b)=>n*2+b,0));
  for(let i=0;data.length<19;i++)data.push(i%2?17:236);
  const multiply=(a,b)=>{
    let x=0;
    for(let i=7;i>=0;i--){
      x=(x<<1)^((x>>>7)*0x11d);
      x^=((b>>>i)&1)*a;
    }
    return x;
  };
  const div=new Array(7).fill(0);div[6]=1;
  let root=1;
  for(let i=0;i<7;i++){
    for(let j=0;j<7;j++)div[j]=multiply(div[j],root)^(div[j+1]||0);
    root=multiply(root,2);
  }
  const ecc=new Array(7).fill(0);
  for(const n of data){
    const f=n^ecc.shift();ecc.push(0);
    for(let j=0;j<7;j++)ecc[j]^=multiply(div[j],f);
  }
  const code=data.concat(ecc);
  const set=(x,y,v)=>{if(x>=0&&x<size&&y>=0&&y<size)modules[y][x]=!!v;};
  for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
  for(const [x,y] of [[3,3],[size-4,3],[3,size-4]]){
    for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
      const d=Math.max(Math.abs(dx),Math.abs(dy));
      set(x+dx,y+dy,d!==2&&d!==4);
    }
  }
  const format=i=>(0x77c4>>i)&1; // Version 1-L, mask 0.
  for(let i=0;i<6;i++)set(8,i,format(i));
  set(8,7,format(6));set(8,8,format(7));set(7,8,format(8));
  for(let i=9;i<15;i++)set(14-i,8,format(i));
  for(let i=0;i<8;i++)set(size-1-i,8,format(i));
  for(let i=8;i<15;i++)set(8,size-15+i,format(i));
  set(8,size-8,true);
  let index=0, up=true;
  for(let right=size-1;right>=1;right-=2){
    if(right===6)right=5;
    for(let pos=0;pos<size;pos++){
      const y=up?size-1-pos:pos;
      for(let offset=0;offset<2;offset++){
        const x=right-offset;
        if(modules[y][x]!==null)continue;
        const bit=(code[index>>>3]>>(7-(index&7)))&1;
        set(x,y,bit^((x+y)%2===0?1:0));
        index++;
      }
    }
    up=!up;
  }
  if(index!==208)throw new Error("QR matrix size mismatch");
  return modules;
}
function drawCheckin(code) {
  const canvas=document.getElementById("check-qr");
  if(!canvas)return;
  const matrix=qrMatrix(code);
  const ctx=canvas.getContext("2d");
  const scale=8;
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle="#19121f";
  for(let y=0;y<21;y++)for(let x=0;x<21;x++)if(matrix[y][x])ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);
}
async function click(el) {
  const {action,id,group,active}=el.dataset;
  switch(action){
    case "login":return login(id);
    case "switch":return login(state.user.role==="admin"?"student":"admin");
    case "consent":state.user=await api("/me/personal-data-consent","POST",{accepted:true});return render();
    case "close":return dialog.close();
    case "op":state.op=id;return render();
    case "catalog-category":state.catalogCategory=id;return render();
    case "attendance-list":{
      const course=id==="courses";
      const rows=(state.profileActivity?.attended||[]).filter(e=>course?e.series_type==="course":e.series_type!=="course");
      return showModal(course?"Посещения курсов":"Посещения мероприятий",list(rows.map(e=>[e.title,date(e.next_occurrence.starts_at),tag("Подтверждено")]),"Посещений пока нет"));
    }
    case "credit-list":return showModal("Мои заявки",list((state.profileCredit||[]).map(e=>[e.title,e.subject||e.review_note,status(e.status)+btn("Открыть","credit-detail",e.id,"small")]),"Заявок пока нет"));
    case "admin-tab":state.admin=id;return render();
    case "event":return eventDetail(id);
    case "plan":
      await api(`/occurrences/${id}/plan`,active==="true"?"DELETE":"PUT");
      if(dialog.open)dialog.close();
      notify(active==="true"?"Убрано из планов":"Добавлено в планы");
      return render();
    case "calendar":{
      const e=await api(`/events/${id}/occurrences/${id}/calendar`,"POST",{});save(new Blob([e.ics],{type:"text/calendar"}),"itam-event.ics");return;
    }
    case "member":{
      const p=await api("/members/"+id);
      const handle=/^[A-Za-z0-9_]{5,32}$/.test(p.username||"")?p.username:"";
      return showModal(p.display_name,`<p class="muted">${esc(p.educational_group)}</p><p>${esc(p.bio)}</p>${chips(p.communication_topics)}<p>Ищет: ${esc(p.looking_for.join(", ")||"—")}</p><p>Может помочь: ${esc(p.can_help_with.join(", ")||"—")}</p>${handle?`<a class="btn primary" href="https://t.me/${handle}" target="_blank" rel="noopener noreferrer">Написать в Telegram</a>`:""}`);
    }
    case "article":{
      const a=await api("/knowledge/articles/"+id);
      if (/^\d+$/.test(id)) await api("/me/onboarding/article-views/"+id,"POST",{}).catch(()=>{});
      return showModal(a.title, catalogImage(a.cover_image_url, "catalog-cover") +
        knowledgeBody(a.body || a.description) + sourceLink(a));
    }
    case "club":{
      const [clubs,people]=await Promise.all([api("/clubs"),api(`/clubs/${id}/members`)]);
      const club=clubs.find(c=>c.id===Number(id));
      return showModal(club?.title||"Клуб",`<p>${esc(club?.description)}</p>${list(people.map(p=>[p.display_name,p.educational_group,btn("Профиль","member",p.id,"small")]))}<div class="row">${sourceLink(club)}${btn("Подписка","subscription:club",id)}</div>`);
    }
    case "subscription:club":
    case "subscription:series":{
      const key=action.split(":")[1];
      const subscriptions=await api("/me/subscriptions");
      const exists=subscriptions.includes(`${key}:${id}`);
      await api(`/subscriptions/${key}/${id}`,exists?"DELETE":"PUT");
      notify(exists?"Подписка снята":"Подписка оформлена");
      if(dialog.open)dialog.close();
      return render();
    }
    case "mentor":{
      const p=id?await api("/mentors/"+id):null;
      const details = p ? catalogImage(p.photo_url, "catalog-avatar") +
        [p.headline, p.description, p.work_experience, p.help_topics].filter(Boolean).map(line => `<p>${esc(line)}</p>`).join("") : "";
      if(p?.availability_status==="unverified" || p?.availability_status==="closed")
        return showModal(p.title, details + sourceLink(p));
      return showModal(p?.title || "Помочь выбрать ментора",`${details}<form data-form="mentor" data-id="${esc(id)}">${textField("Цель","goal","","textarea")}${textField("Контекст","context","","textarea")}${textField("Предпочтительный формат","preferred_format")}${formButton("Отправить заявку")}</form>`);
    }
    case "visibility":{
      const p=await api("/me/profile/visibility","POST",{public_profile:active!=="true"});
      state.user.profile=p;return render();
    }
    case "checkin":
      return showModal("Отметить посещение",`<form data-form="checkin">${textField("Код организатора","token")}${formButton("Отметиться")}</form>`);
    case "feedback":
      return showModal(id==="privacy"?"Оспорить посещение или баллы":id==="bug"?"Сообщить об ошибке":"Обратная связь",`<form data-form="feedback" data-id="${esc(id)}">${textField("Тема","topic")}${textField("Сообщение","message","","textarea")}${formButton("Отправить")}</form>`);
    case "withdraw-app":await api("/applications/"+id,"DELETE");notify("Заявка отозвана");return render();
    case "withdraw-mentor":await api("/me/mentorship/requests/"+id,"DELETE");notify("Заявка отозвана");return render();
    case "credit-new":return showModal("Заявка на перезачёт",creditForm());
    case "credit-detail":return creditDetail(id);
    case "credit-file":return download("/credit/files/"+id,el.dataset.filename);
    case "admin-new":return editAdmin(id);
    case "admin-edit":return editAdmin(group,id);
    case "admin-status":await api(`/admin/${group}/${id}`,"PATCH",{status:el.dataset.status});notify("Статус обновлён");return render();
    case "broadcast-preview":{
      const p=await api("/admin/broadcasts/preview","POST",{});
      notify("Подписаны на рассылки: "+p.recipient_count);return;
    }
    case "analytics-csv":return download("/admin/analytics/csv","itam-analytics.csv");
    case "close-checkin":await api("/admin/checkin/"+id,"DELETE");notify("Чекин закрыт");return render();
    case "role":
      await api("/admin/roles/"+id,"PATCH",{role:el.dataset.role==="admin"?"student":"admin"});notify("Роль изменена");return render();
  }
}
async function submit(form,data,submitter) {
  const {form:kind,id,group,rid,version}=form.dataset;
  switch(kind){
    case "filters":state.filters={...state.filters,...data};return render();
    case "people-search":state.filters={...state.filters,query:data.query};return render();
    case "catalog-search":state.catalogQuery=data.query;return render();
    case "mentor-search":state.mentorQuery=data.query;return render();
    case "profile":state.user.profile=await api("/me/profile","PATCH",{...data,is_alumni:!!data.is_alumni,notifications_enabled:!!data.notifications_enabled});break;
    case "apply":await api(`/events/${id}/${data.name.trim()?"teams":"applications"}`,"POST",data);break;
    case "mentor":await api("/mentorship/requests","POST",{...data,mentor_id:id||null});break;
    case "checkin":await api("/attendance/check-in","POST",data);break;
    case "feedback":
      await api(id==="privacy"?"/me/privacy-requests":"/me/feedback","POST",{message:data.message,request_type:data.topic});break;
    case "credit":{
      const entry=await api("/credit/achievements","POST",{id:rid,version:Number(version),
        data:{title:data.title,description:data.description,accepted_rules_version:data.confirm?"demo-1":null},submit:submitter?.value==="submit"});
      notify("Заявка сохранена");
      await render();return creditDetail(entry.id);
    }
    case "credit-upload":{
      await api(`/credit/records/${id}/files?filename=${encodeURIComponent(data.proof.name)}`,"POST",data.proof,true);return creditDetail(id);
    }
    case "credit-subject":await api("/credit/subjects","POST",{course_id:data.course_id,parent_id:id});break;
    case "admin-edit":await api(`/admin/${group}${id?"/"+id:""}`,id?"PATCH":"POST",data);break;
    case "admin-checkin":{
      const code=await api("/admin/checkin","POST",data);
      await render();
      showModal("Чекин открыт",`<p>Код для участников действует 10 минут.</p><canvas id="check-qr" width="232" height="232" aria-label="QR-код посещения"></canvas><p class="check-code">${esc(code.token)}</p><p>Участники могут отсканировать код или ввести его вручную.</p>`);
      drawCheckin(code.token);
      return;
    }
    case "admin-award":await api("/admin/awards","POST",data);break;
    case "broadcast":{
      if(data.scheduled_at)data.scheduled_at=new Date(data.scheduled_at).toISOString();
      await api("/admin/broadcasts","POST",data);break;
    }
    default:return;
  }
  if(dialog.open)dialog.close();
  notify("Готово");await render();
}
function handleError(e) {
  if(dialog.open && $("modal-error")) $("modal-error").textContent=e.message;
  else notify(e.message,true);
}
document.addEventListener("click",async ev=>{
  const el=ev.target.closest("[data-action]");
  if(!el||el.disabled)return;
  el.disabled=true;
  try {await click(el);} catch(e){handleError(e);} finally {el.disabled=false;}
});
document.addEventListener("submit",async ev=>{
  const form=ev.target;
  if(!form.dataset.form)return;
  ev.preventDefault();
  const button=ev.submitter;
  if(button?.disabled)return;
  if(button)button.disabled=true;
  try {await submit(form,Object.fromEntries(new FormData(form)),button);}
  catch(e){handleError(e);}
  finally{if(button)button.disabled=false;}
});
window.addEventListener("hashchange",()=>{state.op="clubs";notify();render();});
imageBrand();
async function openTelegramSession(){
  if(!window.Telegram?.WebApp){
    await new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://telegram.org/js/telegram-web-app.js";
      script.onload=resolve;
      script.onerror=()=>reject(new Error("Не удалось загрузить Telegram WebApp"));
      document.head.append(script);
    });
  }
  const webApp=window.Telegram?.WebApp;
  if(!state.user && webApp?.initData){
    setSession(await api("/auth/telegram","POST",{init_data:webApp.initData}));
  }
  webApp?.ready();
}
(async()=>{
  try{
    state.config=await api("/config");
    if(state.token){
      try{state.user=await api("/auth/me");}
      catch{state.token="";sessionStorage.removeItem("itam.session");}
    }
    if(state.config.telegram)await openTelegramSession();
    state.achievementsPending=new URLSearchParams(location.search).get("view")==="achievements";
    await render();
  }catch(e){view.innerHTML=blank(e.message);}
})();
})();
