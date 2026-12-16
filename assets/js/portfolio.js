(()=>{
'use strict';
const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const { sin, cos, sqrt, hypot, exp, pow, PI, min, max, abs, floor } = Math, TAU=2*PI;
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=(x,l=0,h=1)=>max(l,min(x,h));
const smooth=x=>(x=clamp(x),x*x*(3-2*x));
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
const sub=(a,b)=>add(a,b,-1);
const scale=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const norm=p=>scale(p,1/(hypot(...p)||1));
const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
function turn([x,y,z],a=0,b=0,c=0){
  [x,z]=[x*cos(a)+z*sin(a),-x*sin(a)+z*cos(a)];
  [y,z]=[y*cos(b)-z*sin(b),y*sin(b)+z*cos(b)];
  return [x*cos(c)-y*sin(c),x*sin(c)+y*cos(c),z];
}
let seed=42;
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const noise=()=>rand()+rand()+rand()-1.5;
function spline(arr,t){
  const m=arr.length-1, i=clamp(floor(t),0,m-1),v=clamp(t-i);
  const a=arr[max(i-1,0)],b=arr[i],c=arr[i+1],d=arr[min(m,i+2)];
  return b.map((n,j)=>n+.5*v*(c[j]-a[j]+v*(2*a[j]-5*n+4*c[j]-d[j]+v*(3*(n-c[j])+d[j]-a[j]))));
}
const N=21200,STRIDE=6;
// The project figures share the ALGD palette. Negative values sample the
// coral-to-indigo ramp. Zero selects the foreground for paths and tracers.
const pigment=y=>-clamp(.51-y*.63,.01,1);
function build(draw){
  const points=new Float32Array(N*STRIDE),wires=[],traces=[];
  let offset=0;
  function dot(p,opacity=.8,size=1,hue=pigment(p[1])){
    points.set([...p,opacity,size,hue],offset);
    offset+=STRIDE;
  }
  function line(p,q,opacity=.20,hue){
    wires.push(...p,opacity,1,hue??pigment(p[1]),...q,opacity,1,hue??pigment(q[1]));
  }
  function path(at,n,opacity=.22,hue){
    let prev=at(0);
    for(let i=1;i<=n;i++){
      const p=at(i/n);
      line(prev,p,opacity,hue);
      prev=p;
    }
  }
  // Store the guides once. Each animated point interpolates along its own
  // samples, so a pause, a drag and a section change preserve the same path.
  function trace(at,n,{phase=.2,rate=.13,loop=false,alpha=.68,size=7.5}={}){
    const samples=Array.from({length:n+1},(_,i)=>at(i/n));
    for(let i=0;i<n;i++){
      line(samples[i],samples[i+1],alpha,0);
      dot(samples[i],alpha*.82,1.66,0);
    }
    traces.push({samples,n,phase,rate,loop,size});
  }
  draw({dot,line,path,trace});
  if(offset+traces.length*12>points.length)throw Error('Scene exceeds particle budget');
  function update(t){
    let k=offset;
    for(const {samples,n,phase,rate,loop,size} of traces){
      const u=(t*rate+phase)%1;
      const v=u*n,j=floor(v);
      const a=samples[j],b=samples[j+1];
      const fade=loop?1:smooth(u*12)*smooth((1-u)*12);
      for(let i=0;i<3;i++)points[k+i]=points[k+6+i]=mix(a[i],b[i],v-j);
      points[k+3]=.15*fade;points[k+4]=size*2.84;
      points[k+9]=fade;points[k+10]=size;
      k+=12;
    }
  }
  update(0);
  return {points,lines:new Float32Array(wires),update};
}
// A Gaussian transported by a time-dependent rotation, scaling and shear.
// The time slices use a curved embedding so their local geometry is visible.
function probabilityFlow(){
  const points=new Float32Array(N*STRIDE);
  const color=t=>-mix(.99,.066,t);
  let cursor=0,wires=[],wireCursor=0;
  function dot(p,opacity,size,hue=0){
    points.set([...p,opacity,size,hue],cursor);
    cursor+=STRIDE;
  }
  function vertex(p,opacity,hue){
    wires[wireCursor++]=p[0];wires[wireCursor++]=p[1];wires[wireCursor++]=p[2];
    wires[wireCursor++]=opacity;wires[wireCursor++]=1;wires[wireCursor++]=hue;
  }
  function line(fn,count,opacity,tint=0){
    let a=fn(0);
    for(let i=1;i<=count;i++){
      const b=fn(i/count);
      const hue=typeof tint==='function'?tint((i-.5)/count):tint;
      vertex(a,opacity,hue);
      vertex(b,opacity,hue);
      a=b;
    }
  }
  function sliceAt(t){
    const b=smooth(t),s=sin(PI*t),warp=s**5;
    const sx=.146-.067*s+.071*b,sy=.155-.046*b-.046*s;
    const tilt=-.45+.15*b,c=cos(tilt),k=sin(tilt);
    const cx=.31*(2*t-1)+.166*sin(TAU*t)-.042;
    return (u,v)=>{
      // In the distribution plane the determinant sx * sy is positive
      // and constant across the plane. Source circles stay density contours.
      const x=sx*u, y=sy*v-.285*b**3*sin(1.47*u-.25);
      const height=warp*(.079*cos(1.19*u)+.008*u*v);
      const d=-.57*y+height;
      return [cx+c*x-k*d,.539*(2*t-1)+k*x+c*d,.53*(t-.5)+.825*y+.48*height];
    };
  }
  function transport(t,u,v){
    const angle=2*smooth(t),c=cos(angle),s=sin(angle);
    return sliceAt(t)(u*c-v*s,u*s+v*c);
  }
  // Seed locally so the other sculptures and the dissolve keep their own seeds.
  let state=45789;
  const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  for(let i=0;i<1400;i++){
    // Inverse Rayleigh CDF. Omit the outer tails for framing.
    const a=TAU*random(),r=sqrt(-2*Math.log(1-.966*random()));
    const u=r*cos(a),v=r*sin(a);
    const alpha=.22+.46*random(),width=.78+.76*random(),ink=random()<.58;
    for(const t of [0,1])dot(transport(t,u,v),alpha,width,ink ? color(t) : 0);
  }
  for(const t of [0,1]){
    for(const r of [.73,1.12,1.49,1.86,2.22,2.59]){
      line(q=>transport(t,r*cos(q*TAU),r*sin(q*TAU)),112,r===2.59 ? .53 : .4,r===1.86?color(t):0);
    }
  }

  // Sample the streamlines once. Particles and their tails use the exact
  // same polylines as the printed lines, including at the two endpoints.
  const paths=[],steps=96,total=68,golden=PI*(3-sqrt(5));
  let highlighted=0;
  for(let i=0;i<total;i++){
    const a=golden*i,r=.45+1.94*sqrt((i+.5)/total);
    const u=r*cos(a),v=r*sin(a),lit=i===17||i===29||i===53;
    const samples=Array.from({length:steps+1},(_,j)=>transport(j/steps,u,v));
    // Keep the full wire pattern, with just a few particles moving through it.
    if(lit||i%3===0){
      const phase=lit ? .125+.308*highlighted++ : random();
      paths.push({samples,lit,phase});
    }
    line(t=>samples[Math.round(t*steps)],steps,lit ? .97 : .151,lit?color:0);
    for(let j=3;j<steps;j+=3){
      dot(samples[j],lit ? .77 : .093,lit?1.72:.91,lit?color(j/steps):0);
    }
  }

  const pathLength=wireCursor,pathEnd=cursor;
  let section=-1,markers=0;
  function setSection(t){
    section=t;
    cursor=pathEnd;
    wireCursor=pathLength;
    const map=sliceAt(t),spread=sin(PI*t)**4;
    const rx=2.12+1.21*spread,ry=1.76+.7*spread;
    for(let i=0;i<=22;i++){
      const f=i/11-1,alpha=i%22===0 ? .45 : .204;
      line(q=>map(f*rx,(2*q-1)*ry),12,alpha);
      line(q=>map((2*q-1)*rx,f*ry),64,alpha);
    }
    // For N(mu,I) indexed by the transported location F(mu), the Fisher
    // metric is J^(-T) J^(-1). Map equal circles through J in the tangent
    // plane. The image of the straight segment joining their centers is a geodesic.
    const guide=x=>ry*(.562-.129*x);
    line(q=>map(rx*(2*q-1),guide(2*q-1)),96,.91,-.32);
    for(const f of [-.60,0,.60]){
      const u=rx*f,v=guide(f),p=map(u,v),h=.001;
      const du=scale(sub(map(u+h,v),map(u-h,v)),.5/h);
      const dv=scale(sub(map(u,v+h),map(u,v-h)),.5/h);
      const radius=.46+.20*spread;
      const tangent=(x,y)=>add(add(p,du,x),dv,y);
      line(q=>tangent(radius*cos(q*TAU),radius*sin(q*TAU)),64,.97,-.26);
      dot(p,.98,5,-.24);
    }
    markers=cursor;
  }
  function update(seconds){
    // Ease through the middle of the flow, clear of the two end distributions.
    const t=.48+.15*sin(TAU*seconds/14);
    const changed=section!==t;
    if(changed)setSection(t);
    cursor=markers;
    for(const {samples,lit,phase} of paths){
      const q=(seconds*(lit ? .104 : .087)+phase)%1;
      const fade=smooth(q*10)*smooth((1-q)*10);
      const j=floor(q*steps),p=blend(samples[j],samples[j+1],q*steps-j);
      if(!lit){
        dot(p,.63*fade,2.37);
        continue;
      }
      const ink=color(q);
      dot(p,.14*fade,21,ink);
      dot(p,fade,7.7,ink);
      for(let i=1;i<=13;i++){
        const w=max(0,q-.0038*i)*steps,k=floor(w);
        dot(blend(samples[k],samples[k+1],w-k),fade*(1-i/14)*.76,3.35-i*.13,ink);
      }
    }
    return changed;
  }
  update(0);
  // The mesh has a fixed vertex count. Rewrite just its section on each frame.
  wires=new Float32Array(wires);
  return {points,lines:wires,update};
}
function arm({dot,line,path,trace}){
  const project=p=>scale(turn(p,-.28,.24,-.012),.945);
  function lathe(a,b,profile,n=35,m=32,band=false){
    const axis=norm(sub(b,a)),ex=norm(cross(axis,abs(axis[2])<.88?[0,0,1]:[0,1,0])),ey=cross(ex,axis);
    function pt(t,u){
      const p=blend(a,b,t);
      const r=spline(profile,(profile.length-1)*t)[0];
      return project(add(add(p,ex,cos(u)*r),ey,sin(u)*r));
    }
    for(let i=0;i<n;i++){
      const t=i/(n-1),rim=i===0||i===n-1;
      for(let j=0;j<m;j++){
        const u=j*TAU/m;
        const p=pt(t,u);
        dot(p,rim||band ? .88 : .44+.22*cos(u*2),rim ? 1.52 : 1.23);
      }
      if(rim||i%6===0)path(u=>pt(t,u*TAU),32,rim||band ? .54 : .245);
    }
    for(let j=0;j<12;j++) path(t=>pt(t,j*TAU/12),13,.26);
  }
  function pivot(c,r){
    const front=z=>add(c,[0,0,z*r]);
    lathe(front(-.9),front(.9),[[r*.8],[r],[r],[r*.82]],24,36);
    lathe(front(.91),front(.98),[[r*.76],[r*.7]],5,41);
    for(let j=1;j<8;j++)path(t=>project(add(front(1),[r*j*.09*sin(TAU*t),r*j*.09*cos(TAU*t),0])),38,j===4 ? .97 : .33);
    dot(project(front(1.015)),1,4);
  }
  function block(c,x,y,z,tilt=0,detail=12){
    const corners=[];
    for(let i=0;i<8;i++)corners.push(project(add(c,turn([(i&1?1:-1)*x,(i&2?1:-1)*y,(i&4?1:-1)*z],0,0,tilt))));
    for(let i=0;i<8;i++)for(let k of [1,2,4])if(!(i&k)){
      const a=corners[i],b=corners[i+k];
      line(a,b,.84);
      const n=k===2?detail*2:detail;
      for(let j=0;j<n;j++)dot(blend(a,b,j/n),.83,1.26);
    }
    for(let [i,j,k] of [[0,2,4],[4,5,6],[2,6,3]]){
      const a=corners[i],b=sub(corners[j],a),d=sub(corners[k],a);
      for(let t=0;t<detail;t++)for(let u=0;u<detail;u++)
        dot(add(add(a,b,t/detail),d,u/detail),.51,1.17);
    }
  }
  const foot=[.41,-.72,0],hip=[.41,-.39,0],elbow=[.59,.27,0],joint=[.12,.61,0],tip=[-.405,.39,0];
  lathe(foot,hip,[[.282],[.281],[.211],[.183],[.167]],26,55);
  const axis=[0,1,0];
  lathe(add(foot,axis,.035),add(foot,axis,.068),[[.286],[.286]],4,68,true);
  lathe(hip,elbow,[[.151],[.175],[.15],[.135],[.134],[.145]],65,42);
  lathe(elbow,joint,[[.145],[.147],[.118],[.115],[.134]],54,43);
  lathe(joint,tip,[[.128],[.128],[.094],[.088],[.108]],54,40);
  pivot(hip,.18);pivot(elbow,.155);pivot(joint,.149);pivot(tip,.113);
  lathe(tip,[-.405,.145,0],[[.082],[.085],[.111],[.098]],26,30);
  lathe([-.405,.208,0],[-.405,.182,0],[[.114],[.114]],5,43,true);
  block([-.405,.103,0],.166,.041,.075);
  for(let sign of [-1,1]){
    block([-.405+sign*.136,-.011,0],.023,.085,.048,.07*sign);
    block([-.405+sign*.124,-.111,0],.026,.055,.044,-.34*sign);
    block([-.405+sign*.107,-.167,0],.015,.037,.048,0,6);
  }
  block([-.405,-.196,0],.088,.088,.088,0,18);
  // Three possible approaches to the target, all meeting at the gripper.
  for(let i=0;i<3;i++){
    const reach=t=>{
      const u=1-t;
      return project([-.405-(.345-.126*i)*u,-.29-.37*u+.13*sin(PI*u),u*(.435-.515*i)]);
    };
    trace(reach,76,{phase:.11+.24*i,rate:.153,size:i===1?7.5:5.7,alpha:i===1?.83:.48});
  }
  for(let k=0;k<6;k++){
    const r=.287+k*.043;
    for(let i=0;i<150;i++){
      const t=i*TAU/150;
      dot(project([.41+r*sin(t),-.731,r*cos(t)]),.48-k*.072,1.25);
    }
  }
}

function knot({dot,path,trace}){
  // Parallel action paths wrap around a common closed curve.
  function center(t){
    const r=.557+.212*cos(3*t);
    return turn([r*cos(2*t),r*sin(2*t),.332*sin(3*t)],.22,-.31,-.32);
  }
  function strand(t,s){
    const p=center(t),tangent=norm(sub(center(t+.002),center(t-.002)));
    const a=norm(cross([0,0,1],tangent)),b=cross(a,tangent);
    const r=.114+.017*cos(4*s);
    return add(add(p,a,r*cos(s+2*t)),b,r*sin(s+2*t));
  }
  const count=420;
  for(let j=0;j<42;j++){
    const s=j*TAU/42;
    if(j%3===0)path(t=>strand(t*TAU,s),count,.355);
    for(let i=0;i<count;i++){
      const p=strand((i+j%2*.45)*TAU/count,s);
      dot(p,.39+.10*cos(2*s),1.21);
    }
  }
  for(let i=0;i<92;i++)path(s=>strand(i*TAU/92,s*TAU),34,.24);
  for(let i=0;i<2;i++)trace(t=>strand(t*TAU,i*PI),438,
    {phase:i===0?.23:.68,rate:.066,loop:true,alpha:i===0?.76:.51,size:i?6.2:8});
}

function surface({dot,path,trace}){
  // Local deformations on a two-dimensional sheet, with a few transported
  // samples drawn in ink. This is an illustration of a map, not a loss plot.
  function point(x,z){
    const y=.54*exp(-3.3*((x+.41)**2+(z+.07)**2))-.61*exp(-4*((x-.49)**2+(z-.1)**2))+.17*sin(4*z-2*x);
    return scale(turn([x*.772,y,z*.675],-.57,.66,.23),.89);
  }
  const row=132;
  for(let i=0;i<=row;i++){
    const v=i/row*2-1;
    if(i%6===0){
      path(t=>point(2*t-1,v),76,.33);
      path(t=>point(v,2*t-1),76,.33);
    }
    for(let j=0;j<=row;j++){
      const p=point(j*2/row-1,v);
      dot(p,.52+.18*abs(p[1]),1.31,pigment(p[1]*1.15));
    }
  }
  for(const s of [-1,1]){
    const x=.45*s,z=.07*s;
    for(let i=1;i<=4;i++){
      const r=.092*i;
      path(t=>point(x+r*cos(t*TAU),z+.65*r*sin(t*TAU)),80,.66);
    }
  }
  for(let i=0;i<3;i++){
    const start=-.81+.61*i;
    const move=t=>point(start+.44*t,.64-.4*i-.58*t+.12*sin(t*PI));
    trace(move,76,{phase:.18+.275*i,rate:.17,alpha:.78});
    dot(move(0),.77,3.8,0);
  }
}
// Relative energy digitized from the two contour panels of ALGD, Figure 1.
// Each 48 x 48 field uses its own color bar. Paths show illustrative descent,
// not recorded rollouts. Source: https://arxiv.org/html/2602.02924v2#S3.F1
function landscape(){
  const fields=["2NjY0MSysLrBwb+woIB9fYGOjoV9cnJ+kKCgoJB/fYCQn6CgmZGUr8HN2Nva2Nri2NjRyLywr7W/wbyvkH55fYGNjYJ3cXF9kJadlJB9eH6QnKCdmZGSpbzN2Nva2Nje0dDEsKSirK+2ta+Qf3JyfYOKh31xb21ygY6QkH5vaGx0j5OZmZaTnbDB0Nrd2tTRxMSwoJ2gqK2vpZB9cW9xfYSHgX1vaGZveoCBfnFjXV1mfYeSmZmXnaCwwtDb2tjRvLCfnpyfoqShkH1xaG5xfYKEfnJsZWJmcXR1cmVZUE9Zb32QmJ2gnZ+jsMTQ2NjTrKCcnJ2fn5yQd2hiYmhxfYGBfW9jYF1iaG9vZl9SREFNWm+BlqCioqKirLDCzdHRoqKgoJ+dkIV1Y1lZXGZxen19cWlgXFpdYmJjYFNGQD1AUmNxkKKnrKqjoqSwvMTNq6qioJ+TgnJjVVJTXGZxdHp0b2VcWVVZXGBcVU9CODU4RldxiaCqra6so6KirrW/sbCsopOBb2NTT01QXGZucXFvaGBWU1NTU1NTT0RBNC8yQEtjfZCqr7CwraKgnaCluLKsoIFxX1NNRk1QXGNobmlkYFVQUE9PT1BNSUE4MiwuNENZcZCgr7CwsKqglJCQuLCjkHFgU01GR09SWl9iYmBcU1BOTU1NTU1JREA1MSwsMkBOY32QpbCwsK2jnY6Lr6WQdWZZUE9NT1BVVlpZWVVTT0xBQUFBQUNBQDs1MS4uMjtJWXCBkKOtra2ooJOPoJB9b2JZU1NTU1VVVVNTUU1BQEBAQEBBQUE+Pjo3MS8xNDhDU19xgZCfpaWjoJ+dgX5yb2ViYF9dWlVVUE9NQTs4Nzc3Nzo9PT09Ozo4NzM1Nz5DTVNgcYCIkJ2goJ+ffn1ycW9tZWNgXVVQTUlANjU1NTU1NTU4Ojo6Ojo6ODg3PUBETFJcZnF3gZCQnJ2fgIB9fXpycW5lYFVOQTU1LionJycsLjI1Nzg6Oj09Pj4+QEFGS1BVXWNocXd9gpCSioeEgn59cm9mXFFJNTQqJSIhISIkJS4xNTg7PT4+QEFCRERHTU9TVlxgY2hvcoCBjIuHhH59cW5iV1JBNCokGBUVFRYfJCUuNDg9PkBBQ0RGRklNT09VVlpcYGNob3J9i4eBfn1yb2VaUEk1LyQZEg8JDRIVHCQqNDc9PkFHR0dJSUxPT1BVVlxdYGVpcHJ9fX19cnBsZmBVUEE1KiQVEAYDBgcSFiInNDc+QURHSUlMSkpPT1JVWV1gZmxxd4CCaGhoY2NjYFxVUEE1KiEVBwMAAAQNFRwlLzdBQURJSUpMSkpMT09SVl1iaG99gpCRYGBdYGBiYFxVUEA1KiIVBwEAAAEHExglLjdAQUZJSUlJR0dHSE1PU1phaHJ9hZCgWlpcYGBjY2BaU0M9LyQZDwMAAAAHEBYlLjVAQUdHSUdHREFAQURGT1NZY3F9hZOiX2BjaG5vb25lX09CNSoiEwYAAAEHEBglLjVAQURHRkRBQT49PUBBRE1SWWVxgJCYb29xcnZ4d3JvaFNNPi8lFg8EAQMHEhglLjU9QEFDQUE+Ojc1NDQ1OUFEUllmcYCPfX19foGBgH1ycVpTQTUsHhMNBwkQExwlLjQ4PUBAQD03NTMvLi4vNDdBRFJdaHKAfX1+gYKEgX59cWBZSTgyJRYTEhMTFiIlLjI1ODo6NzUyLi4qKisuMTdAQ1BZZnJ+fX19foGCgX54cWBZTUA1KCIWFRUWHyQlLjE1NTY1NTEuLCwoKCwuND1BSVNfb3qBb3Fxcn19eHRxbl9VTUE2MiclIiIkJCUqLi4yMjIyLi4qKCgoLTI0QEFLV2JsfYGQaGhoaWtvb25lY1lQRkE6NS8sJycoKC4uLi4uLi4sKCUlJSwxNDhDS1lfY3J9hZCcbGllYmBgX19ZVVJJQ0E9ODU1NTU1NTIxLi4sKCUkIiIkJTA0P0VSX2ZvfX6LkJSffXJvYl9ZU1BPSUNBQT47Ozo7P0A+OTc1Mi4oJSIiHyIiLjQ+TVdjb3t+hIuOkJGTkJB9bmJZUE1EQT44Ojo7PUFDQ0NBQUE4NC4lIiEbHCEiNDhHWWNxgISHjY2Ojo6Kop+QfW9fU01BPTc0NDg7QERNT1BQTURBNTIlIhkWGSEyN0FSY29+hYuOjYuEgH5+oqKTjn1oWVJDPTQyMjQ7QkZQU1NTUU1EOzIlIhYWGCY0QElZbH2Bi46OjYWBfX19oqCakIFyZ1lNQTUyMjQ4QU1TWV9gWlNJQDIlIRYWGig1RFNjcoCHjI2Kh4SBfYCAoJ2RkIJ9b2VZREA3NTc+QU9ZX2NjYllQQTUlIRYYJC84UFlsdIGHiIiIh4eIjpCdk5GPh4B9dG9iWktBPj1BRFFbY25vbmJZSTUoIiEkJjVBV2Bve36EiIiIjpOdoKirk5CHgH13c3JuY1lPQ0FESVNgaHFycWlaTTwuJSQlLzxNWWVvdH6Bio6Rn6yvsLCvpaCOfXRycnJxb2ZaU01NT1Nfb3R1dG9gUEA0LicwNUFTX2Vvcn2BjpOisLa8u7OvuLCRgXRxb3FycXFsYldSU1Vgb3R9fXJoWUM3NTU1QVJZY2hvcn2BkaWwvMG/vLKvwb+vkH1yb3F0d3pyb2NcVllgb3R9fXhuWU1BOzhBTVlfZmhscX2CnbC9wsTBu6+sx8K4r5B9cnJ1fX6AfXBmX11gbXV+gH1yYFBEQURQWWFmaGlsb32QrL7CyMXBs62swcG/uK6QgH19gISHgn1yZmBiaXKBgoF9allRUFNfaG9vbGlscYGjscHEyMG7s7bBvLy8vbuwoJCAgo6QkI6AcWZjbHGBhYZ+b2NaWmNvd3pycW5vdJCvvMHCwby7wc3QsrO8v8LBsKWQkJCRl5GQfW5mbHKBiI2EfW1oaHF+gYB9cnFygaOwvL/Au7u/0N3ks7K1wcrNxMGwnZSan6CajXJpbHKCj5CQgHVyd4GQk5CCfXp+kK24u7y5uMHQ4fL7wby1wM3Qzc24paCfoKCgkH1vbnKEkJGQhX59gJCdoJGOfn2CobC5ubiztcTa7Pr/","w7qxoZeKfXt4dG1rYF1ZUU5OTEtLRkBBQ0lGR0NCQ0xOWV1eaW59ipmmtsPS3+//ubanmYx/enlxbmtlXlhPUE5OTEtDPz4/QT9AQUFBQUlMVFleZWp6f5WhsbvL2uP0saeZint2bWpoY15bU0xLSUlEQT4+OjY2OTw8PDYyNDw/S05VW15qeoeMobG7ydrioZmKem5qYF5dWVBMQj8/Pz4+PjkxMC4tLy8vLy8tLS8xPkFMUVtea3t/lKazu8rSjYx7a2hdXVhQTEo/PDk5OTk0MS8tKicnJykpJyIgICAqMTw/S1BZXmt4h5ans7vDg3tuaF1ZTk5LQToyLy8vLy8tLSkkIiAgICAgHx8fHx8gJy88QUtRXWJreoiZp7O4enZpXVhOS0M+Mi8tLCwsLCwqIiAdHR0dHR0dHBoVFRUcICMxPEFMUV1hbXuImqesdG1jXVBLQT4yLywmJCQlJiIiIB0dHBgYGBgXFRMSEhITHiAsMj5LT1leaG57jJyha2teWE1BPjEsIiAgICAgICAdHRoWExMTEhISEhAPDw8QEx8gLzY/S1BZXmhwe4yNa2ZdTkM8MSoiIB0dHRwcHBwZFRMSEA8PDw8PDw0LCwsPEBQfIjA8QUxOWV5qcHuHZmFYSz4xKiIfHRwcGhoZExMTEhAPDw8PDw8NCwsLCwsLDxIcICoxPkNLUFtga3R7XVtOPzYtIiAdGhcXFBMTEhEPDw8LCwsLCwsLCwsLCgoLCw8VHSAtMz5BTFFdYW1wWVNJPi8rIh8cGBUTExAQEA8LCwsLCwsLCwsLCggGBggLCw0SGB8iLzU+Q05WXmhrTEs/Ny0pIh8dGBUSEA8PCwoICgoIBwgKCggGBgYGBgYLCwsPEhwgJS8xPkZOWWBqS0k+Mi0pIh8dFxMQDw0KCAYGBgYGBgYGCAYGBgYIBgYKCwsPEhcdICovOT9LUV5hS0Q+Mi0qIh8cExIPDQgIBgUDAwMGBgYGBggGBgYICAoKCwsPEBMcHSIoLzlBTFZdREM+Mi0qIh0cEw8PCAYGAwMDAwMDAwYGBgYGBgYLCwsLCwsPEBMVHB8iKzE6QU5RSUM8Mi8nIB0XEg8MBgUDAwMAAAMDAwMGBgYGCAsLCwsLCwsPDxITGh0gIiwxPktOQ0E8MS0iHx0TEA8KBgMDAAAAAAADAwMFBgYGCwsLCwsLCwsPDxITFxwdIiovPEFNPz41LSkgHRoTEA0IBQMDAAAAAAAAAwMDBgYICwsLCwsLCwsPDw8TFR0dICkvPEFJPDkxLCMgHRUSEAsGBQMDAAAAAAAAAAMDBgYKCwsLCwsLCwsMDw8SExodICgvPENQOTcuLCMfHRUTEAoIBgMDAAAAAAAAAAMDBgYKCwsLCwsLCwsLDQ8QExgdICcvOkNQOTItKiMfHRcTEAsKBgMDAAAAAAAAAAMDBgYKCwsLCwsLCwsLCw0PEhQcHyIvNkFMOTQvLCQgHBoTEgsLCAMDAAAAAAAAAAMDBgYKCwsLCwsLCwsLCwsNEBMXHiItMj9LPDkyLSkiHRwUEw8LCwYDAwAAAAAAAAMDBgYICwsLCwsLCggICgsLDxITHSAqMT9BPDwyLywiIB0YEw8NCwYFAwAAAAAAAAMDBgYGCgoLCwoICAYGBgoLCxATGh8lMT4/PDw0LywlIB0cFw8PCwoGAwMAAAAAAwMDBgYGBgYIBgYGBgYGBggLCw8SGh8nMT5APDw0LywlIB0cFg8PCwsIBQMDAgADAwMDBgYGBgYGBgYGBgYGBggLDRASHB8qMT9DPDwyLSoiIB0aExAPCwsIBgMDAwMDAwMFBgYGBgYGBgYGBgYGCAsLDxIZHyIuNkFMPDwyLSkgHRwVExANCwsIBgYFAwMDAwYGBgYGBgYGBQMDBgYGCwsQExsfICwxPktMPj4xLScgHBoTEA8LCwsKBgYGBgYGBgYGBgYGBgMDAwMDAwYLCxATHB8gKy85QUxOQT82LykgHBcTDw0KCwgICAgICQoKBgYGBgYGAwMDAwMDAwsLDxMcHyIoLTI+QU5RS0U+MSwgHRcSDwsLCAgGCAsLCwsLCwsJBgYDAwMDAwMDCwsPEhUdIiktMTo/SU5ZTUxBOS8mHxwTDwsLCg8GCgsLCwsLCwsLBgYDAwMDAwMDCw0SFR0gJy0vNDxBTFBdTk5DPjEqIB8TEA0LCgoICgsLDQ8PDQsLCgYDAwMDAwMICw8SHB8iLC8yOT5DTFleWU5LPzQtIiAcEg8LCwsLCwsNDw8PDw0LCwYDAwMDAwYLDhAVHyEoLTI2PEFLUF5lWVJLQToxLCIfGhIQDQsLCw8PEA8PDw8LCwgFAwMCBQYNEBMcICQsMTY8P0tQXWpuXVlOQT4yLiogHxwTEg8PDw8SExMTExEOCwoGAwMDBgsPEhgfIiotND4/S1NdaHV6Xl1ORD43MS0pIh8dFRMTExMTExUUExMSDwsIBgYGCw0SFR0gJS0xPD9LUVxqc3+Ia2VaTD88MzEtLCIgHx0aFxcYHBwcHBcTEA0LCwsLDRETHB8iKy85P0tPXWhyfYiNcW1gVEo+OjYyLy0pIh8fHR0dHR0dHRwYExIPDQ0PEhMcHyAnLTI+SVNda3B9iJGZe3dqXE5DPjw2MjAvLSciICAgICAgIB8dGBMSDxASExwfICIsLzxBTl1ibnqIjJmch39wYVpMRz8+Pjw2Mi8uKiUkJScmJSIgHhwWFRUaHx8iKSwvNj9MWWVteoSMl6arjIp7cGFbTkxDPz4+PjszMS0tLS0tLSwlIh8fHx8fIictLS80PkxYYW56f4yXprO7lo2He3BmXVhOTEtJQ0E+PDIxMTExMS8vLCUiIiQsLS8xMjk+S1RfbXp/ipmms8PJoZqNiHt3amNdWE5OTk5LQz8+PDw8PDw2MS8vLTEyNjo+Pj9LT2BreoCKmaSzw9LdsamZjIp/enJqZV5dWVhTUEtBPj4+Pz8+Pjo8PD4/QUFBS0xTYGt7gIyXorHD0uPxtrOkmYyKgHt3a2VeXV1dWE5MS0xLS0tDPz4+Pj9DS0tLTk5dZXF/ipWap7jJ3fH/"];
  const row=132,steps=70;
  const starts=[[-.95,-.80],[.89,-.93],[-.88,.77]];
  const marker=(row+1)**2+starts.length*(steps+1);
  function sample(data,x,z){
    const a=clamp((x+1)*23.5,0,46.999),b=clamp((z+1)*23.5,0,46.999);
    const u=floor(a),v=floor(b),j=v*48+u;
    return mix(mix(data[j],data[j+1],a-u),mix(data[j+48],data[j+49],a-u),b-v)/255;
  }
  function relief(encoded){
    const raw=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    const data=raw.map((v,i)=>{
      if(i<48||i>=2256||i%48===0||i%48===47)return v;
      return (v*4+raw[i-48]+raw[i+48]+raw[i-1]+raw[i+1])/8;
    });
    const points=new Float32Array(N*STRIDE),wires=[];
    let pos=0;
    function put(x,z,path=false){
      const h=sample(data,x,z);
      const p=turn([x*.61,.88*(h-.39)+(path?.009:0),z*.61],-.64,.78);
      const opacity=path?.78:.48+.27*h;
      const hue=path?0:-clamp(1-h*1.27,.01,1);
      points.set([...p,opacity,path?2.05:1.36,hue],pos);
      pos+=STRIDE;
    }
    function link(i,j,guide=false){
      for(const k of [i*6,j*6]){
        wires.push(points[k],points[k+1],points[k+2],guide?.67:.305,1,points[k+5]);
      }
    }
    for(let i=0;i<=row;i++)for(let j=0;j<=row;j++){
      put(j*2/row-1,i*2/row-1);
      const k=i*(row+1)+j;
      if(i%6===0&&j>0)link(k-1,k);
      if(j%6===0&&i>0)link(k-row-1,k);
    }
    // A centered difference gives the local slope of the digitized field.
    for(let [x,z] of starts){
      let dx=0,dz=0;
      for(let i=0;i<=steps;i++){
        put(x,z,true);
        const k=pos/6-1;
        if(i)link(k-1,k,true);
        const e=.07;
        dx=.56*dx+sample(data,x-e,z)-sample(data,x+e,z);
        dz=.56*dz+sample(data,x,z-e)-sample(data,x,z+e);
        const rate=.045/(.031+hypot(dx,dz));
        x=clamp(x+rate*dx,-1,1);z=clamp(z+rate*dz,-1,1);
      }
    }
    return {points,lines:new Float32Array(wires)};
  }
  const [a,b]=fields.map(relief);
  const points=b.points.slice(),lines=b.lines.slice();
  let blendAmount=1;
  function update(t,u){
    if(u!==blendAmount){
      for(let i=0;i<marker*6;i++)points[i]=mix(a.points[i],b.points[i],u);
      for(let i=0;i<lines.length;i++)lines[i]=mix(a.lines[i],b.lines[i],u);
      blendAmount=u;
    }
    for(let i=0;i<starts.length;i++){
      const phase=(t*.165+i*.239+.07)%1;
      const v=phase*steps,j=((row+1)**2+(steps+1)*i+floor(v))*6;
      const m=(marker+i*2)*6;
      for(let k=0;k<3;k++)points[m+k]=points[m+6+k]=mix(points[j+k],points[j+k+6],v%1);
      const fade=smooth((1-phase)*7)*smooth(phase*20);
      points.set([.13*fade,21,0],m+3);
      points.set([fade,7.5,0],m+9);
    }
  }
  update(0,1);
  return {points,lines,update};
}
function attractor({dot,line,trace}){
  // Integrate one continuous Lorenz orbit. The moving marker follows the
  // same RK4 samples as the two wings, including their crossovers.
  const F=([x,y,z])=>[10*(y-x),x*(28-z)-y,x*y-(8/3)*z];
  const h=.0042;
  function step(p){
    const a=F(p),b=F(add(p,a,h*.5)),c=F(add(p,b,h*.5)),d=F(add(p,c,h));
    return add(p,add(add(a,d),add(b,c),2),h/6);
  }
  const orbit=[];
  let xyz=[.82,1.33,1.1];
  for(let i=-600;i<19000;i++){
    xyz=step(xyz);
    if(i<0)continue;
    const [x,y,z]=xyz;
    const p=turn([(x+y)*.0195,(z-25)*.035,(x-y)*.039],-.32,.12,.19);
    orbit.push(p);
    dot(p,.46,1.28);
    if(i>0&&i%2===0)line(orbit[i-2],p,.215);
  }
  const run=540;
  trace(t=>orbit[7288+Math.round(run*t)],run,{phase:.437,rate:.095,alpha:.57});
}
// One orbital plane per publication, in the order of the list.
function orbits(count){
  seed=95478;
  const points=new Float32Array(N*6),lines=[];
  const strips=Math.min(4,Math.max(1,floor((N-2*count)/(count*400))));
  const n=floor((N-count*2)/(count*strips));
  const stride=n*strips*6;
  function orbit(i,t,r=0,h=0){
    const phi=(i+.45)*PI/count;
    return turn([(.846+r)*cos(t),(.846+r)*sin(t),h],0,1.12,phi);
  }
  for(let i=0;i<count;i++){
    for(let j=0;j<n;j++){
      const a=j*TAU/n;
      for(let k=0;k<strips;k++){
        const v=k===0?0:noise()*.009;
        const p=orbit(i,a+v*.43,v,noise()*.013);
        points.set([...p,0,k?1.14:1.56,0],stride*i+(k*n+j)*6);
      }
      for(const p of [orbit(i,a),orbit(i,a+TAU/n)]){
        lines.push(...p,.2,1,0);
      }
    }
  }
  const mesh=new Float32Array(lines);
  let previous=-1;
  function update(t,index){
    if(index!==previous){
      for(let i=0;i<count;i++){
        const lit=i===index;
        for(let j=i*stride;j<(i+1)*stride;j+=6){
          const main=j-i*stride<n*6;
          points[j+3]=lit?(main?1:.84):(main?.44:.18);
          points[j+4]=lit?(main?2.58:1.68):(main?1.36:1.09);
          points[j+5]=lit?-clamp(.5-points[j+1]*.55,.01,1):0;
        }
        for(let j=i*n*12;j<(i+1)*n*12;j+=6){
          mesh[j+3]=lit?.78:.19;
          mesh[j+5]=lit?-clamp(.5-mesh[j+1]*.55,.01,1):0;
        }
      }
      previous=index;
    }
    for(let i=0;i<count;i++){
      const lit=i===index,p=orbit(i,i*2.399+.67+t*(.36+i*.008));
      const j=count*stride+i*12;
      const hue=lit?-clamp(.5-p[1]*.55,.01,1):0;
      points.set([...p,lit?.19:.056,lit?28:13,hue,...p,lit?1:.75,lit?10:4.9,hue],j);
    }
  }
  update(0,0);
  return {points,lines:mesh,update};
}

function painter(el,software=false){
  let gl;
  try {if(!software)gl=el.getContext("webgl",{antialias:true,alpha:true,depth:false,premultipliedAlpha:true,failIfMajorPerformanceCaveat:false})}catch(_){}
  let ink=[.06,.079,.096], tint=[.125,.30,.91],dpr=1,night=false;
  const colors=(dark)=>{
    night=dark;ink=dark?[.88,.915,.942]:[.044,.074,.094];
    tint=dark?[.37,.64,1]:[.084,.246,.929];
  };
  function resize(){
    const width=el.clientWidth;
    dpr=Math.min((devicePixelRatio||1)*(width<270?1.35:1),2.35);
    const side=Math.round(width*dpr);
    if(side&&side!==el.width){el.width=side; el.height=side}
  }
  if(!gl){
    const c=el.getContext('2d');
    const style=v=>'rgb('+v.map(k=>Math.round(k*255)).join(',')+')';
    return {resize,colors,draw(pts,lines,alpha,yaw,pitch,meshChanged=false,phase=0,print=0){
      const w=el.width, r=w/2, weight=Math.pow(w/dpr/430,.65)*dpr;
      c.clearRect(0,0,w,w);
      const hues=[style(ink),style(tint)];
      for(let i=0;i<=48;i++){
        const u=i/48,col=u<.5?blend([1,.39,.34],[.907,.24,.559],2*u):blend([.907,.24,.559],[.31,.29,.93],2*u-1);
        hues.push(style(blend(col,[1,1,1],night ? .27 : 0)));
      }
      const ca=cos(yaw),sa=sin(yaw),cb=cos(pitch),sb=sin(pitch);
      function draw(a,isLine){
        let last=-1;
        for(let i=0;i<a.length;i+=6){
          const x=ca*a[i]+sa*a[i+2],z=ca*a[i+2]-sa*a[i];
          const y=a[i+1]*cb-sb*z,zd=z*cb+a[i+1]*sb;
          const k=r*mix(1.02/(1-.12*zd),1,print);
          const px=r+x*k,py=r-y*k;
          if(isLine&&i%12===0){c.beginPath();c.moveTo(px,py);continue}
          if(a[i+3]<=0)continue;
          const idx=a[i+5]<0?2+Math.round(clamp(abs(a[i+5]))*48):(a[i+5]>.54?1:0);
          if(idx!==last){c.strokeStyle=c.fillStyle=hues[idx];last=idx}
          c.globalAlpha=clamp(a[i+3]*(1+.35*zd)*(isLine?alpha:print>.6?(night?1.12:.99):.76));
          if(isLine){c.lineTo(px,py);c.lineWidth=.65*dpr;c.stroke()}
          else{const d=mix(weight,w/430,print)*a[i+4]*.97;if(print>.6){c.beginPath();c.arc(px,py,d/2,0,TAU);c.fill()}else c.fillRect(px-d*.5,py-d*.5,d,d)}
        }
      }
      draw(lines,true);draw(pts,false);
    }};
  }
  const vert=`
    precision highp float;
    attribute vec3 p;
    attribute vec3 values;
    uniform vec4 rot;
    uniform vec3 ink, accent;
    uniform float weight, opacity, isPoint, phase, halftone, pixelScale, night;
    varying vec4 col;
    varying float diameter;
    void main(){
      float x=rot.x*p.x+rot.y*p.z;
      float z=rot.x*p.z-rot.y*p.x;
      float y=rot.z*p.y-rot.w*z;
      z=rot.z*z+rot.w*p.y;
      float zoom=mix(1.02/(1.-.12*z),1.,halftone);
      gl_Position=vec4(vec2(x,y)*zoom,0.,1.);
      float pulse=sin(phase*2.15+p.x*6.-p.y*4.)*values.z*(1.-halftone);
      float size=mix(weight,pixelScale,halftone)*values.y*zoom*(1.+pulse*.15+night*halftone*.065);
      gl_PointSize=max(1.2,size+.86);
      diameter=gl_PointSize;
      float aa=mix(1.,min(1.,.80*size+.12),isPoint);

      float hue=abs(values.z);
      float printed=1.-step(0.,values.z);
      vec3 printInk=mix(mix(vec3(1.,.39,.34),vec3(.907,.24,.559),min(hue*2.,1.)),vec3(.31,.29,.93),max(0.,hue*2.-1.));
      vec3 pigment=mix(mix(ink,accent,hue),mix(printInk,vec3(1.),night*.27),printed);
      col=vec4(pigment,clamp(values.x*opacity*(1.+.38*z+pulse*.19+night*halftone*.21)*aa,0.,1.));
    }`;
  const frag=`
    precision highp float;
    varying vec4 col;
    varying float diameter;
    uniform float isPoint;
    void main(){
      float k=1.;
      if(isPoint>.5) k=smoothstep(0.,1.,diameter*(.5-distance(gl_PointCoord,vec2(.5))));
      gl_FragColor=vec4(col.rgb,col.a*k);
    }`;
  function shader(type,code){
    const s=gl.createShader(type);
    gl.shaderSource(s,code);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,vert));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,frag));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniforms={}; for(const key of ['rot','ink','accent','weight','isPoint','opacity','phase','halftone','pixelScale','night'])uniforms[key]=gl.getUniformLocation(program,key);
  const pos=gl.getAttribLocation(program,'p'), attr=gl.getAttribLocation(program,'values');
  gl.enableVertexAttribArray(pos);gl.enableVertexAttribArray(attr);
  gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0,0,0,0);
  const dots=gl.createBuffer(),wires=gl.createBuffer();
  let cachedLines;
  function batch(buf,data,isPoint,opacity,update){
    if(!data.length||opacity<=0)return;
    gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    if(update)gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(pos,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(attr,3,gl.FLOAT,false,24,12);
    gl.uniform1f(uniforms.isPoint,isPoint);gl.uniform1f(uniforms.opacity,opacity);
    gl.drawArrays(isPoint?gl.POINTS:gl.LINES,0,data.length/6);
  }
  return {resize,colors,draw(pts,lines,alpha,yaw,pitch,meshChanged=false,phase=0,print=0){
    const width=el.width/dpr;
    gl.viewport(0,0,el.width,el.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform3fv(uniforms.ink,ink);gl.uniform3fv(uniforms.accent,tint);
    gl.uniform1f(uniforms.phase,phase);gl.uniform1f(uniforms.halftone,print);
    gl.uniform1f(uniforms.pixelScale,el.width/430);gl.uniform1f(uniforms.night,night?1:0);
    gl.uniform1f(uniforms.weight,pow(width/430,.69)*dpr);
    gl.uniform4f(uniforms.rot,cos(yaw),sin(yaw),cos(pitch),sin(pitch));
    batch(wires,lines,0,alpha*min(1.4,.91*dpr),meshChanged||cachedLines!==lines);
    if(alpha>0)cachedLines=lines;
    // Tracers move inside the same array on every frame.
    batch(dots,pts,1,1,true);
  }};
}
const app=$('#portfolio'),page=$('#page'),panel=$('.art'),frame=$('.frame');
let canvas=$('#sculpture');
const nav=all('.menu a[href^="#"]'),cards=all('.work'),intro=$('#about'),projects=$('#projects'),papers=$('#papers'),bar=$('.mast');
const mobile=matchMedia('(max-width:649px)'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
const rows=all('.pub-list li'),orbitLabel=$('#orbit'),relief=$('#relief');
const variants=all('#relief button'),visualsButton=$('#visuals');
const flowZoom=$('#flow-zoom');
let focused=false,readingPosition=0;
function showFlow(enlarge){
  if(enlarge===focused)return;
  cancelMove();
  if(enlarge){
    if(!visuals)setVisuals(true);
    if(active!==0||transition)focusSection(intro,true);
    readingPosition=page.scrollTop;
  }
  focused=enlarge;
  app.toggleAttribute('data-focus',focused);
  flowZoom.title=focused?'Return to About':'Enlarge probability flow';
  flowZoom.setAttribute('aria-label',flowZoom.title);
  if(!focused)page.scrollTop=readingPosition;
  layout();
}
flowZoom.addEventListener('click',()=>showFlow(!focused));
document.addEventListener('keydown',e=>{
  if(focused&&e.key==='Escape'){showFlow(false);flowZoom.focus({preventScroll:true})}
});
const shapes=[
  probabilityFlow,()=>build(arm),()=>build(knot),()=>build(surface),
  landscape,()=>build(attractor),()=>orbits(max(1,rows.length))
];
const descriptions=[
  'A Gaussian cloud flows into a curved distribution. The mesh shows a time slice with three local metric ellipses',
  'A robot arm and three illustrative paths to a cube',
  'Illustrative action paths winding around a knotted mesh',
  'Three local movements across a curved sheet, shown schematically',
  'Relative energy derived from the ALGD paper, with illustrative descent paths',
  'A point following the two wings of a simulated Lorenz attractor',
  'One orbit per publication, with the current paper in color'
];
let render;
try{render=painter(canvas)}
catch(err){
  const fresh=canvas.cloneNode(false);
  canvas.replaceWith(fresh);
  canvas=fresh;
  render=painter(fresh,true);
}
const cache=Array(shapes.length);
function scene(i){return cache[i]||(cache[i]=shapes[i]())}
let visuals=true;
try{visuals=localStorage.getItem('wy:visuals')!=='off'}catch(_){}
let paper=0,highlight=-1,augmentation=1,change=null;
let dark=false,paused=reduce.matches,onScreen=true;
let active=0,display=scene(0).points,mesh=scene(0).lines,amount=1;
let spin=0,previous=0,lastPaint=0,request=0,dirty=true;
let drag=0,aimX=0,aimY=0,offsetX=0,offsetY=0,pointer=null;
let transition=null,print=1;
const scratch=new Float32Array(N*STRIDE);
const velocity=new Float32Array(N*4);
for(let i=0;i<N;i++){
  const k=4*i,phi=rand()*TAU,r=.14+.73*rand()**1.7;
  const j=i%17,t=TAU*rand(),th=.21*sin(j*.66)-.99;
  const ry=.9+.14*sin(j*.49);
  const radius=.91+.39*cos(t*2+j*.27);
  const a=ry*cos(t),b=radius*sin(t)*.54+.13*cos(t*2+j*.54);
  velocity[k]=i%4?cos(th)*a-sin(th)*b+noise()*.04:cos(phi)*r;
  velocity[k+1]=i%4?sin(th)*a+cos(th)*b+noise()*.04:sin(phi)*r;
  velocity[k+2]=noise()*.44+.42*sin(t);
  velocity[k+3]=rand();
}
function queue(){
  dirty=true;
  if(onScreen&&!document.hidden&&!request) request=requestAnimationFrame(tick);
}
function sceneParameter(index){
  return index===4?augmentation:paper;
}
// The selected card and its sculpture are independent. Reordering cards or
// assigning the same sculpture twice must not change the article in focus.
const sceneIds={arm:1,knot:2,surface:3,landscape:4,attractor:5};
let selectedSection=intro;
function select(section,immediate=false){
  if(section===projects)section=cards[0]||papers;
  if(section===selectedSection&&!immediate)return;
  selectedSection=section;
  const index=section===intro?0:section===papers?6:sceneIds[section.dataset.scene]||3;
  cards.forEach(node=>node.classList.toggle('current',node===section));
  if(index===active&&!immediate)return;
  const target=scene(index);
  if(immediate||paused||!visuals){
    print=index===0?1:0;
    transition=null;display=target.points;mesh=target.lines;amount=1;
  }else{
    target.update(spin,sceneParameter(index));
    // Start from the current positions, including an unfinished transition on rapid scroll.
    transition={from:display===scratch?display.slice():display,to:target.points,
      fromPrint:print,prev:mesh,next:target.lines,opacity:amount,start:performance.now()};
  }
  active=index;
  flowZoom.hidden=index!==0;
  relief.hidden=index!==4;
  orbitLabel.hidden=index!==6||!rows.length;
  updatePaper();
  if(visuals)render.resize();
  aimX=aimY=0;
  const where=active===0?0:active===6?2:1;
  nav.forEach((node,i)=>{
    if(i===where)node.setAttribute('aria-current','location');
    else node.removeAttribute('aria-current');
  });
  canvas.setAttribute('aria-label',descriptions[active]+'. Drag horizontally or use arrow keys to rotate.');
  queue();
}
function dissolve(t){
  const {from,to,prev,next,opacity,fromPrint}=transition;
  print=mix(fromPrint,active===0?1:0,smooth(t));
  if(t>=1){ transition=null;display=to;mesh=next;amount=1;return }
  mesh=t<.5?prev:next;
  amount=t<.5?opacity*(1-smooth(t/.25)):smooth((t-.69)/.31);
  const angle=2.38*t, ca=cos(angle),sa=sin(angle);
  for(let i=0,j=0;i<scratch.length;i+=6,j+=4){
    const delay=.115*velocity[j+3]+.068*clamp(.5+from[i+1]*.58);
    const u=smooth((t-delay)/.817);
    const v=4*u*(1-u),k=v*.86,remain=1-.99*v*v;
    const dx=velocity[j],dy=velocity[j+1];
    scratch[i]=remain*mix(from[i],to[i],u)+(ca*dx-sa*dy)*k;
    scratch[i+1]=remain*mix(from[i+1],to[i+1],u)+(sa*dx+ca*dy)*k;
    scratch[i+2]=remain*mix(from[i+2],to[i+2],u)+velocity[j+2]*v;
    scratch[i+3]=mix(from[i+3],to[i+3],u)*(1-.28*v);
    scratch[i+4]=mix(from[i+4],to[i+4],u)*(1-.18*v);
    scratch[i+5]=mix(from[i+5],to[i+5],u);
  }
  display=scratch;
}
function updatePaper(){
  const next=active===6&&visuals&&rows.length?paper:-1;
  if(highlight===next)return;
  if(highlight>=0)rows[highlight].classList.remove('lit');
  highlight=next;
  if(next<0)return;
  const row=rows[next];
  row.classList.add('lit');
  const two=n=>String(n).padStart(2,'0');
  orbitLabel.textContent=two(next+1)+' / '+two(rows.length)+'   ·   '+row.querySelector('.meta').textContent;
  queue();
}
function trackPaper(){
  if(active!==6||!visuals||!rows.length)return;
  const top=page.getBoundingClientRect().top+exposedTop();
  const height=page.clientHeight-exposedTop();
  const tail=page.scrollHeight-page.clientHeight-page.scrollTop;
  const travelled=top+min(76,max(20,height*.09))-papers.getBoundingClientRect().top;
  const progress=clamp(travelled/max(1,travelled+tail));
  const focus=rows.findIndex(row=>row.contains(document.activeElement));
  if(focus>=0&&abs(focusAt-page.scrollTop)<2){
    paper=focus;
  }else{
    // Sweep the reading position from the first paper to the last, even on tall screens.
    const center=el=>{const rect=el.getBoundingClientRect();return rect.top+rect.height/2};
    const line=mix(center(rows[0]),center(rows.at(-1)),progress);
    paper=0;
    for(let i=1;i<rows.length;i++){
      if(rows[i].getBoundingClientRect().top>line)break;
      paper=i;
    }
  }
  updatePaper();
}
let focusAt=-1;
rows.forEach((row,i)=>{
  function emphasize(){paper=i;updatePaper()}
  row.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')emphasize()});
  row.addEventListener('focusin',()=>{
    focusAt=page.scrollTop;emphasize();
    requestAnimationFrame(()=>{
      if(row.contains(document.activeElement)){focusAt=page.scrollTop;emphasize()}
    });
  });
  row.addEventListener('pointerdown',emphasize);
});
$('.pub-list').addEventListener('pointerleave',trackPaper);
variants.forEach((button,i)=>button.addEventListener('click',()=>{
  variants.forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)));
  change={start:performance.now(),from:augmentation,to:i};
  queue();
}));
function paint(){
  if(!visuals)return;
  const yaw=offsetX+sin(spin*.65)*(active===0?.085:.135);
  const pitch=offsetY+sin(spin*.9)*.047;
  const changed=scene(active).update(spin,sceneParameter(active));
  const meshChanged=!!transition||changed||active===6||active===4;
  render.draw(display,mesh,amount,yaw,pitch,meshChanged,spin,print);
}
function tick(time){
  request=0;
  if(document.hidden||!onScreen)return;
  if(geometryDirty)measure();
  if(!visuals)return;
  const step=transition||change||drag||abs(offsetX-aimX)>.01?12:31;
  if(dirty||time-lastPaint>=step){
    const dt=min(64,max(0,time-previous));previous=time;
    if(!paused)spin+=dt*.001;
    if(change){
      const t=paused?1:clamp((time-change.start)/680);
      augmentation=mix(change.from,change.to,smooth(t));
      if(t===1)change=null;
    }
    if(transition)dissolve((time-transition.start)/935);
    const k=paused?1:1-exp(-dt/(pointer?42:134));
    offsetX=mix(offsetX,aimX,k); offsetY=mix(offsetY,aimY,k);
    paint();lastPaint=time;dirty=false;
  }
  if(!request&&(!paused||transition||change))request=requestAnimationFrame(tick);
}
function toggleMode(to){
  dark=to;
  app.dataset.tone=dark?'dark':'light';
  const b=$('#theme');
  b.setAttribute('aria-pressed',String(dark));
  b.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');
  render.colors(dark);queue();
}
function motion(value){
  paused=value;
  const b=$('#motion');
  b.dataset.paused=String(paused);
  b.setAttribute('aria-label',paused?'Resume motion':'Pause motion');
  if(paused&&transition)dissolve(1);
  queue();
}
$('#theme').addEventListener('click',()=>toggleMode(!dark));
$('#motion').addEventListener('click',()=>motion(!paused));
reduce.addEventListener('change',()=>motion(reduce.matches));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue()});
if('IntersectionObserver' in window){
  new IntersectionObserver(([e])=>{onScreen=e.isIntersecting;if(onScreen)queue()}).observe(app);
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();onScreen=false});
canvas.addEventListener('webglcontextrestored',()=>{render=painter(canvas);render.resize();render.colors(dark);onScreen=true;queue()});
const boundYaw=x=>active===0?clamp(x,-.51,.51):clamp(x,-1.1,1.1);
canvas.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  pointer={x:e.clientX,y:e.clientY,yaw:offsetX,pitch:offsetY};drag=1;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove',e=>{
  if(!e.isPrimary)return;
  const rect=canvas.getBoundingClientRect();
  if(pointer){
    aimX=boundYaw(pointer.yaw+(e.clientX-pointer.x)*2.75/rect.width);
    aimY=clamp(pointer.pitch+(e.clientY-pointer.y)*1.5/rect.height,-.35,.38);
  }else if(!paused&&e.pointerType==='mouse'){
    aimX=((e.clientX-rect.left)/rect.width-.5)*.26;
    aimY=((e.clientY-rect.top)/rect.height-.5)*.18;
  }
  queue();
});
function release(){pointer=null;drag=0;if(!paused){aimX=aimY=0}queue()}
canvas.addEventListener('lostpointercapture',release);
canvas.addEventListener('pointerleave',()=>{if(!pointer&&!paused)release()});
canvas.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight')aimX=boundYaw(aimX+(e.key==='ArrowLeft'?-.11:.11));
  else if(e.key==='ArrowUp'||e.key==='ArrowDown')aimY=clamp(aimY+(e.key==='ArrowUp'?-.08:.08),-.35,.38);
  else if(e.key==='Home'||e.key==='Escape')aimX=aimY=0;
  else return;
  e.preventDefault();queue();
});
canvas.addEventListener('blur',release);

