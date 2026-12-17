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
    const t=.48+.15*sin(TAU*seconds/9.5);
    const changed=section!==t;
    if(changed)setSection(t);
    cursor=markers;
    for(const {samples,lit,phase} of paths){
      const q=(seconds*(lit ? .152 : .128)+phase)%1;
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
      const phase=(t*.235+i*.239+.07)%1;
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
      const lit=i===index,p=orbit(i,i*2.399+.67+t*(.54+i*.012));
      const j=count*stride+i*12;
      const hue=lit?-clamp(.5-p[1]*.55,.01,1):0;
      points.set([...p,lit?.19:.056,lit?28:13,hue,...p,lit?1:.75,lit?10:4.9,hue],j);
    }
  }
  update(0,0);
  return {points,lines:mesh,update};
}


// Paper figures use the same xyz / opacity / size / pigment buffers as ALGD.
// A figure has a single timeline, in seconds. Static guides stay visible in
// the first and last poses. A saved particle keeps its identity during an edit.
const coral=-.075, violet=-.957, rose=-.423;
const easeSilk=x=>(x=clamp(x),x<.5?8*x**4:1-pow(-2*x+2,4)/2);
function illustration(compose,speed=2){
  let dots=[],lines=[],state=260217;
  const motions=[];
  const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  function gaussian(){
    return sqrt(-2*Math.log(1-.999*random()))*cos(TAU*random());
  }
  function dot(p,a=.64,r=1.36,h=0){
    dots.push(...p,a,r,h);
  }
  function line(p,q,a=.38,h=0){
    lines.push(...p,a,1,h,...q,a,1,h);
  }
  function path(at,n=80,a=.38,h=0){
    let p=at(0);
    for(let j=1;j<=n;j++){
      const q=at(j/n);
      line(p,q,a,h);
      p=q;
    }
  }
  function arrow(p,q,a=.82,h=0,length=.032){
    const v=norm(sub(q,p)),u=norm(cross(v,[0,0,1]));
    line(p,q,a,h);
    for(const side of [-1,1])line(q,add(add(q,v,-length),u,side*length*.46),a,h);
  }
  function mark(p,h=0,size=6,alpha=1){
    dot(p,.14*alpha,size*2.85,h);
    dot(p,alpha,size,h);
  }
  // Compile the moving portion of a layer, leaving the rest of the geometry
  // untouched. The two poses must have the same topology, including lines.
  function morph(start,end,pose,ease){
    const i=dots.length,j=lines.length,seed=state;
    pose(0);
    const source=[new Float32Array(dots.splice(i)),new Float32Array(lines.splice(j))];
    state=seed;
    pose(1);
    const target=[new Float32Array(dots.slice(i)),new Float32Array(lines.slice(j))];
    if(source.some((a,k)=>a.length!==target[k].length))throw Error('Mismatched figure poses');
    motions.push({start,end,ease:ease||easeSilk,wire:lines.length!==j,draw(u){
      for(let k=0;k<2;k++){
        const a=source[k],b=target[k],out=k?lines:dots,at=k?j:i;
        for(let v=0;v<a.length;v++)out[at+v]=mix(a[v],b[v],u);
      }
    }});
  }
  // An actual axis-angle rotation keeps a hinged object rigid in three dimensions.
  function hinge(start,end,origin,axis,angle,pose){
    const i=dots.length,j=lines.length;
    pose();
    const source=[new Float32Array(dots.slice(i)),new Float32Array(lines.slice(j))];
    const [x,y,z]=norm(axis);
    motions.push({start,end,ease:easeSilk,wire:lines.length!==j,draw(u){
      const c=cos(angle*u),s=sin(angle*u);
      for(let k=0;k<2;k++){
        const a=source[k],out=k?lines:dots,at=k?j:i;
        for(let v=0;v<a.length;v+=STRIDE){
          const p=a[v]-origin[0],q=a[v+1]-origin[1],r=a[v+2]-origin[2];
          const d=(1-c)*(x*p+y*q+z*r);
          out[at+v]=origin[0]+p*c+(y*r-z*q)*s+x*d;
          out[at+v+1]=origin[1]+q*c+(z*p-x*r)*s+y*d;
          out[at+v+2]=origin[2]+r*c+(x*q-y*p)*s+z*d;
        }
      }
    }});
  }
  // One marker per process, with optional quiet pauses at the endpoints.
  function follow(start,end,at,h=0,size=7,stay=true){
    const offset=dots.length;
    mark(at(0),h,size);
    motions.push({start,end,draw(u){
      const p=at(u),a=smooth(u*25)*(stay?1:smooth((1-u)*14));
      for(let j=0;j<3;j++)dots[offset+j]=dots[offset+j+STRIDE]=p[j];
      dots[offset+3]=a*.16;
      dots[offset+9]=a;
    }});
  }
  compose({dot,line,path,mark,arrow,morph,hinge,follow,random,gaussian});
  if(dots.length>N*STRIDE)throw Error('Paper exceeds particle budget');
  const padded=new Float32Array(N*STRIDE);
  padded.set(dots);
  dots=padded;
  lines=new Float32Array(lines);
  const duration=max(...motions.map(m=>m.end));
  function update(t){
    let wire=false;
    for(const m of motions){
      const raw=(t-m.start)/(m.end-m.start);
      const u=m.ease?m.ease(raw):smooth(raw);
      if(m.last===u)continue;
      m.draw(u);
      m.last=u;
      if(m.wire)wire=true;
    }
    return wire;
  }
  update(duration);
  return {points:dots,lines,update,duration,speed};
}



// Agentic TTPO, Figs. 1–3. The real task in Fig. 3 is to uncover an opening
// with a swivel lid. Curves illustrate the policy prefix, a miss, an edited
// contact and the continuation by the policy. They are not logged positions.
function repair({dot,line,path,arrow,mark,morph,hinge,follow}){
  const view=p=>turn(p,0,.88,.26);
  const radius=.376, angle=-2.94, hub=[0,.036,0], knob=[-.562,.168,0];
  const polar=(x,y,r,u)=>view([x+r*cos(TAU*u),y,r*sin(TAU*u)]);
  function ring(x,y,r,a,h=0,n=100){
    path(u=>polar(x,y,r,u),n,a,h);
  }
  function wall(x,bottom,top,r,stacks,n,h,a){
    for(let i=0;i<=stacks;i++){
      const y=mix(bottom,top,i/stacks);
      for(let k=0;k<n;k++)dot(polar(x,y,r,(k+(i%2)*.5)/n),a,1.23,h);
      if(i%6===0)ring(x,y,r,a*.82,h);
    }
    for(let k=0;k<n;k+=6)line(polar(x,bottom,r,k/n),polar(x,top,r,k/n),a*.86,h);
    for(const y of [bottom,top])ring(x,y,r,.79,h);
  }
  // Hollow body, rim and seat.
  wall(-radius,-.39,-.026,radius,25,160,0,.34);
  wall(-radius,-.384,-.026,.305,13,116,violet,.21);
  for(let i=0;i<9;i++)ring(-radius,-.024,.305+i*.009,i%4===0?.65:.26,0);
  for(let j=0;j<96;j++){
    line(polar(-radius,-.024,.305,j/96),polar(-radius,-.024,radius,j/96),.37);
  }
  for(let r=.04;r<.30;r+=.024)ring(-radius,-.385,r,.23,violet);
  wall(-radius,-.439,-.39,.35,3,124,0,.43);
  wall(0,-.071,.131,.036,9,34,0,.64);
  mark(view([0,.139,0]),0,4.8);
  // The agent can only change the short reach between fork and contact.
  const fork=[-.363,.517,-.40];
  const prefix=t=>view(spline([[.314,.58,-.429],[.057,.634,-.472],[-.17,.616,-.426],fork],3*t));
  const miss=t=>view(spline([fork,[-.547,.45,-.373],[-.711,.325,-.292],[-.798,.282,-.138]],3*t));
  const edit=t=>view(spline([fork,[-.498,.476,-.285],[-.568,.335,-.162],knob],3*t));
  const resume=t=>view(turn(knob,angle*t));
  function trail(at,h,count,dashed=false){
    for(let j=0;j<count;j++){
      const t=j/count;
      if(!dashed||j%4<2)line(at(t),at((j+1)/count),.91,h);
      dot(at(t),.88,j%5===0?4.3:2.17,h);
    }
  }
  trail(prefix,0,36);
  arrow(prefix(.43),prefix(.57),.95,0,.045);
  // Nearby alternatives peel away from the same replayed prefix.
  for(const v of [-.12,-.071,.053,.094,.136]){
    path(t=>add(edit(t),[v*t*(1.2+sin(PI*t)),v*sin(PI*t),.45*t*v]),43,.24);
  }
  trail(miss,coral,23,true);
  const failed=miss(1);
  for(const k of [-1,1])for(let i=0;i<15;i++){
    const d=.057*(i/14-.5);
    dot(add(failed,[d,d*k,0]),.86,1.9,coral);
  }
  mark(prefix(1),0,5);
  // Only the accepted correction joins the policy path.
  morph(2.45,4.6,u=>{
    const at=t=>edit(t*u);
    for(let j=0;j<28;j++){
      dot(at(j/28),.95*u,j%4===0?4.6:2.65,rose);
      line(at(j/28),at((j+1)/28),u,rose);
    }
  });
  path(resume,110,.56,violet);
  for(const r of [-.08,-.046,-.026,.026,.046,.08]){
    path(t=>view(turn([knob[0]+r*sin(t*PI),knob[1],0],angle*t)),96,.21,violet);
  }
  for(const t of [.36,.63])arrow(resume(t-.024),resume(t),.93,violet,.05);
  for(let j=0;j<=84;j++)dot(resume(j/84),.8,j%7===0?4.6:2.1,violet);
  // A physical pin constrains both the point-cloud lid and its handle.
  hinge(4.6,10.6,view(hub),view([0,1,0]),angle,()=>{
    wall(-radius,.018,.079,radius,6,145,violet,.5);
    for(let j=1;j<=38;j++){
      const r=j*radius/39,n=Math.ceil(198*r/radius);
      for(let k=0;k<n;k++)dot(polar(-radius,.08,r,k/n),.39,1.49,-(.30+.67*j/38));
      if(j%5===0||j===37)ring(-radius,.08,r,j===37?.9:.43,violet);
    }
    for(let k=0;k<44;k++)line(polar(-radius,.08,.064,k/44),polar(-radius,.08,.36,k/44),.26,violet);
    wall(knob[0],.08,.166,.036,7,25,0,.7);
    ring(knob[0],.168,.047,.94,0);
    mark(view(knob),0,5.9);
  });
  follow(.1,1.46,prefix,0,6.5,false);
  follow(1.46,2.45,miss,coral,7,false);
  follow(2.45,4.6,edit,rose,7,false);
  follow(4.6,10.6,resume,violet,8);
}


