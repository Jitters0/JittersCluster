'use strict';
// node tools/bake_concept.js [--check]
// Rasterize Concept's fixed art at panel resolution. Pack only occupied
// 16x16 tiles of the static and dynamic planes, indexed by the first rows.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const assert = require('assert');
const { geometry } = require('../shared/concept');
const hud = path.resolve(__dirname,'../apps/jitters_cluster/hud');
const clamp = x => Math.min(1, Math.max(0, x));
const cov = d => clamp(0.5 - d);
function smooth(a,b,v) {
    const t = clamp((v-a)/(b-a));
    return t*t*(3-2*t);
}
function edges(points) {
    let s = 0;
    return points.slice(1).map(([x,y],i) => {
        const [a,b] = points[i], dx = x-a, dy = y-b, len = Math.hypot(dx,dy);
        const edge = {a,b,dx,dy,len,s};
        s += len;
        return edge;
    });
}
function nearest(line,x,y,flip) {
    let dist = Infinity, arc = 0, depth = 0, inside = false;
    for (const {a,b,dx,dy,len,s} of line) {
        if ((b > y) !== (b+dy > y) && x < a+dx*(y-b)/dy) inside = !inside;
        const t = clamp(((x-a)*dx+(y-b)*dy)/(len*len));
        const rx = x-a-dx*t, ry = y-b-dy*t, d = rx*rx+ry*ry;
        if (d >= dist) continue;
        dist = d;
        arc = s+t*len;
        depth = flip*(dx*ry-dy*rx)/len;
    }
    return {arc,depth,d:Math.sqrt(dist),inside};
}
function sample(points,s,k) {
    for (let i=1; i<points.length; i++) {
        const a = points[i-1], b = points[i];
        if (s <= b[0]) return a[k]+(b[k]-a[k])*clamp((s-a[0])/(b[0]-a[0]));
    }
    return points[points.length-1][k];
}
const star = edges([[0,0],[0,3.6],[0,0],[-3.2,-1.9],[0,0],[3.2,-1.9]]);
function paint(w) {
    const line = edges(w.path), mini = edges(w.mini), panel = edges(w.panel.concat([w.panel[0]]));
    const [px,py,ox,oy] = w.star, [sx,sy] = w.starOrigin;
    const wrap = (v,n) => v-Math.round(v/n)*n;
    const starDist = (x,y) => nearest(star,wrap(x-sx,px),wrap(y-sy,py),1).d;
    const [x0,x1,uy,uw] = w.underline;
    return (x,y,base,mask,i) => {
        let r=0, g=0, b=0, a=0;
        function lay(red,green,blue,alpha) {
            if (alpha <= 0) return;
            r += (red-r)*alpha;
            g += (green-g)*alpha;
            b += (blue-b)*alpha;
            a += (1-a)*alpha;
        }
        // RG stores arc length in eighths of a pixel, bit 14 selects
        // the small gauge. B=0 means glow only, otherwise B is the
        // position across the amber band. A stores strength or coverage.
        function dynamic(arc,small,t,alpha) {
            const n = Math.round(arc*8);
            assert(n >= 0 && n < 16384);
            const code = n + (small ? 16384 : 0);
            mask[i] = code >> 8;
            mask[i+1] = code & 255;
            mask[i+2] = t < 0 ? 0 : 1+Math.round(254*clamp(t));
            mask[i+3] = Math.round(255*alpha);
        }
        const {arc:s, depth:h, d} = nearest(line,x,y,w.flip);
        const side = d-Math.abs(h) <= 1.6;
        if (side && h>0) lay(.1,.26,.5,.42*Math.exp(-h/38));
        const p = nearest(panel,x,y,1), dp = p.inside ? -p.d : p.d;
        if (dp < .8) {
            const ty = clamp((y-w.y-410)/330);
            lay(.055+.02*ty,.125+.045*ty,.21+.07*ty,.86*cov(dp));
            lay(.45,.66,.94,.6*cov(p.d-.9));
            if (dp < -11) {
                const sc = cov(Math.min(starDist(x,y),starDist(x-ox,y-oy))-1);
                lay(.72,.84,1,sc*(.8+.2*ty)*(.65+.35*smooth(0,90,-dp)));
            }
        }
        const start = w.swoosh[0][0];
        if (side && s > start-30) {
            const lo = sample(w.swoosh,s,1), hi = sample(w.swoosh,s,2);
            const coverage = cov(lo-h)*cov(h-hi);
            if (coverage && s >= start-6) dynamic(s,false,(h-lo)/(hi-lo),coverage);
            else if (h >= lo-4) {
                const glow = Math.exp(-Math.max(h-hi,0)/36)*smooth(start-30,start+10,s);
                if (glow >= .5/255) dynamic(s,false,-1,glow);
            }
        }
        lay(.25,.55,.95,.22*Math.exp(-d/5));
        lay(.78,.91,1,cov(d-sample(w.lineW,s,1)*.5));
        if (h>=0) lay(.4,.64,.95,.7*cov(Math.abs(h-10)-.7));
        if (h>4.4 && h<20.6) for (const mark of w.ticks) {
            const len = mark>0 ? 15 : 8;
            lay(.95,.97,1,cov(Math.abs(s-Math.abs(mark))-(mark>0 ? 1 : .7))*
                cov(Math.abs(h-5-len*.5)-len*.5)*(mark>0 ? .95 : .45));
        }
        const m = nearest(mini,x,y,w.flip);
        if (m.d < 80) {
            const lo = sample(w.miniBand,m.arc,1), hi = sample(w.miniBand,m.arc,2);
            const coverage = cov(lo-m.depth)*cov(m.depth-hi);
            if (coverage && m.d-Math.abs(m.depth)<1.6) dynamic(m.arc,true,(m.depth-lo)/(hi-lo),coverage);
            lay(.25,.55,.95,.28*Math.exp(-m.d/6));
            lay(.8,.92,1,cov(m.d-1.7));
        }
        if (x>=x0 && x<=x1) {
            const f = smooth(x0,x0+14,x)*(1-smooth(x1-24,x1,x));
            lay(.96,.98,1,cov(Math.abs(y-uy)-uw)*(.55+.45*f));
            lay(.7,.82,.95,cov(Math.abs(y-uy-uw*2.4)-uw*.5)*.7*f);
        }
        if (a >= .5/255) {
            base[i] = Math.round(255*r/a);
            base[i+1] = Math.round(255*g/a);
            base[i+2] = Math.round(255*b/a);
            base[i+3] = Math.round(255*a);
        }
    };
}

