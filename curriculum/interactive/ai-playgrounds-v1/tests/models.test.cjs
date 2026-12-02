const test=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const M=require('../source/math.js');
const pythonBin=process.platform==='win32'?'python':'python3';
const activities=JSON.parse(execFileSync(pythonBin,[path.join(__dirname,'../source/build.py'),'--json'],{encoding:'utf8'}));
test('upper and secondary stages have three games, and both secondary stages have three experiments',()=>{
 for(const stage of ['PRIMARY_LOWER','PRIMARY_UPPER','JUNIOR','SENIOR']){
  assert.equal(activities.filter(x=>x.stage===stage&&x.purpose==='GAME').length,stage==='PRIMARY_LOWER'?0:3);
  assert.equal(activities.filter(x=>x.stage===stage&&x.purpose==='EXPERIMENT').length,['JUNIOR','SENIOR'].includes(stage)?3:0);
 }
});
test('confusion counts include equality at the threshold and undefined denominators',()=>{
 const r=M.metrics([[.5,1],[.7,0],[.1,0],[.2,1]],.5);
 assert.deepEqual(r,{tp:1,fp:1,tn:1,fn:1,accuracy:.5,precision:.5,recall:.5});
 assert.equal(M.metrics([[.1,0],[.3,1]],.9).precision,null);
 assert.equal(M.metrics([[.1,0],[.3,0]],.1).recall,null);
 const rare=activities.find(x=>x.key==='lab-imbalanced-metrics');
 const none=M.metrics(rare.scores,.95);assert.equal(none.tp,0);assert.equal(none.recall,0);assert.equal(none.accuracy,15/18);
});
test('Euclidean neighbor vote can overturn the single closest noisy label',()=>{
 const rows=activities.find(x=>x.kind==='neighbors').rounds[0];
 assert.equal(M.neighbors(rows.points,rows.query,1).label,'B');
 const three=M.neighbors(rows.points,rows.query,3);assert.equal(three.label,'A');
 assert.equal(three.sorted[0].distance,Math.abs(4.1-4));assert.deepEqual(three.votes,{B:1,A:2});
});
test('all parameter challenges have attainable targets, with no impossible threshold requirement',()=>{
 for(const a of activities.filter(x=>x.purpose==='GAME'))for(const r of a.rounds){
  if(a.kind==='threshold')assert.ok(Array.from({length:19},(_,i)=>M.metrics(r.scores,(i+1)*.05)).some(m=>m.fp<=r.maxFP&&m.fn<=r.maxFN),a.key);
  if(a.kind==='neighbors')assert.ok([1,3,5].some(k=>M.neighbors(r.points,r.query,k).label===r.target),a.key);
  if(a.kind==='recommend')assert.ok(Array.from({length:36},(_,i)=>[Math.floor(i/6),i%6]).some(([x,y])=>x+y>0&&M.recommend(a.books,x,y)[0].id===r.target),a.key);
  if(a.kind==='bits')assert.ok(Number.isInteger(r.target)&&r.target>=0&&r.target<=15);
 }
});
test('least squares and interpolation use training samples only and handle a curved true relation',()=>{
 const train=[[0,1],[1,3],[2,5]];assert.equal(M.predict(train,'linear',3),7);
 assert.equal(M.predict([[0,0],[1,1],[2,4]],'interpolate',1.5),2.25);
 const cases=activities.find(x=>x.kind==='fit').rounds;
 assert.ok(M.fit(cases[0].train,cases[0].test,'linear').test<M.fit(cases[0].train,cases[0].test,'interpolate').test);
 assert.ok(M.fit(cases[1].train,cases[1].test,'interpolate').test<1e-20);
 assert.ok(M.fit(cases[1].train,cases[1].test,'linear').test>1);
});
test('quadratic descent follows the actual derivative and reveals convergence, oscillation and divergence',()=>{
 assert.deepEqual(M.descent(0,.5,1),[{x:0,loss:9},{x:3,loss:0}]);
 assert.ok(M.descent(-3,.2,8).at(-1).loss<36);
 assert.equal(M.descent(0,1,5).at(-1).loss,9);
 assert.ok(M.descent(0,1.2,5).at(-1).loss>9);
 assert.equal(M.descent(3,1.2,12).at(-1).loss,0);
});
test('sample coverage experiment improves only its explicitly constructed held-out samples',()=>{
 const tests=[[.2,0,'圆'],[2.8,0,'圆'],[.2,1,'角'],[2.8,1,'角']];
 const sparse=[[0,0,'圆'],[3,1,'角']],diverse=[...sparse,[3,0,'圆'],[0,1,'角']];
 const count=rows=>tests.filter(([x,y,truth])=>M.neighbors(rows,[x,y],1).label===truth).length;
 assert.equal(count(sparse),2);assert.equal(count(diverse),4);
});