// MBDPO, Fig. 2. A schematic action-sequence ensemble in three modes.
// The world-model return tilts the behavior mass beta by exp(G / temperature).
// A large predicted return outside the replay data gets very little support.
function denoise({dot,line,path,mark,arrow,follow,morph,random,gaussian}){
  const modes=[
    {beta:.35,score:2.35,hue:violet,knots:[[-.789,-.259,.12],[-.62,.057,.32],[-.358,.345,.3],[.008,.218,-.21],[.346,.225,-.37],[.514,.523,-.26],[.553,.618,.292]]},
    {beta:.64,score:.97,hue:-.71,knots:[[-.789,-.259,.12],[-.654,-.15,.055],[-.346,.014,-.188],[.021,-.228,-.28],[.32,-.284,.19],[.586,-.12,.41],[.714,-.002,.182]]},
    {beta:.01,score:2.6,hue:coral,knots:[[-.789,-.259,.12],[-.57,-.37,-.037],[-.32,-.46,-.1],[-.06,-.59,-.16],[.16,-.676,-.16],[.357,-.617,-.09],[.477,-.437,.24]]}
  ];
  const weights=modes.map(m=>m.beta*exp(m.score));
  const sum=weights.reduce((a,b)=>a+b);
  const pick=q=>q<weights[0]/sum?0:q<(weights[0]+weights[1])/sum?1:2;
  const steps=88;
  for(const [index,m] of modes.entries()){
    const center=t=>spline(m.knots,t*6);
    const frames=Array.from({length:steps+1},(_,j)=>{
      const t=j/steps,p=center(t),a=norm(sub(center(t+.002),center(t-.002)));
      const b=norm(cross(a,[0,0,1])),c=cross(a,b);
      const width=(.025+.076*sin(PI*t)**2+.115*t**4)*[1,.925,.61][index];
      return (r,s)=>add(add(p,b,r*cos(s)*width),c,r*sin(s)*width);
    });
    m.frames=frames;
    for(let i=0;i<=steps;i+=8){
      path(q=>frames[i](1.46,q*TAU),60,i===steps?.46:.153);
    }
    for(let j=0;j<8;j++)path(q=>frames[Math.round(q*steps)](1.46,TAU*j/8),steps,.172);
    path(center,steps,index===2?.23:.82);
    if(index<2){
      arrow(center(.816),center(.856),1,0,.034);
      follow(4.8,10.9,center,0,index?5.5:7);
    }
  }
  const runs=148;
  for(let k=0;k<runs;k++){
    const index=pick((k+.5)/runs),{hue,frames}=modes[index];
    const r=sqrt(random()),a=TAU*random(),drift=gaussian()*.4;
    const start=Array.from({length:23},(_,j)=>{
      const t=j/22;
      return [1.51*t-.79+.075*gaussian(),-.23+.173*t+.47*gaussian(),.26*gaussian()];
    });
    const noisy=[],clean=[];
    for(let j=0;j<=steps;j++){
      const t=j/steps,p=spline(start,t*22);
      noisy.push([clamp(p[0],-.91,.91),.79*Math.tanh(p[1]),.5*Math.tanh(p[2])]);
      clean.push(frames[j](r*(1.27+.3*cos(TAU*t+a)),a+t*(4.3+drift)));
    }
    // The same set of points makes the progression from disordered actions
    // to a small family of coherent sequences. Retain a fine noisy reference.
    if(k%5===0)for(let j=0;j<=steps;j+=2)dot(noisy[j],.16,1.12,coral);
    morph(.3+random()*2.79,7.16+random()*2.82,u=>{
      const seq=u?clean:noisy;
      const alpha=u?(index===2?.39:.65):.41;
      for(let j=0;j<=steps;j++){
        const p=seq[j];
        dot(p,alpha,1.42,u?hue:coral);
        if(j&&k%3===0)line(seq[j-1],p,u?.34:.042,u?hue:coral);
      }
    });
  }
  mark(modes[0].knots[0],0,6);
}


// Fisher Decorator, Fig. 1. In this local Gaussian example a chart Jacobian
// J gives covariance J Jᵀ and a Fisher metric F = (J Jᵀ)⁻¹ on the mean.
// Normalize F⁻¹g in that metric. The same uphill direction g then produces
// different residuals at different points of the bent action distribution.
function decorate({dot,line,arrow,path,mark,morph,random}){
  const sx=.297,sy=.144;
  const chart=(u,v)=>[sx*u,sy*v+.033*u*u-.106,-.035*u*u+.027*u*v+.062*v];
  const display=p=>turn(add(p,[-.094,-.116,0]),0,.29,.76);
  const sample=(u,v)=>display(chart(u,v));
  function geometry(u,v){
    const p=chart(u,v),shear=.066*u;
    const tangent=(a,b)=>[sx*a,shear*a+sy*b,-.07*u*a+.027*(a*v+b*u)+.062*b];
    const a=.883*sx+shear,b=sy,length=hypot(a,b);
    const step=tangent(.81*a/length,.81*b/length);
    return {at:t=>display(add(p,step,t)),ellipse:t=>display(add(p,tangent(.566*cos(TAU*t),.566*sin(TAU*t))))};
  }
  // Thin isodensity curves and a sparse behavior score field.
  for(let i=0;i<11;i++){
    const r=.43+i*.214;
    path(t=>sample(r*cos(TAU*t),r*sin(TAU*t)),137,i%3===1?.76:.45,coral);
    if(i%2===0)path(t=>geometry(r*cos(TAU*t),r*sin(TAU*t)).at(1),148,.36,violet);
  }
  for(let i=-8;i<=8;i++)for(let j=-5;j<=5;j++){
    const u=.356*i,v=.624*j;
    if(hypot(u,v)<2.15||hypot(u,v)>3.18)continue;
    const dy=-v/sy,dx=(-u-dy*.066*u)/sx;
    const p=chart(u,v);
    arrow(display(p),display(add(p,norm([dx,dy,0]),.047)),.48,0,.014);
  }
  const cloud=[];
  for(let j=0;j<5000;j++){
    const a=random()*TAU,r=sqrt(-2*Math.log(1-.968*random()));
    const u=r*cos(a)-.19,v=r*sin(a);
    const {at}=geometry(u,v);
    cloud.push([at(0),at(1)]);
    if(j%2===0)dot(at(0),.31,1.28,coral);
  }
  for(let i=0;i<11;i++)morph(1.05+i*.134,7.7+i*.16,t=>{
    for(let j=i;j<cloud.length;j+=11)dot(cloud[j][t],t?.56:.42,1.46,t?violet:coral);
  });
  for(const [u,v] of [[-1.625,.28],[-.495,-1.07],[.16,1.23],[.927,-.32],[1.80,.29]]){
    const {at,ellipse}=geometry(u,v);
    path(ellipse,90,.92);
    for(let i=0;i<104;i++)dot(ellipse(i/104),.55,1.06);
    arrow(at(0),at(1),.97,0,.039);
    for(let j=0;j<33;j++)dot(at(j/32),.73,1.68);
    mark(at(0),coral,5.9);
    morph(1.63,8.53,t=>mark(at(t),violet,6.8));
  }
}


