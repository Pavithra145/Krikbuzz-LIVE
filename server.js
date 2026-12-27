const express=require('express'),http=require('http'),fs=require('fs'),crypto=require('crypto');
const {WebSocketServer}=require('ws');
const app=express(),server=http.createServer(app),wss=new WebSocketServer({noServer:true});
app.use(express.json());app.use(express.static('public'));
let db={users:[],balls:[],preds:[],chat:[],seq:0,runs:0,wickets:0,legal:0,innings:1,overRuns:0,batsmen:{}};
try{db={...db,...JSON.parse(fs.readFileSync('data.json'))}}catch(e){}
const save=()=>fs.writeFileSync('data.json',JSON.stringify(db));
const hash=p=>crypto.createHash('sha256').update(p).digest('hex');
const auth=(req,res,next)=>{const t=(req.headers.authorization||'').replace('Bearer ','');const u=db.users.find(x=>x.token===t);if(!u)return res.status(401).json({error:'unauthorized'});req.user=u;next()};
const pub=u=>({id:u.id,email:u.email,name:u.name,role:u.role});
app.get('/api/health',(q,r)=>r.json({status:'ok'}));
app.post('/api/auth/signup',(q,r)=>{const{email,password,name}=q.body;if(!email||!password)return r.status(400).json({error:'missing'});if(db.users.find(u=>u.email===email))return r.status(409).json({error:'exists'});const u={id:Date.now()+'',email,name:name||email,password:hash(password),role:email.startsWith('admin@')?'admin':'fan',token:crypto.randomUUID(),points:0};db.users.push(u);save();r.json({token:u.token,user:pub(u)})});
app.post('/api/auth/login',(q,r)=>{const u=db.users.find(x=>x.email===q.body.email&&x.password===hash(q.body.password||''));if(!u)return r.status(401).json({error:'invalid'});u.token=crypto.randomUUID();save();r.json({token:u.token,user:pub(u)})});
const match=()=>({id:'demo',team1:'India',team2:'Australia',runs:db.runs,wickets:db.wickets,overs:Math.floor(db.legal/6)+'.'+(db.legal%6),runRate:db.legal?(db.runs/(db.legal/6)).toFixed(2):0,innings:db.innings,seq:db.seq});
app.get('/api/matches',(q,r)=>r.json({matches:[match()]}));
app.get('/api/matches/:id',(q,r)=>r.json(match()));
app.get('/api/matches/:id/balls',(q,r)=>r.json({balls:db.balls.filter(b=>b.seq>+(q.query.since||0))}));
app.get('/api/matches/:id/leaderboard',(q,r)=>r.json({leaderboard:db.users.map(u=>({name:u.name,points:u.points||0})).sort((a,b)=>b.points-a.points)}));
app.post('/api/matches/:id/predictions',auth,(q,r)=>{const{innings,over,bucket}=q.body;if(!['0-5','6-10','11+'].includes(bucket))return r.status(400).json({error:'bucket'});if(db.preds.find(p=>p.userId===q.user.id&&p.innings===innings&&p.over===over))return r.status(409).json({error:'already predicted'});const p={userId:q.user.id,name:q.user.name,innings,over,bucket,scored:false};db.preds.push(p);save();r.json({prediction:p})});
const bad=['abuse','idiot','stupid','hate','kill','fuck','shit'];let chatTimes={};
app.post('/api/matches/:id/chat',auth,(q,r)=>{const text=String(q.body.text||'');if(bad.some(w=>text.toLowerCase().includes(w)))return r.status(422).json({error:'blocked by moderation'});const now=Date.now();chatTimes[q.user.id]=(chatTimes[q.user.id]||[]).filter(t=>now-t<10000);if(chatTimes[q.user.id].length>=5)return r.status(429).json({error:'rate limit'});chatTimes[q.user.id].push(now);const m={type:'chat',name:q.user.name,text,time:now};db.chat.push(m);broadcast(m);save();r.json(m)});
app.post('/api/matches/:id/ask',(q,r)=>{const s=q.body.question||'';let a;const top=Object.entries(db.batsmen).sort((a,b)=>b[1]-a[1])[0];if(/top scorer|most runs/i.test(s))a=top?`${top[0]} is top scorer with ${top[1]} runs.`:'No runs scored yet.';else if(/score|runs|wicket/i.test(s))a=`Score is ${db.runs}/${db.wickets} in ${match().overs} overs.`;else a='I can only answer from stored match data, and that is not available.';r.json({answer:a})});
app.post('/api/matches/:id/simulate',auth,(q,r)=>{if(q.user.role!=='admin')return r.status(403).json({error:'admin only'});nextBall();r.json({ok:true})});
function broadcast(o){const s=JSON.stringify(o);wss.clients.forEach(c=>{if(c.readyState===1)c.send(s)})}
const names=['Rohit','Gill','Kohli','Rahul','Hardik','Jadeja','Pant','Axar','Bumrah','Siraj','Kuldeep'];
const comm={0:'Dot ball, pressure builds.',1:'Single taken, strike rotates.',2:'Two runs, good running.',3:'Three runs, excellent chase.',4:'Four! Timed beautifully.',6:'Six! Launched over the rope.',W:'Wicket! Big breakthrough.'};
function nextBall(){const outs=[0,1,1,1,2,2,3,4,4,6,'W'];const o=outs[Math.floor(Math.random()*outs.length)];const over=Math.floor(db.legal/6)+1;db.seq++;db.legal++;const bat=names[Math.min(db.wickets,10)];if(o==='W')db.wickets++;else{db.runs+=o;db.overRuns+=o;db.batsmen[bat]=(db.batsmen[bat]||0)+o}
const ball={type:'ball',seq:db.seq,matchId:'demo',innings:db.innings,over,ball:((db.legal-1)%6)+1,outcome:o,runs:o==='W'?0:o,totalRuns:db.runs,wickets:db.wickets,overs:match().overs,runRate:match().runRate,batsman:bat,commentary:`${bat}: ${comm[o]} Score ${db.runs}/${db.wickets}.`};
db.balls.push(ball);if(db.balls.length>500)db.balls=db.balls.slice(-500);
if(db.legal%6===0){const b=db.overRuns<=5?'0-5':db.overRuns<=10?'6-10':'11+';const order=['0-5','6-10','11+'];db.preds.filter(p=>!p.scored&&p.innings===db.innings&&p.over===over).forEach(p=>{p.scored=true;const d=Math.abs(order.indexOf(p.bucket)-order.indexOf(b));const u=db.users.find(x=>x.id===p.userId);if(u)u.points=(u.points||0)+(d===0?10:d===1?3:0)});db.overRuns=0}
broadcast(ball);save();
if(db.wickets>=10||db.legal>=120){db.innings=db.innings===1?2:1;db.runs=0;db.wickets=0;db.legal=0;db.overRuns=0;db.batsmen={}}}
setInterval(nextBall,2500);
server.on('upgrade',(req,sock,head)=>{const u=new URL(req.url,'http://x');if(u.pathname!=='/ws')return sock.destroy();wss.handleUpgrade(req,sock,head,ws=>{const since=+(u.searchParams.get('since')||0);db.balls.filter(b=>b.seq>since).forEach(b=>ws.send(JSON.stringify(b)));ws.send(JSON.stringify({type:'chat_history',chat:db.chat.slice(-30)}))})});
server.listen(process.env.PORT||3000,()=>console.log('live'));