function bake(w) {
    const pixel = paint(w);
    const width = 1024, cols = Math.ceil(w.w/16), rows = Math.ceil(w.h/16);
    const pixels = Buffer.alloc(width*2048*4);
    let next = Math.ceil(rows/16)*64;
    // Smooth tiles use one sample per 2x2 block. Never reduce the
    // resolution of a moving edge, tick, star or high-contrast contour.
    let quarter = 4, group;
    function smoothTile(tile,isMask) {
        for (let j=0; j<256; j++) {
            const i = j*4, k = (j & 238)*4;
            if (isMask) {
                if (tile[i+2] || Math.abs(tile[i+3]-tile[k+3])>6) return false;
                if (tile[i+3] && Math.abs(tile.readUInt16BE(i)-tile.readUInt16BE(k))>24) return false;
            } else {
                if (Math.abs(tile[i+3]-tile[k+3])>3) return false;
                for (let c=0; c<3; c++) if (Math.abs(tile[i+c]-tile[k+c])*tile[i+3]>765) return false;
            }
        }
        return true;
    }
    for (let y=0; y<rows; y++) for (let x=0; x<cols; x++) {
        const base = Buffer.alloc(1024), mask = Buffer.alloc(1024);
        for (let j=0; j<256; j++) {
            const u = x*16+j%16, v = y*16+(j>>4);
            if (u<w.w && v<w.h) pixel(w.x+u+.5,w.y+v+.5,base,mask,j*4);
        }
        function store(tile,offset,isMask) {
            if (!tile.some((v,i)=>i%4===3 && v)) return;
            if (smoothTile(tile,isMask)) {
                if (quarter === 4) { group = next++; quarter = 0; }
                const tx = group%64*2+quarter%2, ty = (group>>6)*2+(quarter>>1);
                quarter++;
                pixels[offset] = 128+tx;
                pixels[offset+1] = ty;
                for (let j=0; j<64; j++) {
                    const i = (j>>3)*128+j%8*8;
                    tile.copy(pixels,((ty*8+(j>>3))*width+tx*8+j%8)*4,i,i+4);
                }
                return;
            }
            const tx = next%64, ty = next>>6;
            next++;
            pixels[offset] = tx;
            pixels[offset+1] = ty;
            for (let j=0; j<16; j++) tile.copy(pixels,((ty*16+j)*width+tx*16)*4,j*64,j*64+64);
        }
        const index = (y*width+x)*4;
        store(base,index);
        store(mask,index+2,true);
    }
    const height = Math.ceil(next/64)*16;
    assert(height<=1024);
    const raw = pixels.slice(0,width*height*4);
    const file = path.join(hud,'sprites',w.id+'.json');
    if (process.argv.includes('--check')) {
        const d = JSON.parse(fs.readFileSync(file));
        assert.equal(d.geometry,geometry(w));
        assert.equal(d.w,width);
        assert.equal(d.h,height);
        assert.equal(d.sampling,'nearest');
        assert(raw.equals(zlib.inflateSync(Buffer.from(d.z,'base64'))));
    } else {
        const z = zlib.deflateSync(raw,{level:9}).toString('base64');
        fs.writeFileSync(file,JSON.stringify({geometry:geometry(w),w:width,h:height,sampling:'nearest',z})+'\n');
    }
    console.log(w.id,width,height,raw.length);
}
require(path.join(hud,'layouts/concept.json')).widgets.filter(w=>w.type==='cview').forEach(bake);
