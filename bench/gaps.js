'use strict';
// The duration of a callback is part of its start-to-start interval.
// The remainder includes the intentional sleep and work on other queues.
module.exports = function gaps(ticks) {
    const long = [];
    for (let i=1; i<ticks.length; i++) {
        const row = ticks[i-1], gap = ticks[i][9] - row[9];
        if (gap>50) long.push({gap,work:row[3],offset:row[9]-ticks[0][9]});
    }
    if (!long.length) return {count:0};
    long.sort((a,b)=>a.gap-b.gap);
    const n=long.length, ms=x=>Number(x.toFixed(2));
    const count = (low,high)=>long.filter(r=>r.gap>low && r.gap<=high).length;
    return {
        count:n, minMs:ms(long[0].gap), medianMs:ms((long[(n-1)>>1].gap+long[n>>1].gap)/2),
        to60:count(50,60), to75:count(60,75), to100:count(75,100),
        to150:count(100,150), to200:count(150,200), over200:count(200,Infinity),
        worst:long.slice(-3).reverse().map(r=>({
            atMs:ms(r.offset),gapMs:ms(r.gap),tickMs:ms(r.work),outsideMs:ms(r.gap-r.work)
        }))
    };
};