// Information Shapes Koopman Representation, Fig. 1b,c. 3D Gaussian spectral
// density over the complex eigenvalue plane. Information starts collapsed near
// the origin, then spreads outward into conjugate modes both inside the disk
// and along the unit circle as von Neumann spectral entropy is added.
function spectrum({path,arrow,mark,dot,line,morph,random,gaussian}){
  const R=1.24;
  const view=(u,v,h=0)=>turn([.645*u,-.335+h,.645*v],-.42,.62,-.07);
  const addG=(list,x,z,a,s,w=a)=>list.push({x,z,a,s,w,r:hypot(x,z)});

  // Stage 0: collapsed central 3D Gaussian mass (redundant / short-term modes).
  const core=[];
  addG(core,0,0,.76,.22,.56);
  addG(core,.15,.12,.22,.16,.15);
  addG(core,.15,-.12,.22,.16,.15);
  addG(core,-.16,0,.18,.17,.14);

  // Stage 1: spread Koopman spectrum with conjugate modes BOTH inside the
  // unit disk (damped/transient) and along the unit circle (persistent).
  const spread=[];
  // Unit-circle conjugate pairs (persistent Koopman modes, |lambda| ~ 1).
  for(const [r,deg,a,s] of [
    [.98,26,.55,.175],
    [.99,74,.49,.175],
    [.97,126,.44,.18],
    [.95,162,.36,.175],
  ]){
    const th=deg*PI/180,x=r*cos(th),z=r*sin(th);
    addG(spread,x,z,a,s,a);
    addG(spread,x,-z,a,s,a);
  }
  // Interior conjugate pairs (damped modes strictly inside |lambda| < 1).
  for(const [r,deg,a,s] of [
    [.55,36,.42,.165],
    [.62,108,.38,.17],
    [.45,152,.32,.165],
  ]){
    const th=deg*PI/180,x=r*cos(th),z=r*sin(th);
    addG(spread,x,z,a,s,a*.92);
    addG(spread,x,-z,a,s,a*.92);
  }
  // Low residual central mode.
  addG(spread,0,0,.15,.22,.22);

  function density(modes,u,v){
    let sum=0;
    for(const m of modes){
      const dx=u-m.x,dz=v-m.z;
      sum+=m.a*exp(-(dx*dx+dz*dz)/(2*m.s*m.s));
    }
    return sum;
  }
  const h0=(u,v)=>density(core,u,v);
  const h1=(u,v)=>density(spread,u,v);
  const surfaceHue=(stage,u,v,h)=>{
    if(!stage)return coral-.16*clamp(h);
    const radial=clamp((hypot(u,v)-.22)/.76);
    // Warm-rose residual core transitioning into deep indigo/blue interior & rim modes.
    return mix(coral-.22,violet+.18*(1-clamp(h*1.4)),smooth(radial));
  };

  // Static complex spectral plane: axes, faint reference rings, dashed unit circle.
  for(const q of [0,.25])arrow(view(-1.32*cos(q*TAU),-1.32*sin(q*TAU)),view(1.32*cos(q*TAU),1.32*sin(q*TAU)),.42,0,.04);
  for(const r of [.52,R])path(t=>view(r*cos(t*TAU),r*sin(t*TAU)),120,r===R?.14:.17,0);
  // Dashed unit circle |lambda| = 1 matching Fig. 1b.
  const dashes=48;
  for(let i=0;i<dashes;i++){
    const a0=i/dashes*TAU,a1=(i+.58)/dashes*TAU;
    path(t=>view(cos(mix(a0,a1,t)),sin(mix(a0,a1,t))),4,.72,0);
  }
  // Subtle ghost reference of the collapsed central core on the base plane.
  path(t=>view(.30*cos(t*TAU),.30*sin(t*TAU)),72,.28,coral);
  for(let i=-16;i<=16;i++){
    const u=i/16*.55;
    dot(view(u,0,h0(u,0)),.26,1.35,coral);
  }

  // Quartic ease-in-out S-curve: gentle slow start, swift fluid outward bloom
  // through the middle, and velvety slow deceleration into the final modes.
  const silk=x=>(x=clamp(x),x<.5?8*x**4:1-pow(-2*x+2,4)/2);

  // Layer 1: Sculpted 3D Gaussian wireframe (orthogonal slices + lifted rings).
  // Morphs smoothly from central bell to multi-modal peaks and valleys.
  const slices=19,seg=52;
  morph(.55,6.25,stage=>{
    const H=stage?h1:h0;
    for(let i=0;i<slices;i++){
      const c=(i/(slices-1)*2-1)*(R*.94);
      const span=sqrt(max(0,R*R-c*c));
      if(span<.12)continue;
      const drawSlice=alongU=>{
        let prev=null,prevH=0;
        for(let j=0;j<=seg;j++){
          const s=(j/seg*2-1)*span;
          const u=alongU?s:c,v=alongU?c:s;
          const h=H(u,v),p=view(u,v,h);
          if(prev){
            const hm=.5*(h+prevH);
            const alpha=.10+.52*sqrt(clamp(hm*1.25));
            line(prev,p,alpha,surfaceHue(stage,u,v,hm));
          }
          prev=p;prevH=h;
        }
      };
      drawSlice(true);
      drawSlice(false);
    }
    // Lifted concentric rings highlight unit-circle modes and interior modes.
    for(const [r,baseA] of [[1.0,.62],[.56,.44]]){
      const steps=84;
      let prev=null,prevH=0;
      for(let j=0;j<=steps;j++){
        const th=j/steps*TAU,u=r*cos(th),v=r*sin(th);
        const h=H(u,v),p=view(u,v,h);
        if(prev){
          const hm=.5*(h+prevH);
          line(prev,p,baseA*(.28+.72*sqrt(clamp(hm*1.3))),surfaceHue(stage,u,v,hm));
        }
        prev=p;prevH=h;
      }
    }
  },silk);

  // Layer 2: Dense 3D Gaussian surface point cloud, staggered radially outward
  // so the center visibly subsides first and pushes energy into interior & rim peaks.
  const grid=86,bands=10;
  const gridPts=Array.from({length:bands},()=>[]);
  for(let i=0;i<=grid;i++){
    const u=(i/grid*2-1)*R;
    for(let j=0;j<=grid;j++){
      const v=(j/grid*2-1)*R;
      const r=hypot(u,v);
      if(r>R)continue;
      const b=min(bands-1,floor(r/R*bands));
      gridPts[b].push([u,v,h0(u,v),h1(u,v)]);
    }
  }
  for(let b=0;b<bands;b++){
    const f=b/(bands-1);
    morph(.48+f*.68,5.75+f*.75,stage=>{
      for(const [u,v,y0,y1] of gridPts[b]){
        const h=stage?y1:y0;
        const alpha=.14+.62*sqrt(clamp(h*1.15));
        const size=1.02+.68*clamp(h*1.25);
        dot(view(u,v,h),alpha,size,surfaceHue(stage,u,v,h));
      }
    },silk);
  }

  // Layer 3: Migrating 3D Gaussian particle cloud. Particles start concentrated
  // in the central Gaussian dome and flow radially outward into both interior
  // and unit-circle spectral modes without chaotic crossing.
  const totalW=spread.reduce((a,m)=>a+m.w,0);
  const pickMode=f=>{
    let acc=f*totalW;
    for(const m of spread){
      if((acc-=m.w)<=0)return m;
    }
    return spread[spread.length-1];
  };
  const count=5600,batches=14;
  const particles=Array.from({length:batches},()=>[]);
  for(let i=0;i<count;i++){
    const m=pickMode((i+.5)/count);
    // Sample target point inside mode m's 2D Gaussian footprint.
    let tu=m.x+m.s*.88*gaussian(),tv=m.z+m.s*.88*gaussian();
    const tr=hypot(tu,tv);
    if(tr>R){tu*=R/tr;tv*=R/tr;}
    const th=Math.atan2(tv,tu);
    // Pair with a laminar origin point in the central Gaussian along the same direction.
    const sr=min(.52,abs(gaussian())*.19+.03*random());
    const su=sr*cos(th)+.035*gaussian(),sv=sr*sin(th)+.035*gaussian();
    const fill=.22+.78*random();
    const y0=h0(su,sv)*fill,y1=h1(tu,tv)*fill;
    const batch=min(batches-1,floor(clamp(m.r/1.05)*batches*.75+(i%batches)*.25));
    particles[batch].push([su,sv,y0,tu,tv,y1,m.r]);
  }
  for(let b=0;b<batches;b++){
    const f=b/(batches-1);
    morph(.45+f*.72,5.95+f*.72,stage=>{
      for(const [su,sv,y0,tu,tv,y1,mr] of particles[b]){
        const u=stage?tu:su,v=stage?tv:sv,y=stage?y1:y0;
        const alpha=stage?.32+.44*clamp(y*1.4):.34+.46*clamp(y*1.1);
        const size=stage?1.25+.52*clamp(y*1.4):1.30+.48*clamp(y*1.1);
        const hue=stage?(mr<.2?coral-.2:mix(coral-.35,violet+.12*clamp(y),smooth(clamp((mr-.25)/.72)))):coral-.18*clamp(y);
        dot(view(u,v,y),alpha,size,hue);
      }
    },silk);
  }

  // Layer 4: Mode eigenvalue anchors on the complex plane + rising peak markers.
  morph(.55,6.15,stage=>{
    const h=stage?h1(0,0):h0(0,0);
    line(view(0,0,0),view(0,0,h),stage?.24:.52,coral);
    mark(view(0,0,h),coral,stage?3.6:5.6,stage?.45:1);
  },silk);
  for(const m of spread){
    if(m.r<.1)continue;
    const peak=h1(m.x,m.z);
    const hue=m.r>.82?violet:mix(coral-.32,violet,.72);
    // Eigenvalue footprint on the complex plane (both interior and unit-circle).
    dot(view(m.x,m.z,0),.68,3.1,hue);
    const delay=clamp(m.r/1.1)*.85;
    morph(1.15+delay,5.75+delay*.85,stage=>{
      const y=stage?peak:h0(m.x,m.z);
      const a=stage?.72:0;
      line(view(m.x,m.z,0),view(m.x,m.z,y),a*.68,hue);
      mark(view(m.x,m.z,y),hue,m.r>.82?4.5:3.9,a*1.15);
    },silk);
  }
}