let geometryDirty=false,scrollRequest=0,navigating=false;
const exposedTop=()=>bar.offsetHeight+(mobile.matches?panel.offsetHeight:0);
function measure(){
  geometryDirty=false;
  if(focused)return;
  const box=page.getBoundingClientRect(),h=page.clientHeight,head=bar.offsetHeight;
  const area=h-exposedTop(),limit=box.top+exposedTop();
  const introHeight=intro.offsetHeight,scroll=page.scrollTop;
  if(visuals&&!mobile.matches){
    const space=h-head;
    const start=min(0,max((introHeight-space)*.5-7,(frame.offsetHeight-space)*.5+13));
    const reading=min(0,(max(654,frame.offsetHeight+108)-space)*.5);
    frame.style.setProperty('--lift',mix(start,reading,smooth(scroll/introHeight)).toFixed(2)+'px');
  }
  if(navigating)return;
  // In portrait view several cards fit onscreen. Do not skip an entire short card
  // just because the bottom section is already visible.
  const anchor=min(76,max(20,area*.09));
  const cutoff=limit+min(anchor+146,area*.38);
  let next=intro;
  if(projects.getBoundingClientRect().top<limit+min(area*.56,425)&&scroll>min(90,introHeight*.26)){
    next=cards[0]||papers;
    for(let i=1;i<cards.length;i++){
      const top=cards[i].getBoundingClientRect().top;
      if(top<cutoff+6&&cards[i-1].getBoundingClientRect().top<limit)next=cards[i];
    }
    if(papers.getBoundingClientRect().top<limit+min(area*.46,anchor+186)&&(!cards.length||cards.at(-1).getBoundingClientRect().top<limit))next=papers;
  }
  if(scroll<6)next=intro;
  select(next);trackPaper();
}
function layout(){
  if(visuals)render.resize();
  geometryDirty=true;queue();
}
new ResizeObserver(layout).observe(page);
new ResizeObserver(layout).observe(canvas);
page.addEventListener('scroll',()=>{geometryDirty=true;queue()},{passive:true});
function cancelMove(){
  if(scrollRequest)cancelAnimationFrame(scrollRequest);
  scrollRequest=0;navigating=false;
}
function focusSection(el,instant=false){
  if(focused)showFlow(false);
  cancelMove();
  const space=page.clientHeight-exposedTop();
  const margin=cards.includes(el)?12:min(76,max(20,space*.09));
  const start=page.scrollTop;
  const end=el===intro?0:clamp(el.getBoundingClientRect().top-page.getBoundingClientRect().top+start-exposedTop()-margin,0,page.scrollHeight-page.clientHeight);
  select(el,instant);
  if(paused||instant||abs(end-start)<2){page.scrollTop=end;measure();return}
  navigating=true;
  const t0=performance.now();
  function travel(t){
    const x=clamp((t-t0)/620);
    page.scrollTop=mix(start,end,1-pow(1-x,4));
    if(x<1)scrollRequest=requestAnimationFrame(travel);
    else{cancelMove();measure()}
  }
  scrollRequest=requestAnimationFrame(travel);
}
for(const event of ['wheel','touchstart','keydown'])page.addEventListener(event,cancelMove,{passive:true});
all('a[href^="#"]').forEach(a=>a.addEventListener('click',e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const el=document.getElementById(a.hash.slice(1));
  if(!el)return;
  e.preventDefault();focusSection(el);
  if(location.hash!==a.hash&&(location.protocol==='file:'||location.protocol.startsWith('http'))){try{history.pushState(null,'',a.hash)}catch(_){}}
}));
window.addEventListener('hashchange',()=>{
  const el=document.getElementById(location.hash.slice(1));
  if(el===projects||el?.dataset.scene)focusSection(el,true);
  else if(!location.hash)focusSection(intro,true);
});
cards.forEach(card=>{
  const detail=card.querySelector('details');
  detail.addEventListener('toggle',()=>{
    if(detail.open)focusSection(card);
    else{geometryDirty=true;queue()}
  });
});
function setVisuals(show,initial=false){
  cancelMove();
  // Keep the first visible card or publication in place when column widths change.
  const top=page.getBoundingClientRect().top;
  const before=top+exposedTop();
  const anchors=[$('#projects-heading'),...cards,$('#pub-heading'),...rows,$('.foot')];
  const anchor=!initial&&page.scrollTop>0&&anchors.find(el=>el.getBoundingClientRect().bottom>before+5);
  const gap=anchor?anchor.getBoundingClientRect().top-before:0;
  visuals=show;
  app.dataset.visuals=show?'on':'off';
  visualsButton.setAttribute('aria-pressed',String(show));
  visualsButton.title=show?'Hide visuals':'Show visuals';
  if(!initial){
    try{localStorage.setItem('wy:visuals',app.dataset.visuals)}catch(_){}
    if(anchor)page.scrollTop+=anchor.getBoundingClientRect().top-(top+exposedTop()+gap);
    select(selectedSection,true);
    measure();
  }
  layout();
}
visualsButton.addEventListener('click',()=>setVisuals(!visuals));
setVisuals(visuals,true);
toggleMode(false);motion(paused);render.resize();
const hashTarget=document.getElementById(location.hash.slice(1));
if(hashTarget===projects||hashTarget?.dataset.scene)focusSection(hashTarget,true);
else{select(intro,true);measure()}
paint();
// Keep initial work to the first sculpture. Prepare the rest one at a time.
let preload=1;
function prepare(){
  if(!visuals||preload>=shapes.length)return;
  scene(preload++);
  if('requestIdleCallback' in window)requestIdleCallback(prepare,{timeout:1000});
  else setTimeout(prepare,120);
}
setTimeout(prepare,240);

})();
