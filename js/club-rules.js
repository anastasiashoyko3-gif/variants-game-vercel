export const ROUND_COUNT=6;
export function numberValue(value){
  const text=String(value??'').trim().replace(',','.');
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)||!Number.isFinite(Number(text)))throw Error('Введи число в кожне поле.');
  return Number(text);
}
export function emptyClub(){
  return {version:1,stage:'setup',round:0,players:[],questions:Array.from({length:6},()=>({text:'',answer:''})),punishments:Array.from({length:6},(_,i)=>({id:i,title:'',text:''})),used:[],history:[],selected:null};
}
export function resetClub(config){return {...emptyClub(),questions:config.questions,punishments:config.punishments};}
export function validateContent(config){
  if(config.questions?.length!==6||config.punishments?.length!==6)throw Error('Потрібно 6 питань і 6 покарань.');
  config.questions.forEach((q,i)=>{
    if(!q.text?.trim()||(i<5&&!String(q.answer??'').trim()))throw Error(`Заповни питання та відповідь раунду ${i+1}.`);
    if(i<5)numberValue(q.answer);
  });
  config.punishments.forEach((p,i)=>{if(!p.title?.trim()||!p.text?.trim())throw Error(`Заповни назву й опис покарання ${i+1}.`)});
}
export function roundResult(config,values){
  if(!config.players.length)throw Error('Додай гравців.');
  const rows=config.players.map(p=>({id:p.id,value:numberValue(values[p.id])}));
  let winners,losers;
  if(config.round===5){
    if(rows.some(p=>p.value<0||!Number.isSafeInteger(p.value)))throw Error('Бали шостого раунду мають бути цілими числами від 0.');
    const low=Math.min(...rows.map(p=>p.value));
    winners=rows.filter(p=>p.value===Math.max(...rows.map(p=>p.value))).map(p=>p.id);
    losers=rows.filter(p=>p.value===low).map(p=>p.id);
  }else{
    const answer=numberValue(config.questions[config.round].answer);
    rows.forEach(p=>{p.distance=Math.abs(p.value-answer);if(!Number.isFinite(p.distance))throw Error('Число завелике.');});
    const low=Math.min(...rows.map(p=>p.distance)),high=Math.max(...rows.map(p=>p.distance));
    const equal=(a,b)=>Math.abs(a-b)<=Number.EPSILON*Math.max(Number.MIN_VALUE,Math.abs(a),Math.abs(b))*8;
    winners=rows.filter(p=>equal(p.distance,low)).map(p=>p.id);
    losers=rows.filter(p=>equal(p.distance,high)).map(p=>p.id);
  }
  return {round:config.round,rows,winners,losers,points:Object.fromEntries(rows.map(p=>[p.id,config.round===5?p.value:winners.includes(p.id)?1:0])),punishment:config.selected};
}
export function totals(config){return config.players.map(p=>({...p,score:config.history.reduce((sum,h)=>sum+Number(h.points[p.id]||0),0)})).sort((a,b)=>b.score-a.score);}