// Robust diffusion posterior sampling, Fig. 1a. Scalar inverse problem with
// a Gaussian prior, two clean observations and one increasingly large outlier.
// Each cross-section is normalized before plotting its posterior density.
function posterior({path,line,dot,morph,follow}){
  const steps=44,n=122;
  const project=(f,s,h)=>turn([(f-.5)*1.37,-.335+h,.578*(2*s-1)],.186,.81,.065);
  for(const robust of [false,true]){
    const color=robust?violet:coral,peaks=[];
    for(let i=0;i<=steps;i++){
      const s=i/steps;
      const logp=Array.from({length:n+1},(_,j)=>{
        const x=-2.2+8.2*j/n;
        const penalty=r=>.5*r*r/(robust?hypot(1,r/1.16):1);
        return -.5*(x/2.25)**2-2*penalty(x)-penalty(x-12*s);
      });
      const peak=max(...logp);
      const h=logp.map(v=>exp(v-peak)),norm=h.reduce((a,b)=>a+b)*8.2/n;
      const point=(j,a)=>project(j/n,s,h[j]*a*1.22/norm);
      const k=logp.indexOf(peak);
      const delta=.5*(logp[k-1]-logp[k+1])/(logp[k-1]+logp[k+1]-2*peak);
      peaks.push(project((k+delta)/n,s,1.22/norm));
      if(i%4===0){
        path(t=>point(Math.round(t*n),1),n,.28,color);
        if(!robust)line(point(0,0),point(n,0),.14);
      }
      // Two initially coincident ridges separate as contamination grows.
      morph(-1+s*8.32,1.38+s*8.32,u=>{
        for(let j=0;j<=n;j++){
          const p=point(j,1);
          const alpha=(.043+.84*sqrt(h[j]))*(.12+.88*u);
          dot(p,alpha,i%4?1.69:2.04,color);
          if(j)line(point(j-1,1),p,i%4?alpha*.54:alpha,color);
        }
        dot(peaks[i],.94*u,2.57,0);
      });
    }
    const at=t=>spline(peaks,t*steps);
    path(at,steps*2,.6,0);
    follow(.22,8.98,at,color,7.5);
  }
}



