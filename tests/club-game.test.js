import test from 'node:test';
import assert from 'node:assert/strict';
import {createHarness} from './harness.js';
import {numberValue,roundResult,emptyClub,totals} from '../js/club-rules.js';
const content={questions:Array.from({length:6},(_,i)=>({text:'Питання '+i,answer:i===5?'':'100'})),punishments:Array.from({length:6},(_,i)=>({title:'Назва '+i,text:'Повний опис '+i}))};

test('numeric ties, decimal commas, empty answers and manual final points',()=>{
 const c=emptyClub();c.questions=structuredClone(content.questions);c.players=[{id:'a'},{id:'b'},{id:'c'}];
 const result=roundResult(c,{a:'90',b:'110',c:'180'});
 assert.deepEqual(result.winners,['a','b']);assert.deepEqual(result.losers,['c']);
 assert.throws(()=>roundResult(c,{a:'',b:'0',c:'0'}));
 assert.equal(numberValue('-2,5'),-2.5);
 c.questions[0].answer='0.2';assert.equal(roundResult(c,{a:'0.1',b:'0.3',c:'0.9'}).winners.length,2);
 c.round=5;const final=roundResult(c,{a:2,b:2,c:8});
 assert.deepEqual(final.losers,['a','b']);assert.equal(final.points.c,8);
 assert.throws(()=>roundResult(c,{a:2,b:-1,c:8}));
});

test('host-only full six-round game persists, cannot double-score, restarts and deletes',async()=>{
 const h=await createHarness();
 try{
  assert.equal((await h.call('club-game',{action:'create'},{public:true})).status,401);
  let response=await h.call('club-game',{action:'create',title:'Клуб'});
  assert.equal(response.status,200);const id=response.data.game.id;
  assert.equal((await h.call('admin-db',{clubAction:'read',gameId:id})).status,200);
  assert.equal((await h.call('admin-db',{clubAction:'read',gameId:id},{public:true})).status,401);
  const call=(action,extra={})=>h.call('club-game',{action,gameId:id,...extra});
  assert.equal((await call('save',{content})).status,200);
  await call('addPlayer',{name:'А'});await call('addPlayer',{name:'Б'});await call('addPlayer',{name:'В'});
  let game=(await call('read')).data.game,c=JSON.parse(game.word_config_json);const players=c.players;
  assert.equal((await call('start')).status,200);
  const seen=new Set();
  for(let round=0;round<6;round++){
   response=await call('spin');assert.equal(response.status,200);c=JSON.parse(response.data.game.word_config_json);
   assert.equal(c.selected,round);assert.ok(!seen.has(c.selected));seen.add(c.selected);
   assert.equal((await call('spin')).status,400);
   assert.equal((await call('question')).status,200);
   const values=Object.fromEntries(players.map((p,i)=>[p.id,round===5?[2,2,8][i]:[90,110,180][i]]));
   response=await call('score',{round,values});assert.equal(response.status,200);
   assert.equal((await call('score',{round,values})).status,400);
   response=await call('next',{round});assert.equal(response.status,200);
  }
  c=JSON.parse(response.data.game.word_config_json);assert.equal(c.stage,'finished');assert.equal(c.history.length,6);assert.equal(seen.size,6);
  assert.deepEqual(totals(c).map(p=>p.score),[8,7,7]);
  const publicGames=await h.call('game-db',{table:'games',operation:'select',columns:'*'},{public:true});
  assert.equal(publicGames.status,200);assert.ok(!publicGames.data.data.some(g=>g.id===id));
  response=await call('restart');c=JSON.parse(response.data.game.word_config_json);
  assert.equal(c.stage,'lobby');assert.equal(c.players.length,0);assert.equal(c.history.length,0);assert.equal(c.used.length,0);assert.equal(c.questions[0].text,content.questions[0].text);
  assert.equal((await call('delete')).status,200);assert.equal((await call('read')).status,404);
 }finally{await h.db.close();}
});
