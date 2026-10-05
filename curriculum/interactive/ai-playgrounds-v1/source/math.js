/* Deterministic teaching models. No network, training service or external dependencies. */
(function (root) {
  'use strict';
  const metrics = (rows, threshold) => {
    let tp = 0, fp = 0, tn = 0, fn = 0;
    rows.forEach(([score, truth]) => { if (score >= threshold) truth ? tp++ : fp++; else truth ? fn++ : tn++; });
    return { tp, fp, tn, fn, accuracy: (tp + tn) / rows.length,
      precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null };
  };
  const neighbors = (points, query, k) => {
    const sorted = points.map(([x,y,label], index) => ({x,y,label,index,distance:Math.hypot(x-query[0],y-query[1])}))
      .sort((a,b) => a.distance-b.distance || a.index-b.index).slice(0,k);
    const votes = sorted.reduce((result,p) => { result[p.label]=(result[p.label]||0)+1; return result; }, {});
    const label = Object.keys(votes).sort((a,b)=>votes[b]-votes[a] || a.localeCompare(b))[0];
    return {label, votes, sorted};
  };
  const predict = (train, method, x) => {
    if (method === 'nearest') return [...train].sort((a,b)=>Math.abs(a[0]-x)-Math.abs(b[0]-x)||a[0]-b[0])[0][1];
    if (method === 'interpolate') return train.reduce((sum, [xi,yi],i)=>sum+yi*train.reduce((product,[xj],j)=>i===j?product:product*(x-xj)/(xi-xj),1),0);
    const n=train.length, mx=train.reduce((s,p)=>s+p[0],0)/n, my=train.reduce((s,p)=>s+p[1],0)/n;
    const denominator=train.reduce((s,p)=>s+(p[0]-mx)**2,0);
    const slope=denominator?train.reduce((s,p)=>s+(p[0]-mx)*(p[1]-my),0)/denominator:0;
    return my+slope*(x-mx);
  };
  const fit = (train,test,method) => ({train:train.reduce((s,[x,y])=>s+(predict(train,method,x)-y)**2,0)/train.length,
    test:test.reduce((s,[x,y])=>s+(predict(train,method,x)-y)**2,0)/test.length});
  const descent = (initial,alpha,steps) => {
    const rows=[{x:initial,loss:(initial-3)**2}];
    for(let i=0;i<steps;i++){const x=rows.at(-1).x-alpha*2*(rows.at(-1).x-3);rows.push({x,loss:(x-3)**2});}
    return rows;
  };
  const recommend = (books,a,b) => books.map((book,id)=>({...book,id,score:book.features[0]*a+book.features[1]*b})).sort((a,b)=>b.score-a.score||a.id-b.id);
  const api={metrics,neighbors,predict,fit,descent,recommend};
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.PlaygroundMath=Object.freeze(api);
})(typeof window==='object'?window:this);