// Color-bar readouts of the author's heatmaps in images/publications.
// Each byte is a relative height, not a recovered simulation value. PgMSNN
// uses (x,t) with time upward. PINN uses (t,x) with position upward.
function wave({dot,line,path,morph,mark},shock){
  const raw=shock?'bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1sbW9vbGqW4/v8+/xtbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbWxtj8v3/fv7/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbGxtbW1tbW1veJHJ8P38+/z8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tc4CavOn7/fv8/PttbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1vbW1sbHODm77c9/38+/z7+21tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1vbW1qaGlzhZ+72e78/Pv8/Pv7bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1rZ2RkbYObuNHo9/z7+/z8+/ttbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1sZ2FeX2p9mLLM4PL6/Pv8/Pv7/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1sZ2FbV1hjeJKuxdzr+Pz7+/z8+/v8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbGxsbW1samNcVFBSW2+LpcDU5/L6/Pv8/Pz7+/xtbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbGxsbW1tbGhhVk5ISlRngJ+3z9/v9/v8+/z8+/v7/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbWxsbW1tbWxnXVNIQUNMYHeUsMXa6fT6/Pz7/Pz7+/z8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1sbW1vb29sZlxQRDw8R1ZviqbA1OXv+Pv8+/z8+/v7/PxtbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1vb3FwbWdbT0E5Nz9PZIKcts3e7PX6/Pz7/Pz7+/v8/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1vcHN1dG9nXExBNzI4RVx1lK3F2Ofy+Pz8/Pv8/Pv7/Pz8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tcHR3eHhzbF1PQTcwMT9RbIaju9Lh7vX6/Pz7+/v7+/v8/PxtbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tb3N3en19d21hUUI2LSszSF19mLTJ2+ny+fz8/Pv7+/z8/Pv8/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW91en+AgH1xY1RDNysoLjpUb4+pwtXl7/f7/Pz8+/v7/Pz8+/v8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1xd36DhoaAeGpZSTgsJicyRWaAobjP3uv0+fz8/Pv7+/z8/Pv7+/xtbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbWxsbGxuc3mAh4qKhn1vX0w8LSQiKjxUdZKvxdjn8Pf6/Pz8+/v7/Pz8+/v7/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbWxsbGtsbXR6g4qOj4uDdWZTQDEjICUySmWJo77S4ez0+fv8/Pv7+/v8/Pz7+/v7bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1samlpam1zfYaNkZKQiH1sWkYyJh0eKj1adpmzy9rn8Pf7/Pz8+/v7/Pz8+/v7+/ttbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1sbGlnZ2hsc3yGjpSVlI6CdF9OOScdGyI2S2yIqsDV4u71+fv8/Pz7+/v8/Pz7+/v7+21tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbGlnZGRma3B9hpCVmJiTiXpoU0AsHhkdKkJcfZm4zN7p8vf6/Pz8+/v7/Pz8/Pv7+/v7bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbWtoZGJhYmhveoaPmJycmI+Cb1xGMyIZGCM2UG2OqMTV5e71+fv8/Pz7+/v8/Pz8+/v7+/ttbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbWxqZmNfXV9jbXiDj5ien5yViHlkTzgnGhUbK0Fgfp62z97q8vj6+/z8+/v7+/z8/Pv7+/v7+21tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1vb21saWZfXVtcYGl1go6Zn6GfmpB/bVZBKx0VFSA3UnOQrcLY5e/1+fv8/Pz7+/v8/Pz8+/v7+/z7bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW5vb29vbGlkX1pYWVxncH+Nl6Cjo5+WinRgSTIgFhIbK0ZjhaC6zuDr8vj6+/z8+/v7+/z8/Pz7+/v7/PttbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1vb3Bwb21pZF1YVFRaYW96iZefpaWjnI+AaFM7JxkRFCI3VnSVrsXX5+/1+fv8/Pz7+/v8/Pz8+/v7+/v8/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1vb3BxcXBtamNcVlJSVl5qeIeVoKWopqGXh3VbRC0dEBAZLkdoh6W80d/s9Pj6/Pz8/Pv7+/z8/Pz7+/v7/Pz8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1vb3BzdHRzb2tkXFRQTlJaZnOCkJ6mqqqlnY99aEw3IRQNESE7V3qXs8fZ5/D1+fv8/Pz7+/v8/Pz8+/v7+/v8/PxtbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tb29zdHZ2dXFsZF1UT0tMVmBvfY2apautqqOXh29bPysYDw8YLUtpi6a/0uDr9Pj6+/z8/Pv7+/z8/Pv7+/v8/Pz8/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW9wdHZ4eXh0bmddVExKSlBcanqImKOrrq2on4x6Y0wxHhAMEiA7XXydtcva5+/2+fv8/Pz8+/v8/Pz7+/v7/Pz8/Pz8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1sbW1vcHV4enp6eHBqX1RNSEdLVGZ0hpShqq+vraOXg29VPyQVCw0ZLkxvjavA1OHs9Pj6/Pz8/Pz7/Pz8+/v7+/v8/Pz8/PxtbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1sbGxtb3F1eX1+fXp1bGJXTUhESFFdb3+Qnqqvsq+qno54YUgxGQ0JECI6XH+ct8vb5/D1+fv8/Pz8/Pz8/Pz7+/v7/Pz8/Pz8/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1sbGxsbG9xdnp/gIB+eG9kWk5HQ0RLWWh8i5ymr7OyraWVgmtTOSQQCAwZMUxvkavE1ePs9Pj7/Pz8/Pz8/Pz8+/v7+/v8/Pz8/Pz8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbGxqamxtcHZ8gIODgH1zaFtRSEFBR1Jic4eXpa6ztLKqn4t3XEQrGQsHESJAXYChuM/d6fD3+fv8/Pz8/Pz8/Pz7+/v7+/z8/Pz8/PxtbW1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbGxqaWlqbXB3fICGhoV/d2xfUklBQENMW21+k6Gts7e1r6OWgGpONyAQBgsZMVFvkq7E1uPu9Pj6/Pz8/Pz8/Pz8/Pv7+/v7/Pz8/Pz8/G1tbW1tbW1tbW1tbW1tbW1tbW1tbW1tbWxqaGdnaGxvdn2Ch4iHg3pvYVRJQT0/R1ZneoyfqrO3t7OqnIpzWkApFAgGECZBY4KivM/f6fH3+fv8/Pz8/Pz8/Pz7+/v7+/v8/Pz8/Pz8bW1tbW1tbW1tbW1tbW1tbW1tbW1tbWxsaWdkZGZpb3Z9g4iLioZ/c2dYTEE8O0JOYHGGl6iyt7m3sKOSf2VMMR0NBgsZMlB0kq/H1+bu9Pj6+/z8/Pz8/Pz8/Pv7+/v7+/v8/Pv7/PxtbW1tbW1tbW1tbW1tbW1tbW1tbW1samhkY2NkaG10fYKJjIyKgnhqXE5DOzo9SVhsfpKhsLe6urSrnIhzVz8kEgYGECRCYYahvNDf6vH3+fv8/Pz8/Pz8/Pz8/Pz8+/v7+/v7+/v7/G1tbW1tbW1tbW1tbW1tbW1tbW1tbGpnZGBfYGRsc32DiY2OjIZ6b19SRTw3OkJTY3iLn6u3uru5sKOTfGRILxkKBAgbMlR0lq/H2Obv9Pj6+/z8/Pz8/Pz8/Pz8/Pz8+/v7+/v7+/v7bW1tbW1tbW1tbW1tbW1tbW1tbWxqZ2NfXV1iaHB6g4qOkI+KgHFkVEk9Nzc8Sl1vhpeos7q8u7eqnIdvVjghDwUFDydCZYalvNDg6vL1+fv7/Pz8/Pz8/Pv8/Pz8/Pz7+/v7+/v7+/ttbW1tbW1tbW1tbW1tbW1tbW1samdjXVtbXmZteICJj5GQjIN4aFpKQDc2OUNUanyQoa+3vL66sqOSfGBHKhYHAggXNlN3lbLF2Obu9Pj6+/z8/Pz8/Pz8+/z8/Pz8/Pz7+/v7+/v7+2lrbGxtbW1tbW1tbW1ub3Bwb2xnYF1ZWFpfaG98hoyQkY+Jf3NhVEY7Nzc/Sltwhpelsri8u7euoY92WT8kEAICDyJDY4aivM7e6O/1+Pn6+vr5+fn5+fn5+vr6+vr6+vr6+vr7+/z8ZGhqbGxsbGxsbGxtbW9xc3Nva2RfW1hYXGJsd4CJj5KSjod6b15SRDo3OEFQY3iKnKawtri3sqmZh21PNhoLAgYXLlFvkavC0t/p7/P19/f39/j4+Pj4+Pj5+fj4+Pj4+Pf4+Pj5+vphZGZnaGhoaGlpamxtcHNzcG1oYl1aWFpfaHN+h42SlJKMhXhsXFBCOjc6RVRofo2dpq+0t7WvppR/YkMrFAYDDCA5XXqZsMXT3+fs7/L09PX19fX19fX19fX19PT09PT09fX19/n7/F9jZmdoaGhoaGlrbW9zdHNvbGZgW1hYW2RteoKKjpKSj4iAdGhWSTw3OkFQX3OGlKGpsLW3tq+jjXVXOCAMBAcVLEdqhqO3ydXf5+ru7/Dx8vLz8vLy8vDw8PDw8PDw8fLy9PX4+/z6X2JkZmdnZ2dnaWxvc3V1c21oYVtXV1pha3N9g4qNkJCNhn5vY1JGOzk9RlVkeImXo6uyt7m3rZ+Jb1EzHQsGDh05VHWTrb7O19/n6u7v8PHy8vLy8vHw8PDw8PDw8vLy8vT3+v3//vQ=':'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQMDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDAwMDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDAwMDAwMGAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAwMDAwMGBgYIAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAwMDAwMGBgYGCAgKAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAwMDAwMDBgYGCAgKCwsMAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQMDAwMDBgYGCAgICgsLDQ4QAQEBAQEBAQEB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';
  const data=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));
  const nx=shock?104:81,nt=shock?49:57;
  const field=(i,j)=>data[i*nx+j]/255;
  const at=(i,j,h)=>{
    const u=j/(nx-1)-.5,v=i/(nt-1)-.5;
    return shock?turn([1.21*u,.732*(h-.464),-1.12*v],.586,.807,-.116)
      :turn([1.275*v,.789*h-.241,-1.03*u],.555,.804,-.036);
  };
  for(let i=0;i<nt;i++){
    const t=i/(nt-1);
    const slice=shock?(i===0||i===nt-1):[21,28,35].includes(i);
    const outline=shock?(i===0?0:violet):[coral,rose,violet][(i-21)/7];
    function trace(j){
      return at(i,j,field(i,j));
    }

    if(shock){
      // A fixed step evolves into a widening train of dispersive oscillations.
      if(i%4===0)path(u=>trace(Math.round(u*(nx-1))),nx-1,.17,0);
    }else{
      // A color-coded plane and the three profiles at t = −0.5, 0 and 0.5.
      for(let j=0;j<nx;j++){
        const v=field(i,j);
        dot(at(i,j,0),.108+.55*v,1.83,-.065-.86*v);
      }
      if(i%7===0)line(at(i,0,0),at(i,nx-1,0),.17);
      for(const j of [0,nx-1]){
        const p=at(i,j,0);
        for(const sign of [-1,1])line(add(p,[-.008,sign*.008,0]),add(p,[.008,-sign*.008,0]),.67);
      }
    }
    const start=shock?-1+t*9.13:.46+t*6;
    morph(start,start+(shock?1.47:3.09),u=>{
      for(let j=0;j<nx;j++){
        const h=field(i,j),gain=shock?1:u,visible=shock?(.074+.926*u):(.08+.92*u);
        const p=at(i,j,h*gain),color=-(.966-.894*h);
        const ink=slice?outline:color;
        dot(p,visible*(slice?.96:shock?.74:.48),slice?2.41:1.54,ink);
        if(j){
          const q=at(i,j-1,field(i,j-1)*gain);
          line(p,q,visible*(slice?.94:shock?.48:.27),ink);
          dot(blend(p,q,.5),visible*(slice?.87:.44),slice?1.98:1.23,ink);
        }
        if(i&&j%4===0){
          const q=at(i-1,j,field(i-1,j)*gain);
          line(p,q,visible*(shock?.35:.2),color);
        }
      }
    });
    if(!shock&&slice){
      const j=Array.from(data.subarray(i*nx,(i+1)*nx)).indexOf(max(...data.subarray(i*nx,(i+1)*nx)));
      morph(start,start+3.09,u=>mark(at(i,j,field(i,j)*u),outline,6,.95*u));
    }
  }
}
function dispersive(tools){wave(tools,true)}
function soliton(tools){wave(tools,false)}


