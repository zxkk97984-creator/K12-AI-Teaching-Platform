/* One bounded interaction runtime for original offline teaching content. */
(async function () {
  'use strict';
  const C=window.ACTIVITY, M=window.PlaygroundMath, host=window.K12, $=id=>document.getElementById(id);
  const e=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=(v,lo,hi,defaultValue)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):defaultValue;
  const methods={linear:'线性拟合',nearest:'最近样例',interpolate:'插值曲线'};
  const glyph=(kind,color='#689bd0')=>`<span class="glyph" aria-hidden="true"><svg viewBox="0 0 64 64" fill="${color}" stroke="#293545" stroke-width="2">${kind==='circle'?'<circle cx="32" cy="32" r="22"/>':kind==='square'?'<rect x="12" y="12" width="40" height="40" rx="4"/>':kind==='triangle'?'<path d="M32 8 58 54H6Z"/>':'<path d="m32 5 8 18 20 2-15 14 5 20-18-10-18 10 5-20L4 25l20-2Z"/>'}</svg></span>`;
  const shapeNames={circle:'圆形',square:'正方形',triangle:'三角形',star:'星形'};
  const button=(text,action,selected=null,cls='')=>`<button type="button" class="${cls}" data-action="${action}"${typeof selected==='boolean'?` aria-pressed="${selected}"`:''}>${text}</button>`;
  function fresh(){return {choice:null,commands:[],tags:[],bits:[false,false,false,false],query:[],doc:null,science:3,story:1,k:1,threshold:.85,low:0,high:15,model:'linear',splits:Array(8).fill('train'),labCase:0,x:5,y:5,alpha:.2,steps:6,initial:-3,variety:false,history:[]};}
  function clean(raw){
    const d=fresh(); if(!raw||typeof raw!=='object')return d;
    ['science','story'].forEach(k=>d[k]=num(raw[k],0,5,d[k]));
    ['x','y','initial'].forEach(k=>d[k]=num(raw[k],k==='initial'?-10:0,10,d[k]));
    d.alpha=num(raw.alpha,.05,1.2,.2);d.steps=Math.round(num(raw.steps,1,12,6));d.threshold=num(raw.threshold,.05,.95,.85);
    d.k=[1,3,5].includes(raw.k)?raw.k:1;d.labCase=Math.round(num(raw.labCase,0,2,0));
    d.low=Math.round(num(raw.low,0,15,0));d.high=Math.round(num(raw.high,d.low,15,15));
    d.model=Object.hasOwn(methods,raw.model)?raw.model:'linear';d.variety=raw.variety===true;
    d.choice=typeof raw.choice==='string'&&Object.hasOwn(shapeNames,raw.choice)?raw.choice:null;
    d.commands=Array.isArray(raw.commands)?raw.commands.filter(x=>['U','D','L','R'].includes(x)).slice(0,12):[];
    d.tags=Array.isArray(raw.tags)?raw.tags.slice(0,3).map(x=>x==='round'||x==='corner'?x:null):[];
    d.bits=Array.from({length:4},(_,i)=>raw.bits?.[i]===true);
    d.query=Array.isArray(raw.query)?[...new Set(raw.query.filter(x=>Number.isInteger(x)&&x>=0&&x<9))].slice(0,9):[];
    d.doc=Number.isInteger(raw.doc)&&raw.doc>=0&&raw.doc<3?raw.doc:null;
    d.splits=Array.from({length:8},(_,i)=>raw.splits?.[i]==='test'?'test':'train');
    d.history=Array.isArray(raw.history)?raw.history.slice(-12).filter(x=>x&&typeof x==='object').map(x=>{let row=clean({...x,history:[]});delete row.history;return row;}):[];
    return d;
  }
  let context={preview:false}, state={state_version:1,content_key:C.key,scene:0,solved:[false,false,false],inputs:[fresh(),fresh(),fresh()]};
  let submitted=false, finishing=false, navigationBusy=false, feedback='', desired=0, saved=0, saveLoop=null;
  function fail(reason){$('error').textContent=reason instanceof Error?reason.message:String(reason);}
  try { if(host) context=await host.ready(); }
  catch(reason){fail(reason);return;}
  const restored=context.gameState;
  if(restored?.content_key===C.key&&restored.state_version===1){state.scene=Math.round(num(restored.scene,0,3,0));state.solved=Array.from({length:3},(_,i)=>restored.solved?.[i]===true);state.inputs=Array.from({length:3},(_,i)=>clean(restored.inputs?.[i]));}
  const contextScene=C.scenes.findIndex(s=>s.id===context.currentScene);if(contextScene>=0)state.scene=contextScene;
  const input=()=>state.inputs[C.purpose==='GAME'?Math.min(state.scene,2):0];
  const data=()=>C.purpose==='GAME'?C.rounds[Math.min(state.scene,2)]:C.kind==='fit'?C.cases[input().labCase]:C;
  const params=value=>{const snapshot=JSON.parse(JSON.stringify(value));delete snapshot.history;return snapshot;};
  const snapshot=()=>JSON.parse(JSON.stringify(state));
  async function persist(){
    if(submitted){$('save-status').textContent='本次已完成；后续查看不改变记录';return;}
    desired++;$('error').textContent='';$('retry').hidden=true;
    if(!host){saved=desired;$('save-status').textContent='独立模式：进度只保留在当前页面';return;}
    if(saveLoop)return saveLoop;
    saveLoop=(async()=>{
      while(saved<desired){const version=desired;const receipt=await host.checkpoint.save(snapshot());saved=version;
        $('save-status').textContent=receipt.persisted===false?'管理预览：没有写入学生记录':'操作已保存';}
    })();
    try {await saveLoop;} catch(reason){$('save-status').textContent='操作仍在当前页面，尚未保存';$('retry').hidden=false;fail(reason);throw reason;}
    finally{saveLoop=null;}
  }
  function changed(){void persist().catch(()=>{});}
  async function go(index){
    if(!Number.isInteger(index)||index<0||index>=C.scenes.length)throw new Error('活动环节不存在');
    if(navigationBusy||finishing)return;
    navigationBusy=true;
    try{if(host)await host.scene.enter(C.scenes[index].id);state.scene=index;feedback='';render();await persist();}
    catch(reason){fail(reason);}finally{navigationBusy=false;}
  }
  const percent=v=>v===null?'未定义':(100*v).toFixed(1)+'%';
  function matrix(rows,tau){const r=M.metrics(rows,tau);return `<div class="stats"><div class="stat"><strong>${percent(r.accuracy)}</strong><span>准确率</span></div><div class="stat"><strong>${percent(r.precision)}</strong><span>精确率</span></div><div class="stat"><strong>${percent(r.recall)}</strong><span>召回率</span></div></div><div class="table-wrap"><table><caption>混淆矩阵 · 由当前合成样例计算</caption><thead><tr><th>实际类别</th><th>预测为正</th><th>预测为负</th></tr></thead><tbody><tr><th>实际为正</th><td>TP = ${r.tp}</td><td>FN = ${r.fn}</td></tr><tr><th>实际为负</th><td>FP = ${r.fp}</td><td>TN = ${r.tn}</td></tr></tbody></table></div><div class="table-wrap"><table><thead><tr><th>样例</th><th>分数</th><th>真实标签</th><th>当前预测</th></tr></thead><tbody>${rows.map(([s,t],i)=>`<tr><td>样例 ${i+1}</td><td>${s.toFixed(2)}</td><td>${t?'正例':'负例'}</td><td>${s>=tau?'正例':'负例'}${(s>=tau)!==Boolean(t)?' · 误判':''}</td></tr>`).join('')}</tbody></table></div>`;}
  function neighborResult(d,v){const q=C.purpose==='GAME'?d.query:[v.x,v.y],r=M.neighbors(d.points,q,v.k);
    const mapX=x=>40+x*24,mapY=y=>275-y*24;
    return `<svg class="plot" viewBox="0 0 320 310" role="img" aria-label="两特征坐标图，圆点为 A 类，方点为 B 类，十字为待分类点"><path d="M40 25V275H290" stroke="#637687" fill="none"/><text x="252" y="302">特征一</text><text x="5" y="20">特征二</text><text x="26" y="294">0</text><text x="276" y="294">10</text><text x="15" y="38">10</text>${r.sorted.map(p=>`<path d="M${mapX(q[0])} ${mapY(q[1])}L${mapX(p.x)} ${mapY(p.y)}" stroke="#becad4" stroke-dasharray="4 4"/>`).join('')}${d.points.map(([x,y,l],i)=>l==='A'?`<circle cx="${mapX(x)}" cy="${mapY(y)}" r="7" fill="#2b6d9c"/><text x="${mapX(x)+9}" y="${mapY(y)+3}">${i+1}</text>`:`<rect x="${mapX(x)-6}" y="${mapY(y)-6}" width="12" height="12" fill="#ac5946"/><text x="${mapX(x)+9}" y="${mapY(y)+3}">${i+1}</text>`).join('')}<path d="M${mapX(q[0])-9} ${mapY(q[1])}h18m-9-9v18" stroke="#293545" stroke-width="3"/></svg><div class="legend"><span>A 类 · 圆点</span><span>B 类 · 方点</span></div><p class="feedback">当前判断：${r.label} 类 · A ${r.votes.A||0} 票 / B ${r.votes.B||0} 票</p><div class="table-wrap"><table><thead><tr><th>选中邻居</th><th>类别</th><th>距离</th></tr></thead><tbody>${r.sorted.map(p=>`<tr><td>${p.index+1}</td><td>${p.label}</td><td>${p.distance.toFixed(3)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function fitResult(d,v){const stats=M.fit(d.train,d.test,v.model),xs=d.train.concat(d.test).map(p=>p[0]),lo=Math.min(...xs),hi=Math.max(...xs),curve=Array.from({length:61},(_,i)=>{const x=lo+(hi-lo)*i/60;return [x,M.predict(d.train,v.model,x)];});
    const ys=d.train.concat(d.test,curve).map(p=>p[1]),yl=Math.min(0,...ys),yh=Math.max(...ys)+1,X=x=>35+(x-lo)/(hi-lo)*300,Y=y=>250-(y-yl)/(yh-yl)*220;
    return `<svg class="plot" viewBox="0 0 360 280" role="img" aria-label="训练点、验证点与当前模型预测曲线"><path d="M35 20V250H340" stroke="#637687" fill="none"/><text x="7" y="25">${yh.toFixed(1)}</text><text x="3" y="250">${yl.toFixed(1)}</text><text x="320" y="270">x</text><path d="${curve.map(([x,y],i)=>`${i?'L':'M'}${X(x).toFixed(2)} ${Y(y).toFixed(2)}`).join(' ')}" stroke="#657f69" stroke-width="2" fill="none"/>${d.train.map(([x,y])=>`<circle cx="${X(x)}" cy="${Y(y)}" r="5" fill="#2b6d9c"/>`).join('')}${d.test.map(([x,y])=>`<rect x="${X(x)-4}" y="${Y(y)-4}" width="8" height="8" fill="#ac5946"/>`).join('')}</svg><div class="legend"><span>训练样例 · 圆点</span><span>验证样例 · 方点</span></div><div class="stats"><div class="stat"><strong>${stats.train.toFixed(4)}</strong><span>训练 MSE</span></div><div class="stat"><strong>${stats.test.toFixed(4)}</strong><span>验证 MSE</span></div><div class="stat"><strong>${methods[v.model]}</strong><span>当前模型</span></div></div><p class="hint">曲线和误差按实际计算值显示；纵轴随模型结果调整。验证数据不参与拟合。</p>`;
  }
  function descentResult(v){const rows=M.descent(v.initial,v.alpha,v.steps),max=Math.max(1,...rows.map(r=>r.loss)),path=rows.map((r,i)=>`${i?'L':'M'}${40+i/v.steps*280} ${250-r.loss/max*220}`).join(' ');return `<svg class="plot" viewBox="0 0 350 280" role="img" aria-label="实际迭代次数与目标函数值曲线"><path d="M40 20V250H330" fill="none" stroke="#637687"/><path d="${path}" stroke="#2b6d9c" stroke-width="2" fill="none"/><text x="2" y="25">${max.toFixed(1)}</text><text x="12" y="254">0</text><text x="275" y="274">迭代次数</text>${rows.map((r,i)=>`<circle cx="${40+i/v.steps*280}" cy="${250-r.loss/max*220}" r="4" fill="#2b6d9c"/>`).join('')}</svg><p class="feedback">最后 x = ${rows.at(-1).x.toFixed(4)}，f(x) = ${rows.at(-1).loss.toFixed(4)}。${v.alpha<1?'当前步长处在该函数的收敛区间。':v.alpha===1?'当前步长可能在最优点两侧振荡。':'当前步长通常会发散；初值刚好为 3 时仍停在最优点。'}</p><div class="table-wrap"><table><thead><tr><th>迭代</th><th>x</th><th>f(x)</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td>${i}</td><td>${r.x.toFixed(4)}</td><td>${r.loss.toFixed(4)}</td></tr>`).join('')}</tbody></table></div>`;}
  function biasResult(v){const points=[[0,0,'圆'],[3,1,'角'],...(v.variety?[[3,0,'圆'],[0,1,'角']]:[])],tests=[[.2,0,'圆'],[2.8,0,'圆'],[.2,1,'角'],[2.8,1,'角']];let correct=0;return `<div class="card-list">${tests.map(([x,y,truth],i)=>{const prediction=M.neighbors(points,[x,y],1).label;correct+=prediction===truth?1:0;return `<div class="data-card">${glyph(y?'square':'circle',x>1?'#6f9ed0':'#e98b6f')}<p>测试卡 ${i+1} · 真值：${truth}形</p><strong>预测：${prediction}形 ${prediction===truth?'✓':'×'}</strong></div>`;}).join('')}</div><p class="feedback">独立测试卡正确 ${correct} / ${tests.length} 张。训练样例 ${points.length} 张。</p><p class="hint">特征为颜色（0 或 3）与形状（0 或 1）。本实验故意让颜色尺度较大，以观察样例偏差；训练点与测试点不同。</p>`;}
  function slider(field,label,min,max,step=1){return `<label for="control-${field}">${label}：<output id="value-${field}">${input()[field]}</output><input id="control-${field}" data-field="${field}" type="range" min="${min}" max="${max}" step="${step}" value="${input()[field]}" /></label>`;}
  function route(d,v){let pos=d.start,visited=[pos],error=null;for(const cmd of v.commands){const r=Math.floor(pos/3),c=pos%3;const next={U:[r-1,c],D:[r+1,c],L:[r,c-1],R:[r,c+1]}[cmd];if(next[0]<0||next[0]>2||next[1]<0||next[1]>2){error='指令让机器人走出地图了。';break;}const target=next[0]*3+next[1];if(d.walls.includes(target)){error='机器人碰到石头了，试着绕开。';break;}pos=target;visited.push(pos);}return {pos,visited,error};}
  function results(){const d=data(),v=input();if(C.kind==='threshold')return matrix(d.scores,v.threshold);if(C.kind==='neighbors')return neighborResult(d,v);if(C.kind==='fit')return fitResult(d,v);if(C.kind==='descent')return descentResult(v);if(C.kind==='bias')return biasResult(v);if(C.kind==='recommend')return `<ol class="rank-list">${M.recommend(C.books,v.science,v.story).map((b,i)=>`<li><strong>${i+1}. ${e(b.title)}</strong><small>${b.score} 分 · 特征 ${b.features.join(' / ')}</small></li>`).join('')}</ol><p class="hint">分数 = 科学权重 × 科学特征 + 故事权重 × 故事特征。相同分数按原始书目顺序展示。</p>`;return '';}
  function observations(){const v=input();if(!v.history.length)return '<p class="hint">还没有比较记录。改变一个设置，再点击“记录这次观察”。</p>';return `<div class="table-wrap"><table><thead><tr><th>观察</th><th>设置</th><th>由设置重新计算的结果</th></tr></thead><tbody>${v.history.map((h,i)=>{let setting='',result='';if(C.kind==='threshold'){const m=M.metrics(data().scores,h.threshold);setting='阈值 '+h.threshold;result=`FP ${m.fp} / FN ${m.fn}，准确率 ${percent(m.accuracy)}`;}if(C.kind==='neighbors'){setting=`K=${h.k}，点 (${h.x},${h.y})`;result=M.neighbors(data().points,C.purpose==='GAME'?data().query:[h.x,h.y],h.k).label+' 类';}if(C.kind==='fit'){setting=`数据 ${h.labCase+1} · ${methods[h.model]}`;const d=C.purpose==='GAME'?data():C.cases[h.labCase];result='验证 MSE '+M.fit(d.train,d.test,h.model).test.toFixed(4);}if(C.kind==='descent'){setting=`初值 ${h.initial}，α=${h.alpha}，${h.steps} 次`;result='最后损失 '+M.descent(h.initial,h.alpha,h.steps).at(-1).loss.toFixed(4);}if(C.kind==='bias'){setting=h.variety?'补充颜色样例':'单一颜色样例';result=h.variety?'4 / 4 正确':'2 / 4 正确';}return `<tr><td>${i+1}</td><td>${e(setting)}</td><td>${e(result)}</td></tr>`;}).join('')}</tbody></table></div>`;}
  function board(){const d=data(),v=input();let html='';
    if(C.kind==='pattern')html=`<div class="tokens">${d.sequence.map(x=>glyph(x)).join('')}<span class="glyph" aria-label="待补图卡">?</span></div><div class="cluster choices">${d.choices.map(x=>button(glyph(x)+shapeNames[x],'choice:'+x,v.choice===x)).join('')}</div>`;
    if(C.kind==='route'){const trace=route(d,v);html=`<div class="two-col"><div class="route-grid">${Array.from({length:9},(_,i)=>`<div class="route-cell ${d.walls.includes(i)?'wall':''} ${trace.visited.includes(i)?'visited':''}" aria-label="格子 ${i+1}${i===d.start?'，起点':''}${i===d.goal?'，信箱':''}${d.walls.includes(i)?'，障碍':''}">${i===trace.pos?'🤖':i===d.goal?'✉':d.walls.includes(i)?'▰':'·'}</div>`).join('')}</div><div><p>给机器人排好指令，再点击“检查这关”。</p><div class="cluster controls">${[['U','↑ 上'],['D','↓ 下'],['L','← 左'],['R','→ 右']].map(([cmd,label])=>button(label,'move:'+cmd)).join('')}</div><div class="command-strip" aria-label="已排指令">${v.commands.map(x=>`<span>${{U:'↑',D:'↓',L:'←',R:'→'}[x]}</span>`).join('')||'还没有指令'}</div><div class="controls">${button('撤回一步','undo')}${button('清空指令','clear')}</div><p class="hint">最多 12 条指令。路径按当前指令实际计算。</p></div></div>`;}
    if(C.kind==='labels')html=`<div class="card-list">${d.cards.map((kind,i)=>`<div class="data-card">${glyph(kind,d.colors[i])}<p>图卡 ${i+1} · ${shapeNames[kind]}</p>${button('圆圆族','tag:'+i+':round',v.tags[i]==='round')}${button('角角族','tag:'+i+':corner',v.tags[i]==='corner')}</div>`).join('')}</div>`;
    if(C.kind==='bits'){const n=v.bits.reduce((s,on,i)=>s+(on?[8,4,2,1][i]:0),0);html=`<p class="board-intro">目标数字：<strong>${d.target}</strong>。让四盏灯笼的数值相加等于它。</p><div class="cluster choices bits">${v.bits.map((on,i)=>button(`${on?'1 · 亮':'0 · 灭'}<small>位权 ${[8,4,2,1][i]}</small>`,'bit:'+i,on)).join('')}</div><p class="feedback">当前表示 ${n} = ${v.bits.map((on,i)=>on?[8,4,2,1][i]:0).join(' + ')}</p>`;}
    if(C.kind==='retrieval'){const words=C.documents.flatMap(d=>d.words),scores=C.documents.map((doc,i)=>({i,score:doc.words.filter(w=>v.query.map(id=>words[id]).includes(w)).length})).sort((a,b)=>b.score-a.score||a.i-b.i);html=`<div class="cluster">${words.map((word,i)=>button(e(word),'word:'+i,v.query.includes(i))).join('')}</div><ol class="rank-list">${scores.map(({i,score})=>`<li><div><strong>${e(C.documents[i].title)}</strong><p class="hint">${e(C.documents[i].text)}</p><small>关键词命中 ${score} 个 · 来源：本课件原创资料 ${i+1}</small></div>${button('选择这份','doc:'+i,v.doc===i)}</li>`).join('')}</ol>`;}
    if(C.kind==='search'){const values=Array.from({length:16},(_,i)=>i*2+1),mid=Math.floor((v.low+v.high)/2),probe=values[mid];html=`<p class="board-intro">目标编号：<strong>${d.target}</strong> · 数据已按编号递增排列</p><div class="tokens">${values.map((n,i)=>`<span class="badge" style="opacity:${i<v.low || i>v.high ? .3 : 1}">${n}${i===mid?' ◇':''}</span>`).join('')}</div><p class="feedback">当前中点是 ${probe}，目标 ${d.target} ${probe===d.target?'等于':probe<d.target?'大于':'小于'}它。剩余 ${v.high-v.low+1} 个候选。</p><div class="cluster">${button('保留左半边','half:left')}${button('保留右半边','half:right')}</div><p class="hint">选对范围再继续；找到目标时点击“检查这关”。</p>`;}
    if(C.kind==='recommend')html=`<div class="two-col"><div class="sliders">${slider('science','科学兴趣',0,5)}${slider('story','故事兴趣',0,5)}</div><div id="results">${results()}</div></div>`;
    if(C.kind==='threshold')html=`<div class="sliders">${slider('threshold','判为正例的阈值',.05,.95,.05)}</div><p class="hint">分数 ≥ 阈值时判为正例；分数不是校准概率。</p><div id="results">${results()}</div>`;
    if(C.kind==='neighbors')html=`<div class="two-col"><div><p class="board-intro">按欧氏距离选最近的 K 个样例，多数类别成为预测。</p><div class="cluster">${[1,3,5].map(k=>button(k+' 个邻居','k:'+k,v.k===k)).join('')}</div>${C.purpose==='EXPERIMENT'?`<div class="sliders controls">${slider('x','特征一',0,10,.5)}${slider('y','特征二',0,10,.5)}</div>`:''}</div><div id="results">${results()}</div></div>`;
    if(C.kind==='fit')html=`${C.purpose==='EXPERIMENT'?`<div class="cluster">${C.cases.map((d,i)=>button('数据 '+(i+1),'case:'+i,v.labCase===i)).join('')}</div>`:''}<div class="cluster controls model-buttons">${Object.entries(methods).map(([id,label])=>button(label,'model:'+id,v.model===id)).join('')}</div><div id="results">${results()}</div>`;
    if(C.kind==='descent')html=`<div class="two-col"><div class="sliders">${slider('initial','初值 x',-10,10,.5)}${slider('alpha','学习率 α',.05,1.2,.05)}${slider('steps','迭代次数',1,12)}</div><div id="results">${results()}</div></div>`;
    if(C.kind==='bias')html=`<p class="board-intro">起初只用“红色圆形、蓝色方形”各一个训练样例。测试卡没有参与训练。</p><div class="cluster">${button('只用两张样例','variety:off',!v.variety)}${button('补充蓝圆与红方','variety:on',v.variety)}</div><div class="controls" id="results">${results()}</div>`;
    if(C.kind==='split')html=`<div class="card-list">${v.splits.map((zone,i)=>`<div class="data-card"><span class="eyebrow">${e(d.groups[Math.floor(i/2)])}</span><strong>观测 ${i%2+1} · ${Math.floor(i/2)%2?'B':'A'} 类</strong>${button('训练区','split:'+i+':train',zone==='train')}${button('验证区','split:'+i+':test',zone==='test')}</div>`).join('')}</div><p class="hint">同来源两条观测要放在同一区。每一区都至少有两个来源，并覆盖 A、B 两类。</p>`;
    const needsObservations=C.purpose==='EXPERIMENT'||C.kind==='fit';
    return html+`<div class="controls">${needsObservations?button('记录这次观察','record'):''}${C.purpose==='GAME'?button('检查这关','check',null,'primary'):''}</div>${needsObservations?`<h3 style="margin-top:20px">我的比较记录</h3><div id="observations">${observations()}</div>`:''}<p class="feedback" role="status">${e(feedback)}</p>`;
  }
  function validGame(){const d=data(),v=input();if(C.kind==='pattern')return v.choice===d.target;if(C.kind==='labels')return d.cards.every((shape,i)=>v.tags[i]===(shape==='circle'?'round':'corner'));if(C.kind==='bits')return v.bits.reduce((s,on,i)=>s+(on?[8,4,2,1][i]:0),0)===d.target;if(C.kind==='route'){const r=route(d,v);if(r.error){feedback=r.error;return false;}return r.pos===d.goal;}
    if(C.kind==='retrieval')return v.doc===d.target&&C.documents[d.target].words.filter(word=>v.query.map(id=>C.documents.flatMap(doc=>doc.words)[id]).includes(word)).length>=2;
    if(C.kind==='recommend')return v.science+v.story>0&&M.recommend(C.books,v.science,v.story)[0].id===d.target;
    if(C.kind==='neighbors')return M.neighbors(d.points,d.query,v.k).label===d.target;
    if(C.kind==='threshold'){const r=M.metrics(d.scores,v.threshold);feedback=`现在 FP=${r.fp}，FN=${r.fn}；本关要求 FP≤${d.maxFP}、FN≤${d.maxFN}。`;return r.fp<=d.maxFP&&r.fn<=d.maxFN;}
    if(C.kind==='search')return Math.floor((v.low+v.high)/2)*2+1===d.target;
    if(C.kind==='fit'){if(new Set(v.history.map(h=>h.model)).size<2){feedback='先记录至少两种不同模型的结果，再依据验证误差作出选择。';return false;}const losses=Object.keys(methods).map(m=>M.fit(d.train,d.test,m).test);return M.fit(d.train,d.test,v.model).test<=Math.min(...losses)+1e-9;}
    if(C.kind==='split'){const groups=new Map();for(let i=0;i<8;i++){const g=Math.floor(i/2);if(groups.has(g)&&groups.get(g)!==v.splits[i]){feedback='同一个来源被分到了两区，会导致同源信息泄漏。';return false;}groups.set(g,v.splits[i]);}return ['train','test'].every(zone=>{const gs=[...groups].filter(([,z])=>z===zone).map(([g])=>g);return gs.length>=2&&gs.some(g=>g%2===0)&&gs.some(g=>g%2===1);});}return false;
  }
  function summary(){const done=state.solved.filter(Boolean).length,labCount=state.inputs[0].history.length;return `<div class="summary"><h3>${C.purpose==='GAME'?'发现徽章':'实验回顾'}</h3><p>${e(C.discovery)}</p><ul class="checks">${C.purpose==='GAME'?state.solved.map((ok,i)=>`<li>${ok?'✓':'○'} 第 ${i+1} 关${ok?'已完成':'还可以继续尝试'}</li>`).join(''):`<li>已记录 ${labCount} 次不同设置的观察，完成前至少记录两次。</li>`}</ul><div class="cluster">${C.purpose==='GAME'&&done<3?state.solved.map((ok,i)=>ok?'':button('去第 '+(i+1)+' 关','scene:'+i)).join(''):''}${button(C.purpose==='GAME'?'领取发现徽章':'确认完成实验','finish',null,'primary')}</div><p class="note">完成需要你明确点击。游戏结果只属于本活动，不是平台正式题目成绩，也不代表学习效果已验证。</p></div>`;}
  function render(){const focus=document.activeElement?.dataset.action;$('scene-title').textContent=C.scenes[state.scene].title;$('task-copy').textContent=state.scene<3?(C.purpose==='GAME'?data().hint||'改变设置，完成这关的任务。':C.scenes[state.scene].summary):'回顾自己的尝试，再明确确认完成。';$('progress').textContent=C.purpose==='GAME'?`${state.solved.filter(Boolean).length} / 3 关`:`${input().history.length} 次观察`;
    $('scenes').innerHTML=C.scenes.map((s,i)=>`<button type="button" data-action="scene:${i}" aria-current="${i===state.scene?'step':'false'}">${i+1}. ${e(s.title)}</button>`).join('');$('board').innerHTML=state.scene===3?summary():board();
    document.querySelectorAll('[data-action]').forEach(el=>el.onclick=()=>void action(el.dataset.action).catch(fail));
    document.querySelectorAll('[data-field]').forEach(el=>{el.oninput=()=>{input()[el.dataset.field]=num(el.valueAsNumber,Number(el.min),Number(el.max),Number(el.min));$('value-'+el.dataset.field).textContent=input()[el.dataset.field];$('results').innerHTML=results();};el.onchange=changed;});
    if(focus)document.querySelector(`[data-action="${focus}"]`)?.focus();
    $('board').inert=finishing; $('finish').disabled=finishing||submitted; document.querySelectorAll('[data-action=finish]').forEach(el=>el.disabled=finishing||submitted);
  }
  async function finish(){if(finishing||submitted)return;const eligible=C.purpose==='GAME'?state.solved.every(Boolean):state.inputs[0].history.length>=2;if(!eligible)throw new Error(C.purpose==='GAME'?'请先完成三关，再领取徽章。':'请先记录至少两次不同设置的观察，再完成实验。');finishing=true;$('board').inert=true;
    try{await persist();if(host)await host.complete(C.purpose==='GAME'?{score:state.solved.filter(Boolean).length,maxScore:3,content_key:C.key}:{observations:state.inputs[0].history.length,content_key:C.key});submitted=true;$('save-status').textContent=host?(context.preview?'预览已结束：未写学生完成记录':'本次活动已完成'):'本次独立体验已完成';feedback='本次探索已确认完成。';render();}
    finally{finishing=false;$('board').inert=false;$('finish').disabled=submitted;document.querySelectorAll('[data-action=finish]').forEach(el=>el.disabled=submitted);}
  }
  async function action(key){if(finishing)return;const [kind,id,extra]=key.split(':'),v=input(),d=data();feedback='';$('error').textContent='';
    if(kind==='scene')return go(Number(id));if(kind==='finish')return finish();
    if(kind==='choice')v.choice=id;
    if(kind==='move'){if(v.commands.length>=12)throw new Error('最多 12 条指令，请先撤回或清空。');v.commands.push(id);}
    if(kind==='undo')v.commands.pop();if(kind==='clear')v.commands=[];
    if(kind==='tag')v.tags[Number(id)]=extra;
    if(kind==='bit')v.bits[Number(id)]=!v.bits[Number(id)];
    if(kind==='word'){const n=Number(id);v.query=v.query.includes(n)?v.query.filter(x=>x!==n):[...v.query,n];}
    if(kind==='doc')v.doc=Number(id);if(kind==='k')v.k=Number(id);if(kind==='model')v.model=id;if(kind==='case')v.labCase=Number(id);if(kind==='variety')v.variety=id==='on';if(kind==='split')v.splits[Number(id)]=extra;
    if(kind==='half'){const mid=Math.floor((v.low+v.high)/2),probe=mid*2+1;if(probe===d.target)feedback='已经找到目标，点击“检查这关”。';else if((id==='left'&&d.target<probe)||(id==='right'&&d.target>probe)){if(id==='left')v.high=mid-1;else v.low=mid+1;}else feedback='这个范围没有目标。根据中点和目标的比较，保留另一半。';}
    if(kind==='record'){const p=params(v);if(v.history.some(h=>JSON.stringify(h)===JSON.stringify(p)))feedback='这组设置已经记录过。改变一个设置再比较。';else {v.history=[...v.history,p].slice(-12);feedback='观察已记录。改变一个设置，再比较计算结果。';}}
    if(kind==='check'){if(validGame()){state.solved[state.scene]=true;feedback='这一关完成了！'+C.discovery;}else if(!feedback)feedback='还没达到目标，看看任务提示，改变设置再试一次。';}
    render();changed();
  }
  $('retry').onclick=()=>void persist().catch(()=>{});
  $('read').onclick=()=>{if(host)void host.narration.play(C.scenes[state.scene].id+'-read').catch(fail);else $('save-status').textContent='独立模式可阅读任务文字；平台内可朗读预设讲解。';};
  $('ask').onclick=()=>{if(host)void host.askTeacher().catch(fail);else $('save-status').textContent='独立模式没有 AI 连接；平台内可使用问老师入口。';};
  $('finish').onclick=()=>void finish().catch(fail);
  $('save-status').textContent=host?(context.preview?'管理预览：操作不写学生记录':'已恢复该账号的活动进度'):'独立模式：进度只保留在当前页面';
  render();
  if(host?.workspace){
    host.workspace.onSession(value=>{const index=C.scenes.findIndex(s=>s.id===value.scene_id);if(index>=0&&index!==state.scene){state.scene=index;feedback='';render();}});
    try{const receipt=await host.workspace.register(['scene','reset','complete'],async command=>{if(command.command==='scene')await go(C.scenes.findIndex(s=>s.id===command.scene_id));else if(command.command==='complete')await finish();else if(command.command==='reset'){if(finishing)throw new Error('正在确认完成，请稍候。');state.inputs[C.purpose==='GAME'?Math.min(state.scene,2):0]=fresh();if(C.purpose==='GAME'&&state.scene<3)state.solved[state.scene]=false;feedback='当前环节已重置，其他环节保留。';render();await persist();}});if(receipt.embedded===true)document.body.classList.add('embedded');}
    catch(reason){fail(reason);}
  }
})();
