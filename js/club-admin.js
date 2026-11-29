import {escapeHtml as esc} from './supabaseClient.js';
import {totals} from './club-rules.js';
let game=null,config=null,back=null,busy=false,editor=false,revealed=false,spinTimer=null;
let showTotalScores=false;
const root=()=>document.getElementById('clubAdmin');
export function configureClub(onBack){back=onBack;}
async function request(body){
  const res=await fetch('/api/admin-db',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,clubAction:body.action})});
  const raw=await res.text();
  let data;
  try{data=JSON.parse(raw)}catch{throw Error('Сервер повернув некоректну відповідь (HTTP '+res.status+'). '+raw.slice(0,180))}
  if(!res.ok)throw Error(data.error||'Не вдалося зберегти гру (HTTP '+res.status+').');
  return data;
}
export async function createClubGame(title,source){return (await request({action:'create',title,source})).game;}
export function closeClub(){clearTimeout(spinTimer);spinTimer=null;root().classList.add('hidden');document.body.classList.remove('clubPlaying');game=null;config=null;}
export async function restartClubGame(id){return request({action:'restart',gameId:id});}
export async function openClubGame(id,editing=false){
  const data=await request({action:'read',gameId:id});game=data.game;config=JSON.parse(game.word_config_json);editor=config.stage==='setup'||editing;
  if(editing&&!['setup','lobby'].includes(config.stage)){
    if(confirm('Для редагування почнемо гру заново. Гравці, відповіді та бали очистяться. Питання й покарання залишаться.')){const reset=await restartClubGame(id);game=reset.game;config=JSON.parse(game.word_config_json);}else editor=false;
  }
  revealed=false;root().classList.remove('hidden');render();
}
async function act(action,extra={}){
  if(busy)return;busy=true;root().setAttribute('aria-busy','true');root().querySelectorAll('button').forEach(b=>b.disabled=true);
  try{
    const data=await request({action,gameId:game.id,...extra});
    if(action==='delete'){closeClub();await back();return;}
    game=data.game;config=JSON.parse(game.word_config_json);revealed=false;render();
  }catch(e){const msg=root().querySelector('[role="alert"]');if(msg)msg.textContent=e.message;else alert(e.message);}
  finally{busy=false;root().removeAttribute('aria-busy');root().querySelectorAll('button').forEach(b=>b.disabled=false);}
}
function on(id,fn){const el=document.getElementById(id);if(el)el.onclick=fn;}
function toolbar(){return `<div class="clubToolbar"><button id="clubBack" class="secondary">← До списку ігор</button><div class="actions"><button id="clubEdit" class="secondary">Редагувати</button><button id="clubDuplicate" class="secondary">Дублювати</button><button id="clubRestart" class="secondary">Почати заново</button><button id="clubDelete" class="danger">Видалити</button></div></div>`;}
function bindToolbar(){
 on('clubBack',()=>{closeClub();back();});
 on('clubEdit',async()=>{
  if(!['setup','lobby'].includes(config.stage)){
   if(!confirm('Для редагування почнемо гру заново. Гравці, відповіді та бали очистяться. Питання й покарання залишаться.'))return;
   await act('restart');if(!['setup','lobby'].includes(config.stage))return;
  }
  editor=true;render();
 });
 on('clubRestart',async()=>{if(confirm('Почати заново? Гравці, відповіді та бали очистяться. Питання й покарання залишаться.')){editor=false;await act('restart');}});
 on('clubDelete',()=>{if(confirm('Назавжди видалити «'+game.title+'»?'))act('delete');});
 on('clubDuplicate',async()=>{if(busy)return;busy=true;try{const copy=await createClubGame(game.title+' копія',game.word_config_json);await openClubGame(copy.id);}catch(e){alert(e.message)}finally{busy=false;}});
}
function render(){
 if(!game)return;
 const immersive=!editor&&['intro','punishment','question','results','finished'].includes(config.stage);
 document.body.classList.toggle('clubPlaying',immersive);
 if(editor||config.stage==='setup'){renderEditor();return;}
 if(config.stage==='lobby'){renderLobby();return;}
 if(config.stage==='intro'){root().innerHTML=`<div class="clubIntro"><h2>Раунд ${config.round+1}</h2><button id="clubSpin">Обрати покарання</button><p role="alert" class="error"></p></div>`;on('clubSpin',spin);return;}
 if(config.stage==='punishment'){renderPunishment();return;}
 if(config.stage==='finished'){renderFinal();return;}
 renderQuestion();
}
function renderEditor(){
 root().innerHTML=`${toolbar()}<section class="card"><h2>Клуб дилетантів</h2><label>Назва гри<input id="clubTitle" value="${esc(game.title)}" maxlength="200"></label><form id="clubContentForm"><h3>Питання</h3>${config.questions.map((q,i)=>`<div class="qedit"><h3>Раунд ${i+1}</h3><label>Питання<textarea name="q${i}" required>${esc(q.text)}</textarea></label>${i<5?`<label>Правильна відповідь — число<textarea name="a${i}" placeholder="Можна ввести під час раунду">${esc(q.answer)}</textarea></label>`:''}</div>`).join('')}<h3>Покарання</h3><p class="muted">На колесі видно назву. Після вибору — повний опис. Покарання випадають по черзі — від першого до шостого.</p>${config.punishments.map((p,i)=>`<div class="qedit"><label>Назва ${i+1}<input name="pt${i}" value="${esc(p.title)}" maxlength="80" required></label><label>Повний опис<textarea name="pd${i}" required>${esc(p.text)}</textarea></label></div>`).join('')}<p role="alert" class="error"></p><div class="actions stickyActions"><button type="submit">Зберегти</button>${config.stage==='lobby'?'<button type="button" id="clubCancel" class="secondary">Скасувати</button>':''}</div></form></section>`;
 bindToolbar();on('clubCancel',()=>{editor=false;render();});
 document.getElementById('clubContentForm').onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target);
  const content={questions:Array.from({length:6},(_,i)=>({text:f.get('q'+i),answer:i<5?f.get('a'+i):''})),punishments:Array.from({length:6},(_,i)=>({title:f.get('pt'+i),text:f.get('pd'+i)}))};
  editor=false;await act('save',{title:document.getElementById('clubTitle').value,content});
  if(config.stage==='setup')editor=true;
 };
}
function renderLobby(){
 root().innerHTML=`<button id="clubBack" class="secondary">← До списку ігор</button><section class="card"><h2>${esc(game.title)}</h2><form id="clubPlayerForm" class="actions"><label class="clubNameField">Ім’я гравця<input name="name" id="clubPlayerName" maxlength="80" autocomplete="off" required></label><button>Додати гравця</button></form><div class="clubPlayers">${config.players.map(p=>`<div class="clubPlayer"><h3>${esc(p.name)}</h3><button class="secondary" data-remove="${esc(p.id)}">Прибрати</button></div>`).join('')}</div><p role="alert" class="error"></p><button id="clubStart">Розпочати</button></section>`;
 bindToolbar();document.getElementById('clubPlayerForm').onsubmit=async e=>{e.preventDefault();await act('addPlayer',{name:new FormData(e.target).get('name')});document.getElementById('clubPlayerName')?.focus();};
 root().querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>act('removePlayer',{playerId:b.dataset.remove}));on('clubStart',()=>act('start'));
}
function renderPunishment(){
 const p=config.punishments.find(p=>p.id===config.selected);
 root().innerHTML=`<div class="clubCentered"><h2 class="clubPunishment">${esc(p.title)}</h2><button id="clubQuestion">Продовжити</button><p role="alert" class="error"></p></div>`;on('clubQuestion',()=>act('question'));
}
async function spin(){
 if(busy)return;
 const pool=config.punishments;
 const previouslyUsed=new Set(config.used);
 busy=true;
 try{
  const data=await request({action:'spin',gameId:game.id});game=data.game;config=JSON.parse(game.word_config_json);
  const count=pool.length*2,angle=360/count,index=pool.findIndex(p=>p.id===config.selected)*2;
  const stops=pool.flatMap((p,i)=>[`${previouslyUsed.has(p.id)?'#352b3c':'#b04fc5'} ${i*angle*2}deg ${(i*2+1)*angle}deg`,`#24132e ${(i*2+1)*angle}deg ${(i*2+2)*angle}deg`]).join(',');
  root().innerHTML=`<div class="clubWheelScreen"><div class="clubWheelWrap"><div class="clubPointer"></div><div class="clubWheel" style="background:conic-gradient(${stops})">${pool.map((p,i)=>`<div class="clubWheelLabel ${previouslyUsed.has(p.id)?'clubWheelUsed':''}" style="transform:rotate(${(i*2+.5)*angle}deg)"><span class="clubRadialTitle">${Array.from(p.title).map((letter,j,letters)=>`<b style="font-size:${Math.max(9,23-j*12/Math.max(1,letters.length-1))}px">${letter===' '?'&nbsp;':esc(letter)}</b>`).join('')}</span></div>`).join('')}</div></div><p class="muted" role="status">Обираємо покарання…</p></div>`;
  const wheel=root().querySelector('.clubWheel');wheel.getBoundingClientRect();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  wheel.style.transform=`rotate(${1800-(index+.5)*angle}deg)`;
  spinTimer=setTimeout(()=>{busy=false;spinTimer=null;render();},reduced?100:4300);
 }catch(e){busy=false;alert(e.message);render();}
}
function renderQuestion(){
 const q=config.questions[config.round],p=config.punishments.find(p=>p.id===config.selected),result=config.history.find(h=>h.round===config.round),scores=totals(config);
 root().innerHTML=`<div class="clubQuestionScreen"><div class="clubRound">Раунд ${config.round+1}</div><button id="clubToggleScores" class="secondary">${showTotalScores?'Приховати бали':'Показати бали'}</button><h2 class="clubQuestion">${esc(q.text)}</h2><p class="clubPunishmentText">${esc(p.text)}</p>${config.round<5?`<div class="clubAnswerLine">Відповідь: ${!String(q.answer??'').trim()?'<input id="clubCorrectAnswer" inputmode="decimal" placeholder="Введи правильну відповідь" aria-label="Правильна відповідь">':`<button id="clubAnswer" class="clubAnswer ${revealed?'':'clubBlurred'}" aria-label="Правильна відповідь" aria-expanded="${revealed}"><span ${revealed?'':'aria-hidden="true"'}>${esc(q.answer)}</span></button>`}</div>`:''}<form id="clubAnswersForm"><div class="clubPlayers">${config.players.map(p=>`<div class="clubPlayer ${result?.winners.includes(p.id)?'clubWinner':''}"><h3>${esc(p.name)}</h3><p class="muted clubTotalScore" ${showTotalScores?'':'hidden'}>${scores.find(s=>s.id===p.id).score} балів за всю гру</p><label>${config.round===5?'Бали за раунд':'Відповідь'}<input name="${esc(p.id)}" inputmode="decimal" autocomplete="off" required value="${result?esc(String(result.rows.find(r=>r.id===p.id).value)):''}" ${result?'readonly':''}></label>${result?`<b>+${result.points[p.id]}</b>${config.round<5?`<p class="muted">Різниця: ${esc(Number(result.rows.find(r=>r.id===p.id).distance.toPrecision(12)).toLocaleString('uk-UA'))}</p>`:''}`:''}</div>`).join('')}</div><p role="alert" class="error"></p>${result?`<div class="clubResult" role="status"><p>Покарання виконують: <strong>${result.losers.map(id=>esc(config.players.find(p=>p.id===id).name)).join(', ')}</strong></p></div><button type="button" id="clubNext">${config.round===5?'Підсумки гри':'Наступний раунд'}</button>`:'<button type="submit">Підбити підсумки раунду</button>'}</form></div>`;
 bindToolbar();on('clubToggleScores',()=>{showTotalScores=!showTotalScores;root().querySelectorAll('.clubTotalScore').forEach(el=>el.hidden=!showTotalScores);document.getElementById('clubToggleScores').textContent=showTotalScores?'Приховати бали':'Показати бали';});on('clubAnswer',()=>{revealed=!revealed;const b=document.getElementById('clubAnswer');b.classList.toggle('clubBlurred',!revealed);b.setAttribute('aria-expanded',String(revealed));b.firstElementChild.setAttribute('aria-hidden',String(!revealed));});
 document.getElementById('clubAnswersForm').onsubmit=e=>{e.preventDefault();act('score',{round:config.round,values:Object.fromEntries(new FormData(e.target)),correctAnswer:document.getElementById('clubCorrectAnswer')?.value});};on('clubNext',()=>act('next',{round:config.round}));
}
function renderFinal(){
 const scores=totals(config),best=scores[0]?.score,winners=scores.filter(p=>p.score===best);
 root().innerHTML=`<div class="clubQuestionScreen"><section class="clubFinal"><div class="winnerCup">🏆</div><h2>Гра завершена</h2><h3>${winners.map(p=>esc(p.name)).join(', ')}</h3><p>${best} балів</p><div class="clubPlayers">${scores.map((p,i)=>`<div class="clubPlayer"><h3>${i+1}. ${esc(p.name)}</h3><strong>${p.score} балів</strong></div>`).join('')}</div><button id="clubBack" class="secondary">Повернутись у лобі</button></section><p role="alert" class="error"></p></div>`;bindToolbar();
}