// MSTCN-VAE. Follow a subtle gesture through temporal filters, a compact
// code, then reconstruction. The selected joints are schematic. Different
// sample spacings on each stream depict temporal convolution at several scales.
function gesture({dot,line,mark,path,morph,random}){
  const wrist=[0,-.553,0];
  function pose(t){
    const base=[[-.072,-.36,.053],[-.174,-.072,-.023],[-.048,-.035,-.037],[.076,-.057,-.032],[.185,-.12,-.005]];
    const lengths=[[.145,.131,.109],[.216,.128,.098],[.239,.159,.105],[.225,.143,.095],[.173,.097,.082]];
    const spread=[-.813,-.168,.008,.14,.328];
    return base.map((root,finger)=>{
      let p=root;
      const points=[wrist,p];
      lengths[finger].forEach((len,j)=>{
        const s=spread[finger]+(finger===0?.146*j:0);
        const curl=finger===0?.43+.235*t:finger===1?.14+.4*j*t+.48*t:.12+.065*j+.019*finger;
        p=add(p,[sin(s)*cos(curl),cos(s)*cos(curl),sin(curl)],len);
        points.push(p);
      });
      return points;
    });
  }
  const frame=(side,p)=>{
    const [x,y,z]=turn(p,-.15,.22,-.117);
    return [side*.502+.029+.904*x,side*.179+y,z];
  };
  function skeleton(side,t,a,detail){
    const h=side<0?coral:violet;
    for(const [finger,chain] of pose(t).entries()){
      let p=frame(side,wrist);
      for(let i=1;i<chain.length;i++){
        const q=frame(side,chain[i]),r=(i===1?.033:.027-i*.002)*(finger===0?1.17:1);
        line(p,q,a,0);
        if(detail){
          const axis=norm(sub(q,p)),v=norm(cross(axis,[0,0,1])),w=cross(axis,v);
          for(let j=0;j<17;j++){
            const s=j/16;
            for(let k=0;k<9;k++){
              const angle=(k+.49*(j%2))*TAU/9;
              const d=r*(1-.32*sin(PI*s));
              dot(add(add(blend(p,q,s),v,d*cos(angle)),w,d*sin(angle)),a*.54,1.38,h);
            }
          }
          mark(q,i===4?h:0,i===4?5.8:3.85,a);
        }else dot(q,a,3.1,h);
        p=q;
      }
    }
    mark(frame(side,wrist),0,6,a);
  }
  for(const side of [-1,1]){
    for(const t of [0,.32,.65,1])skeleton(side,t,.19,false);
    for(const [finger,chain] of pose(0).entries()){
      const tip=t=>frame(side,pose(t)[finger][chain.length-1]);
      path(tip,32,.56,side<0?coral:violet);
    }
    morph(side<0?.21:6.75,side<0?3.48:10,t=>skeleton(side,t,side<0?1:.13+.87*t,true));
  }
  const code=q=>turn([0,.452*q,0],0,0,-.197);
  // Filter banks use three different temporal strides around each gesture.
  for(let k=0;k<9;k++){
    const q=k/4-1,point=code(q*.38);
    const left=add(frame(-1,[-.025,.361*q,0]),[0,0,-.1]);
    const right=add(frame(1,[-.025,.361*q,0]),[0,0,-.1]);
    const flow=t=>{
      const s=abs(2*t-1),p=blend(point,t<.5?left:right,s);
      return add(p,[.0,.028*sin(TAU*t*(3+k%3))*sin(PI*s),.14*sin(PI*s+q)]);
    };
    path(flow,85,.18);
    const count=8*2**(k%3);
    for(let j=1;j<count;j++)dot(flow(j/count),.56,2.26,j<count/2?coral:violet);
    for(let j=0;j<6;j++){
      const delay=2.2+k*.118+j*.076;
      for(let side=0;side<2;side++){
        morph(delay+side*3,delay+3+side*3,u=>{
          const t=(side+u)*.5,p=flow(t);
          for(let v=0;v<10;v++){
            const r=random()-.5,a=random()*TAU;
            const visible=side?1-u:u;
            dot(add(p,[r*.054,.017*sin(a),.025*cos(a)]),.31*visible,1.39,side?violet:coral);
          }
        });
      }
    }
    mark(point,0,4.3);
  }
  for(let j=0;j<4;j++)path(t=>add(code((2*t-1)*.42),[(j-1.5)*.012,0,.034*sin(TAU*t)]),64,.32);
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
const list=$('.pub-list'),rows=all('.pub-list li'),orbitLabel=$('#orbit'),relief=$('#relief');
const variants=all('#relief button'),visualsButton=$('#visuals');
const flowZoom=$('#flow-zoom');
const cvMenu=$('.cv-menu'),cvTrigger=$('.cv-trigger');
if(cvMenu&&cvTrigger){
  let lastPointer='mouse';
  const setCvOpen=open=>{
    cvMenu.dataset.open=open?'true':'false';
    cvTrigger.setAttribute('aria-expanded',String(open));
  };
  cvTrigger.addEventListener('pointerdown',e=>{lastPointer=e.pointerType||'mouse'});
  cvTrigger.addEventListener('click',e=>{
    if(lastPointer!=='mouse'||mobile.matches){
      e.preventDefault();
      setCvOpen(cvMenu.dataset.open!=='true');
    }
  });
  cvMenu.addEventListener('click',e=>{
    if(e.target.closest('.cv-pop a'))setCvOpen(false);
  });
  document.addEventListener('pointerdown',e=>{
    if(cvMenu.dataset.open==='true'&&!cvMenu.contains(e.target))setCvOpen(false);
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&cvMenu.dataset.open==='true'){
      setCvOpen(false);
      cvTrigger.focus({preventScroll:true});
    }
  });
}
let focused=false,readingPosition=0;
function showFigure(enlarge){
  if(enlarge===focused)return;
  cancelMove();
  cancelSelection();
  if(enlarge)readingPosition=page.scrollTop;
  focused=enlarge;
  if(enlarge)app.dataset.focus=active==='about'?'flow':'paper';
  else delete app.dataset.focus;
  const noun=active==='about'?'probability flow':'figure';
  flowZoom.title=focused?'Return to page':'Enlarge '+noun;
  flowZoom.setAttribute('aria-label',flowZoom.title);
  if(!focused){page.scrollTop=readingPosition;pin(selectedSection)}
  layout();
}
flowZoom.addEventListener('click',()=>showFigure(!focused));
document.addEventListener('keydown',e=>{
  if(focused&&e.key==='Escape'){showFigure(false);flowZoom.focus({preventScroll:true})}
});

// Stable paper IDs connect the project cards and the archive. The five
// general presets remain available for new work and standalone projects.
const imageSource=name=>'https://wenxuan52.github.io/images/publications/'+name+'.png';
const papersById=new Map([
  ['agentic-ttpo',{
    name:'Agentic TTPO',preset:'arm',draw:repair,speed:2.05,
    source:'https://arxiv.org/pdf/2612.05579#page=5',credit:'Fig. 3',
    key:[['ink','Prefix'],['pink','Local edit'],['blue','Policy resumes']],
    detail:'The first reach misses the handle. An agent replays the same prefix and changes only the approach. The policy takes over at contact and swings the lid open. This is a schematic of the swivel-lid task.'
  }],
  ['mbdpo',{
    name:'MBDPO',preset:'knot',draw:denoise,speed:2.25,
    source:imageSource('mbdpo'),credit:'Fig. 2',
    key:[['coral','Noise'],['wire','Behavior'],['blue','Guided actions']],
    detail:'Each strand is a candidate action sequence. As noise clears, the strands gather along routes with high predicted returns and good support in the data. In this sketch, the bottom route scores highly but has little support.'
  }],
  ['fisher-decorator',{
    name:'Fisher Decorator',preset:'surface',draw:decorate,speed:2.1,
    source:imageSource('fisher-decorator'),credit:'Fig. 1',
    key:[['coral','Behavior'],['ellipse','Fisher metric'],['blue','Refined']],
    detail:'The ellipses show equal-cost steps under a local Fisher metric. Even with the same reward gradient, the preferred displacement changes with the shape of the action distribution.'
  }],
  ['information-koopman',{
    name:'Information Koopman',preset:'attractor',draw:spectrum,speed:1.55,
    source:imageSource('infokoopman'),credit:'Fig. 1',
    key:[['coral','Collapsed center'],['blue','Spread spectrum']],
    detail:'The 3D Gaussian density starts collapsed near the origin of the complex plane. Adding von Neumann entropy spreads information outward into conjugate spectral modes both inside the disk and along the unit circle.'
  }],
  ['diffusion-posterior',{
    name:'RDP-DPS',draw:posterior,
    source:imageSource('diffusion-posterior'),credit:'Fig. 1',
    key:[['coral','Standard DPS'],['blue','RDP-DPS']],
    detail:'One of three observations drifts away from the other two. In this scalar example, the standard posterior follows the outlier. RDP-DPS downweights large residuals to limit their influence.'
  }],
  ['pgmsnn',{
    name:'PgMSNN',draw:dispersive,
    source:imageSource('PgMSNN'),credit:'Heatmap',
    key:[['ink','Initial step'],['blue','Wave train']],
    detail:'Time runs from the black step to the blue profile. Successive slices show the step developing a dispersive wave train. Heights are estimated from the color scale of the published heatmap.'
  }],
  ['mstcn-vae',{
    name:'MSTCN-VAE',draw:gesture,
    source:imageSource('mstcn-vae'),credit:'Architecture',
    key:[['coral','Gesture'],['ink','Latent code'],['blue','Reconstruction']],
    detail:'A small finger movement is sampled at several time scales. The encoder compresses the joint sequence into a latent code and the decoder reconstructs the gesture. The pose illustrates the process.'
  }],
  ['pinn',{
    name:'MNLS · PINN',draw:soliton,
    source:imageSource('PINN'),credit:'Heatmap',
    key:[['coral','t = −0.5'],['pink','t = 0'],['blue','t = 0.5']],
    detail:'A physics-informed network reconstructs the traveling pulse. The three highlighted profiles follow the soliton across the domain. Relative amplitudes are estimated from the original heatmap.'
  }]
]);
const presets=new Map([
  ['about',[probabilityFlow,'A Gaussian cloud flows into a curved distribution. The mesh shows a time slice with three local metric ellipses.']],
  ['arm',[()=>build(arm),'A robot arm and three illustrative paths to a cube.']],
  ['knot',[()=>build(knot),'Illustrative paths winding around a knotted mesh.']],
  ['surface',[()=>build(surface),'Three local movements across a curved sheet.']],
  ['landscape',[landscape,'Relative energy derived from the ALGD paper, with illustrative descent paths.']],
  ['attractor',[()=>build(attractor),'A point following the two wings of a simulated Lorenz attractor.']],
  ['orbits',[()=>orbits(max(1,rows.length)),'One orbit per publication, with the current paper in color.']]
]);
const cache=new Map();
function scene(id){
  if(!cache.has(id)){
    const figure=papersById.get(id);
    const item=figure?illustration(figure.draw,figure.speed):presets.get(id)[0]();
    item.elapsed=0;
    cache.set(id,item);
  }
  return cache.get(id);
}
function figureFor(node){
  if(node===intro)return 'about';
  if(node===papers||node.parentElement===list)return 'orbits';
  const {paper:id,scene:preset}=node.dataset;
  if(papersById.has(id)&&(papersById.get(id).preset||'surface')===preset)return id;
  return presets.has(preset)?preset:'surface';
}

