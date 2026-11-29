import crypto from 'crypto';
import {getDb} from './_db.js';
import {isTeamAdmin} from './_team-auth.js';
import {emptyClub,resetClub,validateContent,roundResult} from '../js/club-rules.js';

export default async function handler(req,res){
  if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
  if(!isTeamAdmin(req))return res.status(401).json({error:'Потрібен вхід в адмінку'});
  try{
    const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
    const db=getDb();
    if(body.action==='create'){
      let config=emptyClub();
      if(body.source){const source=JSON.parse(body.source);config=resetClub(source);}
      const rows=await db.query("INSERT INTO games(invite_code,title,mode,word_config_json,status,phase,created_at) VALUES($1,$2,'club',$3,'active','setup',$4) RETURNING *",['CLUB'+crypto.randomBytes(8).toString('hex'),String(body.title||'Клуб дилетантів').trim().slice(0,200),JSON.stringify(config),new Date().toISOString()]);
      return res.status(200).json({game:rows[0]});
    }
    if(!Number.isSafeInteger(Number(body.gameId))||Number(body.gameId)<=0)throw Error('Некоректна гра.');
    const rows=await db.query("SELECT * FROM games WHERE id=$1 AND mode='club'",[body.gameId]);
    const game=rows[0];if(!game)return res.status(404).json({error:'Гру не знайдено'});
    let config=JSON.parse(game.word_config_json);
    if(body.action==='read')return res.status(200).json({game});
    if(body.action==='delete'){
      await db.query("DELETE FROM games WHERE id=$1 AND mode='club'",[game.id]);return res.status(200).json({ok:true});
    }
    const stage=expected=>{if(config.stage!==expected)throw Error('Етап уже змінився. Онови гру.');};
    if(body.action==='save'){
      // Content stays editable until the game starts; editing never rewrites scored rounds.
      if(!['setup','lobby'].includes(config.stage))throw Error('Для редагування спочатку почни гру заново.');
      const content=body.content;
      if(content?.questions?.length!==6||content?.punishments?.length!==6)throw Error('Потрібно 6 питань і 6 покарань.');
      config.questions=content.questions.map(q=>({text:String(q.text||'').trim().slice(0,10000),answer:String(q.answer??'').trim().slice(0,10000)}));
      config.punishments=content.punishments.map((p,i)=>({id:i,title:String(p.title||'').trim().slice(0,80),text:String(p.text||'').trim().slice(0,5000)}));
      validateContent(config);config.stage='lobby';game.title=String(body.title||game.title).trim().slice(0,200);
    }else if(body.action==='addPlayer'){
      stage('lobby');const name=String(body.name||'').trim().slice(0,80);if(!name)throw Error('Введи ім’я.');
      config.players.push({id:crypto.randomUUID(),name});
    }else if(body.action==='removePlayer'){
      stage('lobby');config.players=config.players.filter(p=>p.id!==body.playerId);
    }else if(body.action==='start'){
      stage('lobby');validateContent(config);if(!config.players.length)throw Error('Додай хоча б одного гравця.');config.stage='intro';
    }else if(body.action==='spin'){
      stage('intro');const pool=config.punishments.filter(p=>!config.used.includes(p.id));
      if(!pool.length)throw Error('Немає невикористаних покарань.');
      config.selected=pool[crypto.randomInt(pool.length)].id;config.used.push(config.selected);config.stage='punishment';
    }else if(body.action==='question'){
      stage('punishment');config.stage='question';
    }else if(body.action==='score'){
      stage('question');if(Number(body.round)!==config.round)throw Error('Раунд уже змінився.');
      if(config.round<5&&!String(config.questions[config.round].answer??'').trim()){
        const answer=String(body.correctAnswer??'').trim();
        if(!answer)throw Error('Введи правильну відповідь перед підрахунком балів.');
        config.questions[config.round].answer=answer;
      }
      const result=roundResult(config,body.values||{});config.history.push(result);config.stage='results';
    }else if(body.action==='next'){
      stage('results');if(Number(body.round)!==config.round)throw Error('Раунд уже змінився.');
      if(config.round===5)config.stage='finished';else{config.round++;config.stage='intro';config.selected=null;}
    }else if(body.action==='restart'){
      config=resetClub(config);try{validateContent(config);config.stage='lobby';}catch{}
    }else throw Error('Невідома дія.');
    // Compare-and-swap prevents duplicate points and two simultaneous wheel draws.
    const updated=await db.query("UPDATE games SET title=$1,word_config_json=$2,phase=$3,status=$4,finished_at=$5 WHERE id=$6 AND word_config_json=$7 RETURNING *",[game.title,JSON.stringify(config),config.stage,config.stage==='finished'?'finished':'active',config.stage==='finished'?new Date().toISOString():null,game.id,game.word_config_json]);
    if(!updated.length)return res.status(409).json({error:'Гру вже змінили в іншій вкладці. Відкрий її знову.'});
    return res.status(200).json({game:updated[0]});
  }catch(e){return res.status(400).json({error:e.message||'Не вдалося зберегти гру'});}
}