let render;
try{render=painter(canvas)}
catch(err){
  const fresh=canvas.cloneNode(false);
  canvas.replaceWith(fresh);
  canvas=fresh;
  render=painter(fresh,true);
}
let visuals=true;
try{visuals=localStorage.getItem('wy:visuals')!=='off'}catch(_){}
let paper=0,highlight=-1,augmentation=1,change=null;
let dark=false,paused=reduce.matches,onScreen=true;
let active='about',display=scene(active).points,mesh=scene(active).lines,amount=1;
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

// Selection belongs to the article, not the shape. The same figure can
// appear in Projects and Publications without losing its place or replaying.
const figureHead=$('.figure-head'),figureKey=$('.figure-key'),figureDetail=$('.figure-detail');
const motionButton=$('#motion');
const number=n=>String(n).padStart(2,'0');
let selectedSection=intro,pendingSection=null,pendingTimer=0,pendingHover=false;
let pinned=null,pinnedAt=0,lastScroll=-Infinity;
function showLabels(row){
  const fig=papersById.get(active),inList=row>=0||selectedSection===papers;
  const counter=row<0?'':number(row+1)+' / '+number(rows.length);
  cards.forEach(node=>node.classList.toggle('current',node===selectedSection));
  const lit=visuals?row:-1;
  if(highlight!==lit){
    if(highlight>=0){
      rows[highlight].classList.remove('lit');
      rows[highlight].querySelector('.show-figure')?.removeAttribute('aria-current');
    }
    highlight=lit;
    if(lit>=0){
      rows[row].classList.add('lit');
      rows[row].querySelector('.show-figure')?.setAttribute('aria-current','true');
    }
  }
  const where=active==='about'?0:inList?2:1;
  nav.forEach((node,i)=>{
    if(i===where)node.setAttribute('aria-current','location');
    else node.removeAttribute('aria-current');
  });
  flowZoom.hidden=active!=='about'&&!fig;
  flowZoom.title=fig?'Enlarge figure':'Enlarge probability flow';
  flowZoom.setAttribute('aria-label',flowZoom.title);
  relief.hidden=active!=='landscape';
  orbitLabel.hidden=active!=='orbits'||row<0;
  if(!orbitLabel.hidden)orbitLabel.textContent=counter+'   ·   '+rows[row].querySelector('.meta').textContent;
  figureHead.hidden=figureKey.hidden=!fig;
  frame.toggleAttribute('data-figure',!!fig);
  if(fig){
    $('.figure-number').textContent=counter;
    $('.figure-name').textContent=fig.name;
    const link=$('.figure-source');
    link.href=fig.source;
    link.textContent=fig.credit+' ↗';
    link.setAttribute('aria-label',fig.name+' · Open the original figure in a new tab');
    figureKey.replaceChildren(...fig.key.map(([ink,text])=>{
      const item=document.createElement('span');
      item.dataset.ink=ink;
      item.textContent=text;
      return item;
    }));
    figureDetail.textContent=fig.detail;
  }
  const description=fig ? fig.name+'. '+fig.detail : presets.get(active)[1];
  canvas.setAttribute('aria-label',description+' Drag or use the arrow keys to rotate.');
  updateMotionButton();
}
function cancelSelection(){
  clearTimeout(pendingTimer);
  pendingSection=null;
  pendingHover=false;
}
function settle(section,hover=false){
  if(pendingSection===section&&pendingHover===hover)return;
  cancelSelection();
  if(section===selectedSection)return;
  if(!visuals){select(section);return}
  pendingSection=section;
  pendingHover=hover;
  pendingTimer=setTimeout(()=>select(section),hover?220:120);
}
function select(section,immediate=false){
  cancelSelection();
  if(section===projects)section=cards[0]||papers;
  if(section===papers)section=rows[0]||papers;
  if(section===selectedSection&&!immediate)return;
  if(localReplay&&section!==selectedSection){paused=true;localReplay=false}
  selectedSection=section;
  const row=rows.indexOf(section),id=figureFor(section),prior=active;
  active=id;
  paper=max(0,row);
  const target=scene(id);
  if(paused&&target.duration)target.elapsed=target.duration;
  showLabels(row);
  if(id===prior&&!immediate){queue();return}
  if(immediate||paused||!visuals){
    print=id==='about'?1:0;
    transition=null;display=target.points;mesh=target.lines;amount=1;
  }else{
    advance(target);
    // If the reader changes direction, start from the partially morphed cloud.
    const direct=!!target.duration&&!!scene(prior).duration;
    transition={from:display===scratch?display.slice():display,to:target.points,
      direct,fromPrint:print,prev:mesh,next:target.lines,opacity:amount,start:performance.now()};
  }
  if(visuals)render.resize();
  aimX=aimY=0;
  queue();
}
function advance(item){
  if(item.duration)return item.update(item.elapsed);
  return item.update(spin,active==='landscape'?augmentation:paper);
}
function updateMotionButton(){
  const item=scene(active);
  const done=!!item.duration&&item.elapsed>=item.duration;
  const action=done?'Replay figure':paused?'Resume motion':'Pause motion';
  if(motionButton.title===action)return;
  motionButton.title=action;
  motionButton.setAttribute('aria-label',action);
  motionButton.dataset.paused=String(paused);
  motionButton.toggleAttribute('data-replay',done);
}

function dissolve(t){
  const {from,to,prev,next,opacity,fromPrint,direct}=transition;
  print=mix(fromPrint,active==='about'?1:0,smooth(t));
  if(t>=1){ transition=null;display=to;mesh=next;amount=1;return }
  mesh=t<.5?prev:next;
  amount=t<.5?opacity*(1-smooth(t/.25)):smooth((t-.69)/.31);
  const angle=2.38*t, ca=cos(angle),sa=sin(angle);
  for(let i=0,j=0;i<scratch.length;i+=6,j+=4){
    const delay=.115*velocity[j+3]+.068*clamp(.5+from[i+1]*.58);
    const u=smooth((t-delay)/.817);
    const v=4*u*(1-u),k=v*(direct?.19:.86),remain=1-(direct?.19:.99)*v*v;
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

// Keep the first and last items reachable even if several papers fit at once.
function readingRow(){
  if(!rows.length)return papers;
  const top=page.getBoundingClientRect().top+exposedTop();
  const height=page.clientHeight-exposedTop();
  const tail=page.scrollHeight-page.clientHeight-page.scrollTop;
  const travelled=top+min(76,max(20,height*.09))-papers.getBoundingClientRect().top;
  const progress=clamp(travelled/max(1,travelled+tail));
  const center=el=>{const rect=el.getBoundingClientRect();return rect.top+rect.height/2};
  const line=mix(center(rows[0]),center(rows.at(-1)),progress);
  let index=0;
  for(let i=1;i<rows.length;i++){
    if(rows[i].getBoundingClientRect().top>line)break;
    index=i;
  }
  return rows[index];
}
function pin(section){
  pinned=section;
  pinnedAt=page.scrollTop;
}
rows.forEach(row=>{
  // Publications uses the orbits sculpture: hovering, clicking or focusing any
  // row immediately highlights its corresponding orbit without switching scenes.
  row.addEventListener('pointerenter',e=>{
    if(visuals&&!navigating&&e.pointerType==='mouse')select(row);
  });
  row.addEventListener('click',e=>{
    if(visuals&&!e.target.closest('a'))select(row);
  });
  row.addEventListener('focusin',e=>{
    if(!visuals||!e.target.matches(':focus-visible'))return;
    select(row);
    pin(row);
    requestAnimationFrame(()=>{if(row.contains(document.activeElement))pin(row)});
  });
});

variants.forEach((button,i)=>button.addEventListener('click',()=>{
  variants.forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)));
  change={start:performance.now(),from:augmentation,to:i};
  queue();
}));
function paint(){
  if(!visuals)return;
  const item=scene(active);
  // Freeze a completed plate. The reader can still turn it or replay it.
  const drift=item.duration?sin(TAU*item.elapsed/item.duration):0;
  const yaw=offsetX+(item.duration?.043*drift:sin(spin*.65)*(active==='about'?.085:.135));
  const pitch=offsetY+(item.duration?.017*drift:sin(spin*.9)*.047);
  const changed=advance(item);
  const meshChanged=!!transition||changed||active==='orbits'||active==='landscape';
  render.draw(display,mesh,amount,yaw,pitch,meshChanged,item.duration?0:spin,print);
}
function tick(time){
  request=0;
  if(document.hidden||!onScreen)return;
  if(geometryDirty)measure();
  if(!visuals)return;
  const item=scene(active);
  const moving=()=>abs(offsetX-aimX)+abs(offsetY-aimY)>.0008;
  const step=!paused||transition||change||drag||moving()?12:31;
  if(dirty||time-lastPaint>=step){
    const dt=min(64,max(0,time-previous));previous=time;
    if(!paused){
      spin+=dt*.001;
      if(item.duration&&!transition){
        item.elapsed=min(item.duration,item.elapsed+dt*.001*(item.speed||1));
        if(item.elapsed===item.duration)updateMotionButton();
      }
    }
    if(change){
      const t=paused?1:clamp((time-change.start)/520);
      augmentation=mix(change.from,change.to,smooth(t));
      if(t===1)change=null;
    }
    if(transition)dissolve(clamp((time-transition.start)/(transition.direct?780:680)));
    const k=paused?1:1-exp(-dt/(pointer?42:134));
    offsetX=mix(offsetX,aimX,k);offsetY=mix(offsetY,aimY,k);
    if(!moving()){offsetX=aimX;offsetY=aimY}
    paint();lastPaint=time;dirty=false;
  }
  const playing=!paused&&(!item.duration||item.elapsed<item.duration);
  if(!request&&(playing||transition||change||moving()))request=requestAnimationFrame(tick);
}

function toggleMode(to){
  dark=to;
  app.dataset.tone=dark?'dark':'light';
  const b=$('#theme');
  b.setAttribute('aria-pressed',String(dark));
  b.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');
  render.colors(dark);queue();
}
let localReplay=false;
function motion(value){
  paused=value;
  if(paused&&transition)dissolve(1);
  updateMotionButton();
  queue();
}
$('#theme').addEventListener('click',()=>toggleMode(!dark));
motionButton.addEventListener('click',()=>{
  const item=scene(active);
  if(item.duration&&item.elapsed===item.duration){
    localReplay=localReplay||paused;
    item.elapsed=0;
    motion(false);
  }else motion(!paused);
});
reduce.addEventListener('change',()=>{
  localReplay=false;
  if(reduce.matches)for(const item of cache.values())if(item.duration)item.elapsed=item.duration;
  motion(reduce.matches);
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue()});
if('IntersectionObserver' in window){
  new IntersectionObserver(([e])=>{onScreen=e.isIntersecting;if(onScreen)queue()}).observe(app);
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();onScreen=false});
canvas.addEventListener('webglcontextrestored',()=>{render=painter(canvas);render.resize();render.colors(dark);onScreen=true;queue()});
const boundYaw=x=>active==='about'||papersById.has(active)?clamp(x,-.51,.51):clamp(x,-1.1,1.1);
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
  // Drive silky scroll-linked fade/lift between the full-screen About hero and Projects.
  const heroSpan=max(160,introHeight*.72);
  const heroOut=reduce.matches||!visuals?0:smooth(scroll/heroSpan);
  const cueAlpha=reduce.matches?1:1-smooth(scroll/max(70,introHeight*.22));
  const projTop=projects.getBoundingClientRect().top-limit;
  const projectsIn=reduce.matches||!visuals?1:smooth((area*1.02-projTop)/max(180,area*.64));
  app.style.setProperty('--hero-out',heroOut.toFixed(4));
  app.style.setProperty('--cue-alpha',cueAlpha.toFixed(4));
  app.style.setProperty('--projects-in',projectsIn.toFixed(4));
  if(visuals&&!mobile.matches){
    const space=h-head;
    // The sticky column rises when the footer comes into view. Preserve
    // headroom for the source link as well as space below for the legend.
    const raised=max(0,limit-panel.getBoundingClientRect().top);
    frame.style.setProperty('--fit',max(176,space-raised-39)+'px');
    const start=min(0,max((introHeight-space)*.5-7,(frame.offsetHeight-space)*.5+13));
    const reading=min(0,(max(654,frame.offsetHeight+108)-space)*.5);
    const floorLift=raised+(frame.offsetHeight-space)/2+17;
    const lift=mix(start,reading,smooth(scroll/introHeight));
    frame.style.setProperty('--lift',(frame.hasAttribute('data-figure')?max(floorLift,lift):lift).toFixed(2)+'px');
  }
  if(navigating)return;
  if(pinned&&abs(scroll-pinnedAt)<2)return;
  pinned=null;
  // In portrait view several cards fit onscreen. Do not skip an entire short card
  // just because the bottom section is already visible.
  const anchor=min(76,max(20,area*.09));
  const cutoff=limit+min(anchor+146,area*.38);
  let next=intro;
  if(projects.getBoundingClientRect().top<limit+min(area*.62,480)&&scroll>min(120,introHeight*.22)){
    next=cards[0]||papers;
    for(let i=1;i<cards.length;i++){
      const top=cards[i].getBoundingClientRect().top;
      if(top<cutoff+6&&cards[i-1].getBoundingClientRect().top<limit)next=cards[i];
    }
    if(papers.getBoundingClientRect().top<limit+min(area*.46,anchor+186)&&(!cards.length||cards.at(-1).getBoundingClientRect().top<limit))next=papers;
  }
  if(scroll<6)next=intro;
  if(next===papers&&active==='orbits')select(readingRow());
  else settle(next===papers?readingRow():next);
}
function layout(){
  if(visuals)render.resize();
  geometryDirty=true;queue();
}
new ResizeObserver(layout).observe(page);
new ResizeObserver(layout).observe(canvas);
page.addEventListener('scroll',()=>{lastScroll=performance.now();geometryDirty=true;queue()},{passive:true});
function cancelMove(){
  if(scrollRequest)cancelAnimationFrame(scrollRequest);
  scrollRequest=0;navigating=false;
}
function focusSection(el,instant=false){
  if(focused)showFigure(false);
  cancelMove();
  const space=page.clientHeight-exposedTop();
  const margin=cards.includes(el)?12:min(76,max(20,space*.09));
  const start=page.scrollTop;
  const end=el===intro?0:clamp(el.getBoundingClientRect().top-page.getBoundingClientRect().top+start-exposedTop()-margin,0,page.scrollHeight-page.clientHeight);
  select(el,instant);
  const finish=()=>{page.scrollTop=end;cancelMove();pin(selectedSection);measure()};
  if(paused||instant||abs(end-start)<2){finish();return}
  navigating=true;
  const t0=performance.now();
  function travel(t){
    const x=clamp((t-t0)/620);
    page.scrollTop=mix(start,end,1-pow(1-x,4));
    if(x<1)scrollRequest=requestAnimationFrame(travel);
    else finish();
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
  if(el===projects||el?.dataset.scene||rows.includes(el))focusSection(el,true);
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
    select(selectedSection,true);pin(selectedSection);
    measure();
  }
  layout();
}
visualsButton.addEventListener('click',()=>setVisuals(!visuals));
setVisuals(visuals,true);
toggleMode(false);motion(paused);render.resize();
const hashTarget=document.getElementById(location.hash.slice(1));
if(hashTarget===projects||hashTarget?.dataset.scene||rows.includes(hashTarget)){
  focusSection(hashTarget,true);
  // The browser may apply its own fragment scroll after the deferred script.
  // Accept that offset without guessing a different row from the viewport.
  window.addEventListener('load',()=>{
    if(hashTarget===document.getElementById(location.hash.slice(1))){
      cancelSelection();
      pin(selectedSection);
    }
  },{once:true});
}
else{select(intro,true);measure()}
paint();
// Prepare only the figures used on this page, one idle turn at a time.
const upcoming=[...new Set([...cards,...rows].map(figureFor))];
function prepare(){
  if(!visuals||document.hidden||!upcoming.length)return;
  scene(upcoming.shift());
  if('requestIdleCallback' in window)requestIdleCallback(prepare,{timeout:1350});
  else setTimeout(prepare,190);
}
setTimeout(prepare,350);

})();
