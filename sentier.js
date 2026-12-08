/* An original alpine landscape. World units are shared by the trail, camera,
   landmarks and the HTML signs. Increasing z moves forwards along the trail. */
(() => {
'use strict';
const chapters=[...document.querySelectorAll('.chapter')];
const atlas=document.querySelector('.atlas');
const canvas=atlas.querySelector('canvas'), ctx=canvas.getContext('2d');
if(!ctx || !chapters.length || typeof HTMLDialogElement==='undefined') return;
const fr=document.documentElement.lang==='fr';
const tr=(a,b)=>fr?a:b;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const tau=Math.PI*2, sin=Math.sin, cos=Math.cos;
const random=n=>{const a=sin(n*78.233+4.3)*43758.5453;return a-Math.floor(a);};
const spacing=32;
const trail=z=>3.8*sin(z*.057)+1.55*sin(z*.122+.4);
const valley=z=>1.15*sin(z*.059)+.5*sin(z*.143);
function ground(x,z){
  const side=Math.abs(x-trail(z));
  const climb=Math.max(0,side-4);
  return valley(z)+.1*sin(x*1.3+z*.32)+climb*(.12+.14*(1+sin(z*.088+x*.17)))+
    Math.max(0,side-11)*(.13+.28*(1+sin(z*.15-x*.19)));
}
let W,H,F,eyeX,eyeY,eyeZ,yaw,horizon;
let lookYaw=0,lookPitch=0,headPoint=null;
let sinYaw=0,cosYaw=1,sinPitch=0,cosPitch=1;
const occluders=[];
let viewRevision=0;
const hitContext=document.createElement('canvas').getContext('2d');
const signSilhouettes=new WeakMap();
function recordOccluder(depth,points){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const x1=Math.min(...xs),x2=Math.max(...xs),y1=Math.min(...ys),y2=Math.max(...ys);
  if(x2<0 || x1>W || y2<0 || y1>H)return;
  const d='M'+points.map(p=>p.x.toFixed(1)+' '+p.y.toFixed(1)).join('L')+'Z';
  occluders.push({depth,x1,x2,y1,y2,d});
}
// The projected outline of a cone is the hull of its tip and base ring.
function hull(points){
  const sorted=points.slice().sort((a,b)=>a.x-b.x || a.y-b.y);
  function half(list){
    const chain=[];
    for(const p of list){
      while(chain.length>1){
        const a=chain.at(-2),b=chain.at(-1);
        if((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)>0)break;
        chain.pop();
      }
      chain.push(p);
    }
    return chain.slice(0,-1);
  }
  return half(sorted).concat(half(sorted.reverse()));
}
function maskPanel(sign,depth,rect){
  const shapes=occluders.filter(o=>o.depth<depth && o.x2>rect.left && o.x1<rect.right && o.y2>rect.top && o.y1<rect.bottom);
  if(!shapes.length){sign.style.maskImage='';signSilhouettes.delete(sign);return;}
  const vb=[rect.left,rect.top,rect.width,rect.height].map(n=>n.toFixed(2)).join(' ');
  const d=shapes.map(o=>o.d).join('');
  signSilhouettes.set(sign,new Path2D(d));
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+vb+'" preserveAspectRatio="none"><mask id="cut" maskUnits="userSpaceOnUse" x="'+rect.left+'" y="'+rect.top+'" width="'+rect.width+'" height="'+rect.height+'"><path fill="white" d="M'+rect.left+' '+rect.top+'h'+rect.width+'v'+rect.height+'h-'+rect.width+'Z"/><path d="'+d+'"/></mask><rect x="'+rect.left+'" y="'+rect.top+'" width="'+rect.width+'" height="'+rect.height+'" fill="white" mask="url(#cut)"/></svg>';
  sign.style.maskImage='url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';
}
function project(x,y,z){
  const dx=x-eyeX,dz=z-eyeZ;
  const forward=dz*cosYaw+dx*sinYaw,dy=y-eyeY;
  const depth=forward*cosPitch+dy*sinPitch;
  const k=F/Math.max(.35,depth);
  return {x:W*.5+(dx*cosYaw-dz*sinYaw)*k,y:horizon-(dy*cosPitch-forward*sinPitch)*k,k,depth};
}
function polygon(pts,fill,stroke,width=1){
  ctx.beginPath();
  pts.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));
  if(fill) {ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
}
function worldPoly(pts,fill,stroke,width){
  const view=pts.map(p=>project(...p));
  const near=.4;
  if(view.every(p=>p.depth<near))return;
  const cut=(i,j)=>{
    const t=(near-view[i].depth)/(view[j].depth-view[i].depth);
    return project(...pts[i].map((v,k)=>lerp(v,pts[j][k],t)));
  };
  if(fill){
    let face=view;
    if(view.some(p=>p.depth<near)){
      face=[];
      for(let i=0;i<pts.length;i++){
        const j=(i+1)%pts.length,inside=view[i].depth>=near;
        if(inside)face.push(view[i]);
        if(inside!==(view[j].depth>=near))face.push(cut(i,j));
      }
    }
    if(face.length<3)return;
    if(exhibits.active){exhibits.face(face,fill);return;}
    polygon(face,fill,stroke,width);return;
  }
  for(let i=1;i<view.length;i++){
    let a=view[i-1],b=view[i];
    if(a.depth<near && b.depth<near)continue;
    if(a.depth<near)a=cut(i-1,i);
    if(b.depth<near)b=cut(i-1,i);
    if(exhibits.active)exhibits.line(a,b,stroke,width);
    else polygon([a,b],null,stroke,width);
  }
}
function circle(x,y,r,fill){ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();}
const colors=(a,b,t)=>a.map((v,i)=>Math.round(lerp(v,b[i],clamp(t))));
const rgb=arr=>'rgb('+arr.join(',')+')';
// The terrain is painted in depth bands. Exhibits need per-pixel depth because
// a rotating view can put either wing, upright or instrument face in front.
function makeExhibitRenderer(){
  const surface=document.createElement('canvas');
  const gl=surface.getContext('webgl',{alpha:true,antialias:true,depth:true});
  let program,buffer,position,color;
  if(gl){
    const shader=(type,source)=>{
      const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);return s;
    };
    program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,
      'attribute vec3 p;attribute vec4 c;varying lowp vec4 tint;void main(){gl_Position=vec4(p.xy*p.z,p.z-0.8,p.z);tint=c;}'));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,
      'precision mediump float;varying lowp vec4 tint;void main(){gl_FragColor=tint;}'));
    gl.linkProgram(program);
    if(gl.getProgramParameter(program,gl.LINK_STATUS)){
      buffer=gl.createBuffer();position=gl.getAttribLocation(program,'p');color=gl.getAttribLocation(program,'c');
    }
  }
  const palette=new Map();
  function rgba(paint){
    if(palette.has(paint))return palette.get(paint);
    let channels;
    if(paint[0]==='#')channels=[1,3,5].map(i=>parseInt(paint.slice(i,i+2),16)/255);
    else channels=paint.slice(paint.indexOf('(')+1,-1).split(',').map((v,i)=>Number(v)/(i===3?1:255));
    if(channels.length===3)channels.push(1);
    if(!paint.startsWith('rgba'))palette.set(paint,channels);
    return channels;
  }
  const opaque=[],transparent=[],fallback=[];
  let collecting=false;
  function face(points,paint){
    if(points.length<3)return;
    const tint=rgba(paint);
    if(!buffer || gl.isContextLost()){
      fallback.push({points,paint,depth:points.reduce((s,p)=>s+p.depth,0)/points.length});return;
    }
    const target=tint[3]<1?transparent:opaque;
    const add=p=>target.push(p.x/W*2-1,1-p.y/H*2,p.depth,...tint);
    for(let i=2;i<points.length;i++){add(points[0]);add(points[i-1]);add(points[i]);}
  }
  function line(a,b,paint,width){
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<.01)return;
    const ox=-dy/len*width/2,oy=dx/len*width/2;
    const corner=(p,side)=>({x:p.x+side*ox,y:p.y+side*oy,depth:p.depth*.99996});
    face([corner(a,1),corner(b,1),corner(b,-1),corner(a,-1)],paint);
  }
  function dot(p,r,paint){
    if(p.depth<.4)return;
    face(Array.from({length:16},(_,i)=>({x:p.x+r*cos(tau*i/16),y:p.y+r*sin(tau*i/16),depth:p.depth*.9999})),paint);
  }
  function draw(model){
    collecting=true;
    try{model();}finally{collecting=false;}
    if(fallback.length){
      fallback.sort((a,b)=>b.depth-a.depth);
      for(const item of fallback)polygon(item.points,item.paint);
      fallback.length=0;return;
    }
    if(!opaque.length && !transparent.length)return;
    if(surface.width!==canvas.width || surface.height!==canvas.height){surface.width=canvas.width;surface.height=canvas.height;}
    gl.viewport(0,0,surface.width,surface.height);gl.useProgram(program);
    gl.depthMask(true);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,3,gl.FLOAT,false,28,0);
    gl.enableVertexAttribArray(color);gl.vertexAttribPointer(color,4,gl.FLOAT,false,28,12);
    function pass(vertices){
      if(!vertices.length)return;
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES,0,vertices.length/7);vertices.length=0;
    }
    gl.disable(gl.BLEND);pass(opaque);
    if(transparent.length){
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);pass(transparent);gl.depthMask(true);
    }
    ctx.drawImage(surface,0,0,W,H);
  }
  return {draw,face,line,dot,get active(){return collecting;}};
}
const exhibits=makeExhibitRenderer();
function exhibitDot(p,r,color){exhibits.dot(p,r,color);}

function sky(){
  const wash=ctx.createLinearGradient(0,0,0,H);
  wash.addColorStop(0,'#98c4c6');wash.addColorStop(.52,'#f8e6bf');wash.addColorStop(1,'#d0cbac');
  ctx.fillStyle=wash;ctx.fillRect(0,0,W,H);
  const skyShift=F*Math.tan(lookPitch),sunBearing=.48-yaw;
  const sunX=W*.5+F*Math.tan(sunBearing), sunY=H*.17+skyShift+sin(eyeZ*.009)*H*.021;
  if(cos(sunBearing)>.2)circle(sunX,sunY,Math.min(W,H)*.057,'#fff2cb');
  // Three distant ridgelines travel at different apparent speeds.
  for(let layer=0;layer<3;layer++){
    const count=72,step=tau*F/count,shift=eyeX*(layer+1)*1.8+yaw*F+eyeZ*(layer+1)*.075;
    const first=Math.floor(shift/step)-2;
    const crest=[];
    for(let i=first;i<first+Math.ceil(W/step)+5;i++) {
      const x=i*step-shift;
      const n=((i%count)+count)%count;
      const crestY=skyShift+H*(.36+layer*.069)-H*(.05+.14*random(n*11+layer*7)+.035*sin(n*1.5));
      crest.push({x,y:crestY});
    }
    const bases=['#9daeb1','#819c9d','#678982'];
    polygon([...crest,{x:crest.at(-1).x,y:H},{x:crest[0].x,y:H}],bases[layer]);
    for(let i=1;i<crest.length-1;i++){
      const p=crest[i], a=crest[i-1], b=crest[i+1];
      if(p.y>a.y || p.y>b.y)continue;
      const ridge={x:p.x+step*.14,y:p.y+H*(.045+layer*.013)};
      polygon([p,b,{x:b.x+step*.38,y:b.y+H*.09},ridge],['#899da4','#708e91','#577c76'][layer]);
      if(layer<2 && p.y<skyShift+H*(.26+layer*.07)){
        polygon([p,{x:lerp(p.x,b.x,.26),y:lerp(p.y,b.y,.26)}, {x:ridge.x,y:ridge.y-H*.019},
          {x:p.x-step*.11,y:p.y+H*.027},{x:lerp(p.x,a.x,.34),y:lerp(p.y,a.y,.34)}],layer?'#d9dacf':'#e5e3d6');
      }
    }
  }
}
function pine(x,z,h,seed){
  const y=ground(x,z), p=project(x,y,z);
  if(p.depth<1.6 || p.x<-p.k*h || p.x>W+p.k*h) return;
  const mist=clamp((p.depth-12)/100)*.8;
  const green=colors([46+Math.round(random(seed)*12),80+Math.round(random(seed+3)*17),69],[132,153,138],mist);
  const shade=(dx,dz)=>[x+dx,ground(x+dx,z+dz)+.018,z+dz];
  worldPoly([shade(-h*.08,0),shade(-h*.73,h*.25),shade(-h*.56,h*.15),shade(-h*1.1,h*.20),shade(-h*.40,-h*.04),shade(h*.08,0)],'rgba(67,83,60,.18)');
  const crown=project(x,y+h*.58,z),trunk=p.k*h*.046;
  const stem=[{x:crown.x-trunk/2,y:crown.y},{x:crown.x+trunk/2,y:crown.y},{x:p.x+trunk/2,y:p.y},{x:p.x-trunk/2,y:p.y}];
  recordOccluder(p.depth,stem);polygon(stem,rgb(colors([86,76,57],[139,145,124],mist)));
  for(let tier=0;tier<3;tier++){
    const top=.58+tier*.21,base=.12+tier*.21,r=h*(.24-tier*.047);
    const ring=[];
    for(let j=0;j<7;j++) {const a=tau*j/7+seed;ring.push([x+r*cos(a),y+h*(base+.04*cos(j*2.7)),z+r*sin(a)]);}
    const tip=[x+.035*h*sin(seed),y+h*top,z];
    recordOccluder(p.depth,hull([tip,...ring].map(v=>project(...v))));
    const faces=ring.map((v,j)=>({z:planarDepth(v[0],v[2])+planarDepth(ring[(j+1)%7][0],ring[(j+1)%7][2]),v,b:ring[(j+1)%7],j})).sort((a,b)=>b.z-a.z);
    faces.forEach(f=>worldPoly([tip,f.v,f.b],rgb(green.map((c,k)=>Math.round(c+(k===2?9:17)*cos(f.j*tau/7+seed-.7))))));
  }
}
const grove=[];
for(let i=0;i<660;i++){
  const z=-70+random(i+29)*430, side=i%2?1:-1;
  // Keep the full approach to a reading stop open on the sign side.
  const h=1.55+random(i+54)*4.8;
  const offset=(side<0?10.8:7.8)+h*.24+random(i+93)*21, x=trail(z)+offset*side;
  if(Math.abs(z-spacing*4)<7 && offset<11)continue;
  grove.push({type:'pine',x,z,h,seed:i});
}
function boulder(x,z,size){
  const y=ground(x,z);
  const v=(a,h,b)=>[x+a*size,y+h*size,z+b*size];
  worldPoly([v(-1,0,0),v(-.45,.64,-.32),v(.23,.82,-.26),v(.6,.12,.43)],'#c4baa1');
  worldPoly([v(.23,.82,-.26),v(.88,.31,-.1),v(.9,.06,.26),v(.6,.12,.43)],'#9e9c85');
}
for(let i=0;i<155;i++){const z=random(i+933)*315-12;grove.push({type:'stone',x:trail(z)+(i%2?1:-1)*(2.1+random(i+231)*11),z,h:.13+random(i+992)*.76});}
// Small flowers mark the clearing; they grow in fixed clusters beside the path.
for(let i=0;i<160;i++){
  const z=spacing*4-12+random(i+882)*27;
  const x=trail(z)+(i%3?1:-1)*(1.85+random(i+624)*4.5);
  grove.push({type:'flower',x,z,h:.12+random(i+933)*.27,seed:i});
}
function flowers(o){
  const {x,z,h,seed}=o;
  if(z-eyeZ>27)return;
  for(let n=0;n<3;n++){
    const dx=x+.2*n,dz=z+.17*sin(n*3+seed),y=ground(dx,dz);
    const p=project(dx,y+h,dz);
    if(p.depth<1||p.x<-9||p.x>W+9)return;
    worldPoly([[dx,y,dz],[dx,y+h,dz]],null,'#778157',.75);
    circle(p.x,p.y,clamp(.05*p.k,.65,2.7),seed%3?'#f4e3a8':'#bc885f');
  }
}
const soil=[171,176,132], meadow=[194,192,147], haze=[147,165,146];
function trackPoint(z,offset=0,lift=.04){const x=trail(z)+offset;return [x,ground(x,z)+lift,z];}
// Paint in camera-depth bands so reversing the view also reverses occlusion.
function planarDepth(x,z){return (x-eyeX)*sinYaw+(z-eyeZ)*cosYaw;}
function groundRow(depth){
  const half=depth*(W*.55/F)+1;
  return Array.from({length:25},(_,j)=>{
    const u=(j/12-1)*half;
    const x=eyeX+depth*sinYaw+u*cosYaw,z=eyeZ+depth*cosYaw-u*sinYaw;
    return [x,ground(x,z),z];
  });
}
function landBand(far,near,depth){
  for(let i=1;i<far.length;i++){
    const a=far[i],b=near[i],c=near[i-1],d=far[i-1];
    const light=clamp(.65-(ground(a[0]+.4,a[2])-a[1])*1.9+.12*sin(a[2]*.16+a[0]*.27));
    const col=rgb(colors(colors(soil,meadow,light),haze,clamp((depth-8)/95)*.89));
    worldPoly([a,b,c,d],col,col,.6);
  }
}
function clipDepth(poly,limit,keepFar){
  const result=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    const da=planarDepth(a[0],a[2]),db=planarDepth(b[0],b[2]);
    const inA=keepFar?da>=limit:da<=limit,inB=keepFar?db>=limit:db<=limit;
    if(inA)result.push(a);
    if(inA!==inB)result.push(a.map((v,k)=>lerp(v,b[k],(limit-da)/(db-da))));
  }
  return result;
}
function visibleRoad(){
  const surface=[],thread=[];
  for(let z=Math.floor(eyeZ)-100;z<=eyeZ+100;z+=1){
    const depth=planarDepth(trail(z),z);
    if(depth< -3 || depth>81)continue;
    for(const [w,color] of [[1.24,'#dfd2b1'],[.052,'#bd4932']]){
      const poly=[trackPoint(z,-w),trackPoint(z,w),trackPoint(z+1,w),trackPoint(z+1,-w)];
      const range=poly.map(v=>planarDepth(v[0],v[2]));
      (w>1?surface:thread).push({poly,color,min:Math.min(...range),max:Math.max(...range)});
    }
  }
  return surface.concat(thread);
}
function bee(cx,cy,cz,s,angle){
  // Ellipsoidal abdomen, thorax and head, banded along the long axis.
  const transform=(x,y,z)=>[cx+s*(x*cos(angle)-z*sin(angle)),cy+s*y,cz+s*(x*sin(angle)+z*cos(angle))];
  const parts=[];
  function shell(x0,rx,ry,rz,shades,rows=12){
    for(let i=0;i<rows;i++){
      const a=i/rows*Math.PI,b=(i+1)/rows*Math.PI;
      for(let j=0;j<12;j++){
        const point=(u,v)=>transform(x0+rx*cos(u),ry*sin(u)*cos(v),rz*sin(u)*sin(v));
        const v=j*tau/12,w=(j+1)*tau/12;
        const pts=[point(a,v),point(b,v),point(b,w),point(a,w)];
        const light=.78+.21*cos(v-.6);
        parts.push({pts,col:rgb(shades(i).map(c=>Math.round(c*light)))});
      }
    }
  }
  const dark=[57,49,42],honey=[153,123,81];
  shell(-.63,.88,.44,.47,i=>i%4<2?dark:honey);
  shell(.35,.52,.52,.48,()=>[151,108,58],7);
  shell(.98,.34,.35,.37,()=>dark,7);

  parts.forEach(f=>worldPoly(f.pts,f.col,f.col,.35));
  if(s>.6){
    const tips=[-.35,.35].map(side=>project(...transform(1.42,.51,side)));
    headPoint=tips[0].x<tips[1].x?tips[0]:tips[1];
  }
  for(const side of [-1,1]){
    const eye=project(...transform(1.13,.10,side*.30));
    exhibitDot(eye,Math.max(1,s*eye.k*.09),'#272923');
    const glint=project(...transform(1.15,.13,side*.315));
    exhibitDot(glint,Math.max(.5,s*glint.k*.018),'#e1c99b');
    // Rotate the entire membrane, veins and measuring points about the thorax.
    const flap=.32+.42*sin(clockSeconds*2.35+cz*.87);
    const shape=(u,v)=>{
      const rib=v*Math.sin(Math.PI*u);
      const span=u*1.69, arch=.16*rib;
      return transform(.33-.75*u+.39*rib,.30+span*sin(flap)+arch*cos(flap),
        side*(.21+span*cos(flap)-arch*sin(flap)));
    };
    for(let j=0;j<16;j++){
      const u=j/16,v=(j+1)/16;
      worldPoly([shape(u,1),shape(v,1),shape(v,-1),shape(u,-1)],'rgba(248,237,196,.66)');
      for(const side of [-1,1])worldPoly([shape(u,side),shape(v,side)],null,'#947b54',.9);
    }
    for(const v of [-.5,.25])worldPoly(Array.from({length:11},(_,i)=>shape(i/10,v)),null,'#a38c64',.8);
    if(s>.6 && side===1){
      const a=shape(.27,-.28), b=shape(.70,.19);
      worldPoly([a,b],null,'#ab432e',1.8);
      for(const v of [a,b]){const p=project(...v);exhibitDot(p,clamp(s*p.k*.026,1.3,4),'#aa3b24');}
    }
    for(let k=1;k<5;k++)worldPoly([shape(k/6,-.66),shape((k+.48)/6,.25),shape((k+.2)/6,.85)],null,'#a38c64',.65);
    worldPoly([transform(1.13,.14,side*.17),transform(1.42,.51,side*.35),transform(1.61,.53,side*.42)],null,'#514431',1.3);
    for(let i=0;i<3;i++)worldPoly([transform(.47-i*.32,-.23,side*.2),transform(.51-i*.35,-.52,side*.49),transform(.25-i*.37,-.64,side*.66)],null,'#514431',1.35);
  }
}
let clockSeconds=0;
function instrument(scene,at,narrow){
  // The instruments are fictional models illustrating each project's purpose.
  const base=narrow?4.8:2.05;
  const point=(x,y,z)=>at(x,base+y,z);
  const plate=(x,y,w,h,fill,z=-.43)=>worldPoly([
    point(x,y,z),point(x+w,y,z),point(x+w,y+h,z),point(x,y+h,z)],fill);
  function block(x,y,z,w,h,d,front,top,side){
    const l=x-w/2,r=x+w/2,f=z-d/2,b=z+d/2;
    worldPoly([point(r,y,f),point(r,y,b),point(r,y+h,b),point(r,y+h,f)],side);
    worldPoly([point(l,y+h,b),point(r,y+h,b),point(r,y+h,f),point(l,y+h,f)],top);
    worldPoly([point(l,y,b),point(l,y,f),point(l,y+h,f),point(l,y+h,b)],side);
    worldPoly([point(l,y,b),point(r,y,b),point(r,y+h,b),point(l,y+h,b)],front);
    worldPoly([point(l,y,b),point(r,y,b),point(r,y,f),point(l,y,f)],side);
    plate(l,y,w,h,front,f);
  }
  function line(a,b,color,weight){worldPoly([point(...a),point(...b)],null,color,weight);}
  const phase=clockSeconds;
  if(scene==='signal'){
    block(0,-.06,0,3.55,1.94,.84,'#586b60','#99a591','#42554a');
    plate(-1.57,.14,2.38,1.47,'#293f38');
    for(let i=1;i<6;i++)line([-1.57+i*.396,.14,-.46],[-1.57+i*.396,1.61,-.46],'#537467',.6);
    for(let j=1;j<4;j++)line([-1.57,.14+j*.367,-.46],[.81,.14+j*.367,-.46],'#537467',.6);
    const wave=u=>point(-1.49+2.21*u,.84+.32*sin(u*12)+.16*sin(u*27),-.48);
    worldPoly(Array.from({length:61},(_,i)=>wave(i/60)),null,'#f8cb7c',2);
    const cursor=project(...wave((phase*.21)%1));
    exhibitDot(cursor,clamp(cursor.k*.07,1.5,6),'#fff2bf');
    for(let j=0;j<3;j++){
      const p=project(...point(1.23,.38+j*.43,-.44));
      exhibitDot(p,Math.max(1,p.k*.14),'#d0be96');
      exhibitDot(p,Math.max(.7,p.k*.075),'#586259');
    }
  }else if(scene==='motion'){
    block(0,-.18,0,3.4,.32,1.2,'#455b58','#859a86','#3a4e48');
    for(const x of [-1.33,1.33])block(x,.14,.12,.17,2.05,.27,'#677775','#ded9b8','#475955');
    block(0,2.05,.08,3.15,.25,.52,'#546a60','#b0b59b','#415449');
    const lift=.68+.45*sin(phase*1.42);
    block(0,.14,0,.62,lift,.6,'#a94e37','#d99065','#773b2d');
    block(0,.14+lift,0,2.78,.23,.95,'#b55f41','#e0a17a','#86472f');
    block(0,.37+lift,0,.85,.39,.62,'#596565','#c3c0a3','#404d4d');
  }else{
    block(0,0,0,2.6,1.6,.84,'#3f584f','#85927a','#30483e');
    plate(-1.1,.22,1.35,1.09,'#2c3c36');
    for(let i=0;i<6;i++)line([-1,.32+i*.16,-.45],[.14,.32+i*.16,-.45],'#98a28b',1.45);
    plate(.50,1.03,.54,.27,'#d7c698');
    const p=project(...point(.77,.54,-.46));
    exhibitDot(p,Math.max(1,p.k*.17),'#bbac89');
    line([-.88,1.58,0],[-1.10,2.72,0],'#555b51',2.4);
    for(let ring=0;ring<2;ring++){
      const t=(phase*.43+ring*.5)%1, r=.20+t*1.04;
      const arc=Array.from({length:25},(_,j)=>{
        const a=.27+j/24*2.55;return point(-1.1+r*cos(a),2.72+r*sin(a),0);
      });
      worldPoly(arc,null,'rgba(153,63,38,'+(.78*(1-t))+')',1.8);
    }
  }
  // Slim exhibition support beneath the model.
  for(const x of [-1,1])line([x,-base,0],[x,-.18,0],'#726f57',2.3);
}
function station(i,z){
  const narrow=W<700;
  const x=trail(z)+(narrow?1.95:4.15), y=ground(x,z);
  const at=(u,v,w)=>[x+u,y+v,z+w];
  if(i===4){
    const lift=narrow?3.9:3.75, size=narrow?.70:1.10;
    exhibits.draw(()=>{
    bee(x+3.6,y+lift+1.15,z+4.4,size*.43,-.64);
    bee(x-2.7,y+lift-.48,z+3.6,size*.33,.24);
    bee(x,y+lift,z,size,-.30);
    });
  } else if(['signal','motion','radio'].includes(chapters[i].dataset.scene)){
    exhibits.draw(()=>instrument(chapters[i].dataset.scene,at,narrow));
  } else if(i===6){
    const path=[];
    for(let k=0;k<=60;k++){
      const u=k/60, wave=Math.floor(u*6)*.17;
      const p=at((u-.5)*5,1.75+wave,0);
      path.push(p);
      if(k%10===0)worldPoly([at((u-.5)*5,0,p[2]-z),p],null,'#786c53',1.35);
    }
    worldPoly(path,null,'#fff3d4',4.6);worldPoly(path,null,'#af3928',2.45);

  } else if(i===3){
    for(const side of [-1,1]) {
      const x=trail(z)+side*1.8;
      worldPoly([[x,ground(x,z),z],[x,ground(x,z)+1.4,z]],null,'#a74732',3);
    }
  }
}
// Soften the distant ridgeline alone. Terrain and vegetation fade continuously into haze.
const distanceBuffer=document.createElement('canvas'), distanceCtx=distanceBuffer.getContext('2d');
const sharpFrame=document.createElement('canvas'), sharpCtx=sharpFrame.getContext('2d');
function softenDistance(radius){
  const w=Math.max(2,Math.round(W*.5)),h=Math.max(2,Math.round(H*.5));
  if(distanceBuffer.width!==w || distanceBuffer.height!==h){distanceBuffer.width=w;distanceBuffer.height=h;}
  distanceCtx.drawImage(canvas,0,0,w,h);
  ctx.save();
  ctx.filter='blur('+radius+'px)';
  // Overscan keeps the filter from introducing transparent seams at the edges.
  ctx.drawImage(distanceBuffer,-radius,-radius,W+2*radius,H+2*radius);
  ctx.restore();
}
// When the camera rests, only the moving exhibit needs repainting. Keep the
// trees in front of it and the landscape behind it in separate raster layers.
const behind=document.createElement('canvas'), ahead=document.createElement('canvas');
let cachedExhibit=null;
function saveLayer(layer,radius=0){
  if(layer.width!==canvas.width || layer.height!==canvas.height){
    layer.width=canvas.width;layer.height=canvas.height;
  }
  const g=layer.getContext('2d');
  g.clearRect(0,0,layer.width,layer.height);
  if(radius>.05)g.filter='blur('+radius*canvas.width/W+'px)';
  g.drawImage(canvas,0,0);g.filter='none';
}
function redrawExhibit(){
  ctx.drawImage(behind,0,0,W,H);
  station(cachedExhibit.i,cachedExhibit.z);
  ctx.drawImage(ahead,0,0,W,H);
}
function renderWorld(progress,cacheIndex=-1){
  cachedExhibit=null;occluders.length=0;headPoint=null;viewRevision++;
  const narrow=W<700;
  const travel=progress*spacing;
  eyeZ=travel-(narrow?12:13.6);
  eyeX=trail(eyeZ);
  eyeY=valley(eyeZ)+(narrow?3.65:3.85);
  yaw=Math.atan2(trail(eyeZ+12)-eyeX,14)*.72;
  // In the clearing the trail bends towards the specimen, then rejoins the valley.
  const approach=clamp((progress-4.01)/.36), leave=clamp((4.78-progress)/.39);
  const smooth=t=>t*t*(3-2*t);
  const close=smooth(approach)*smooth(leave);
  const specimenZ=4*spacing+1.8, specimenX=trail(specimenZ)+(narrow?1.95:4.15);
  eyeZ=lerp(eyeZ,specimenZ-3.1,close);
  eyeX=lerp(eyeX,specimenX-(narrow?.6:1.55),close);
  const specimenY=ground(specimenX,specimenZ)+(narrow?3.9:3.75);
  eyeY=lerp(eyeY,specimenY+.75,close);
  yaw=lerp(yaw,Math.atan2(specimenX-eyeX,specimenZ-eyeZ),close);
  horizon=H*(narrow?.43:.47);
  F=Math.min(W*(narrow?1.12:.9),H*1.13);
  yaw+=lookYaw;sinYaw=sin(yaw);cosYaw=cos(yaw);sinPitch=sin(lookPitch);cosPitch=cos(lookPitch);
  sky();
  softenDistance(narrow?.8:1.15);
  // In the close-up, both landscape layers share one lens setting.
  // Their overlap remains soft on both sides of the specimen silhouette.
  const focus=project(specimenX,specimenY,specimenZ);
  const lens=close*clamp((10-focus.depth)/5)*clamp((focus.depth-1)/1.5)*(narrow?2.2:3.6);
  const macro=lens>.05 && focus.x>-W*.3 && focus.x<W*1.3;
  const objects=[];
  for(const o of grove){
    const depth=planarDepth(o.x,o.z);
    if(depth>1.6 && depth<78 && Math.abs(o.z-eyeZ)<110)objects.push({...o,depth});
  }
  for(let i=0;i<chapters.length;i++){
    const z=i*spacing+1.8;
    const depth=planarDepth(trail(z)+(narrow?1.95:4.15),z);
    if(depth>1.4 && depth<77)objects.push({type:'station',i,z,depth});
    const postZ=i*spacing,postX=trail(postZ)+(narrow?(chapters[i].id==='contact'?.38:-.50):-3.3);
    const postDepth=planarDepth(postX,postZ);
    if(postDepth>1 && postDepth<77)objects.push({type:'post',x:postX,z:postZ,depth:postDepth});
  }
  objects.sort((a,b)=>b.depth-a.depth);
  let k=0;
  const road=visibleRoad();let farRow=groundRow(78);
  for(let back=78;back>.45;back-=2){
    const front=Math.max(.45,back-2);
    const nearRow=groundRow(front);landBand(farRow,nearRow,front);farRow=nearRow;
    for(const tile of road){
      if(tile.min>=back || tile.max<=front)continue;
      let poly=tile.poly;
      if(tile.min<front)poly=clipDepth(poly,front,true);
      if(tile.max>back)poly=clipDepth(poly,back,false);
      if(poly.length>2)worldPoly(poly,tile.color,tile.color,.5);
    }
    while(k<objects.length && objects[k].depth>=front){
      const o=objects[k++];
      if(o.type==='pine')pine(o.x,o.z,o.h,o.seed);
      else if(o.type==='flower')flowers(o);
      else if(o.type==='stone')boulder(o.x,o.z,o.h);
      else if(o.type==='post'){
        const y=ground(o.x,o.z);
        worldPoly([[o.x,y,o.z],[o.x,y+(narrow?.62:3.35),o.z]],null,'#776b52',clamp(F*.11/o.depth,1,12));
      }
      else if(o.i===(macro?4:cacheIndex)){
        saveLayer(behind,macro?lens:0);ctx.clearRect(0,0,W,H);cachedExhibit=o;
      }else station(o.i,o.z);
    }
  }
  if(cachedExhibit){saveLayer(ahead,macro?lens:0);redrawExhibit();}
}

const reading=document.createElement('button');
reading.type='button';reading.className='reading-toggle';
document.querySelector('.mast').insertBefore(reading,document.querySelector('.languages'));
atlas.removeAttribute('aria-hidden');
canvas.setAttribute('aria-hidden','true');
atlas.querySelector('figcaption').hidden=true;
const layer=document.createElement('div');layer.className='summits';atlas.append(layer);
const specimenTag=document.createElement('div');
specimenTag.className='specimen-tag';specimenTag.hidden=true;specimenTag.setAttribute('aria-hidden','true');
const tagText=document.createElement('span');tagText.textContent=tr('Abeille noire','Black honey bee');specimenTag.append(tagText);atlas.append(specimenTag);
const controls=document.createElement('div');controls.className='trail-controls';
const prev=document.createElement('button'),next=document.createElement('button');
for(const [el,label,sign] of [[prev,tr('Étape précédente','Previous stop'),'←'],[next,tr('Étape suivante','Next stop'),'→']]){
  el.type='button';el.setAttribute('aria-label',label);el.textContent=sign;
}
const meter=document.createElement('div');meter.className='distance';meter.setAttribute('aria-hidden','true');
const indicator=document.createElement('i');meter.append(indicator);
const number=document.createElement('span');
controls.append(number,meter,prev,next);atlas.append(controls);
const dialog=document.createElement('dialog');dialog.className='trail-notes';
const close=document.createElement('button');close.type='button';close.className='close-notes';
close.textContent=tr('Revenir au sentier','Back to the trail')+' ×';
const note=document.createElement('div');note.className='notebook';
dialog.append(close,note);document.body.append(dialog);
close.onclick=()=>dialog.close();
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
dialog.addEventListener('click',e=>{
  const a=e.target.closest('a');
  if(a && a.hash && a.origin===location.origin && a.pathname===location.pathname){
    dialog.close();
  }
});
function openNotes(ch){
  note.replaceChildren(ch.querySelector('.copy').cloneNode(true));
  const title=note.querySelector('h1,h2');title.id='notebook-title';
  dialog.setAttribute('aria-labelledby',title.id);
  dialog.showModal();note.scrollTop=0;dialog.scrollTop=0;close.focus();
}
const signs=chapters.map((ch,i)=>{
  const stamp=document.createElement('article');stamp.className='trail-sign';
  const copy=ch.querySelector('.copy');
  const label=document.createElement('p');label.className='sign-kicker';
  label.textContent=copy.querySelector('.eyebrow')?.textContent || tr('Parcours professionnel','Professional experience');
  const h=copy.querySelector('h1,h2').cloneNode(true);
  for(const br of h.querySelectorAll('br'))br.replaceWith(' ');
  const text=document.createElement('p');text.className='sign-intro';
  text.textContent=copy.querySelector('.lead')?.textContent ||
    (i===chapters.length-1?tr('Un projet de logiciel, de simulation ou de traitement de données ?','A software, simulation or data analysis project?'):
    tr('Michelin Motorsport, Limagrain et ma formation à Grenoble INP – UGA.','Michelin Motorsport, Limagrain and my engineering studies at Grenoble INP – UGA.'));
  const action=document.createElement('button');action.type='button';
  action.textContent=i===0?tr('Suivre le sentier','Follow the trail')+' ↓':
    i===chapters.length-1?tr('Me contacter','Get in touch')+' ↗':
    (i===chapters.length-2?tr('Lire mon parcours','Read my background'):tr('Lire le projet','Read the case study'))+' ↗';
  action.onclick=()=>i===0?jump(1):openNotes(ch);
  stamp.append(label,h,text);
  const flow=copy.querySelector('.project-flow');
  if(flow)stamp.append(flow.cloneNode(true));
  if(ch.id==='experience'){
    const brands=document.createElement('div');brands.className='org-strip';
    const sources=new Set();
    copy.querySelectorAll('.org-logo').forEach(img=>{
      if(!sources.has(img.src)){brands.append(img.cloneNode());sources.add(img.src);}
    });
    stamp.append(brands);
  }
  stamp.append(action);
  if(i===4){
    const inspect=document.createElement('button');inspect.type='button';
    inspect.textContent=tr('Observer l’aile','Inspect the wing')+' ↗';
    inspect.onclick=()=>flyTo(4.37);
    stamp.append(inspect);
  }
  layer.append(stamp);return stamp;
});
let immersed=false,current=0,stops=[],frame=0,preference=null;
let renderedPosition=NaN,lastMove=0,blurAmount=0,direction=1,turn=0;
let exhibitTimer=0,exhibitInView=false;
function renderTravel(position){
  clearTimeout(exhibitTimer);
  const nearest=Math.round(position);
  const liveScene=['wing','signal','motion','radio'].includes(chapters[nearest].dataset.scene);
  const animate=liveScene && !reduced.matches && !document.hidden && !dialog.open;
  clockSeconds=reduced.matches?0:performance.now()/1000;
  const now=performance.now();
  if(position!==renderedPosition){
    const delta=position-renderedPosition;
    const dt=clamp(now-lastMove,10,75);
    if(Number.isFinite(delta) && Math.abs(delta)<.85 && !reduced.matches){
      blurAmount=clamp(Math.abs(delta)*1000/dt*.60);
      direction=Math.sign(delta);
      turn=clamp((trail(position*spacing+2)-trail(position*spacing-2))*.45,-1,1);
    }else blurAmount=0;
    renderWorld(position);
    if(sharpFrame.width!==canvas.width || sharpFrame.height!==canvas.height){
      sharpFrame.width=canvas.width;sharpFrame.height=canvas.height;
    }
    sharpCtx.drawImage(canvas,0,0);
    const z=nearest*spacing+1.8,x=trail(z)+(W<700?1.95:4.15);
    const subject=project(x,ground(x,z)+3.6,z),margin=subject.k*4;
    exhibitInView=subject.depth>1.4 && subject.x>-margin && subject.x<W+margin && subject.y>-margin && subject.y<H+margin;
    renderedPosition=position;lastMove=now;
  }else if(animate && exhibitInView && blurAmount===0){
    if(cachedExhibit)redrawExhibit();
    else renderWorld(position,nearest);
  }else if(blurAmount>0){
    ctx.drawImage(sharpFrame,0,0,W,H);
  }
  const strength=blurAmount*clamp(1-(now-lastMove)/70);
  if(strength>.012 && !reduced.matches){
    // Accumulate short exposures along the viewing direction. HTML labels stay crisp.
    ctx.save();
    const cx=W*(.5-turn*.08),cy=horizon;
    for(let i=1;i<=2;i++){
      const exposure=i/2, k=1+direction*strength*exposure*.006;
      ctx.globalAlpha=.045*strength;
      const shift=direction*turn*strength*exposure*W*.002;
      ctx.drawImage(sharpFrame,cx*(1-k)+shift,cy*(1-k),W*k,H*k);
    }
    ctx.restore();
    schedule();
  }else blurAmount=0;
  if(animate && exhibitInView)exhibitTimer=setTimeout(schedule,40);
}

let flight=0, destination=null;
function stopFlight(){
  cancelAnimationFrame(flight);flight=0;destination=null;
}
function flyTo(value){
  stopFlight();centerView();
  destination=clamp(value,0,chapters.length-1);
  const i=Math.floor(destination);
  const end=lerp(stops[i],stops[Math.min(i+1,stops.length-1)],destination-i);
  const start=scrollY, delta=end-start;
  if(!immersed || reduced.matches || Math.abs(delta)<2){scrollTo(0,end);stopFlight();return;}
  const duration=clamp(920+Math.abs(delta)/innerHeight*310,850,2050), began=performance.now();
  function glide(now){
    const t=clamp((now-began)/duration);
    const ease=t*t*t*(10+t*(-15+6*t));
    scrollTo(0,start+delta*ease);
    if(t<1)flight=requestAnimationFrame(glide);else stopFlight();
  }
  flight=requestAnimationFrame(glide);
}
function jump(i){flyTo(i);}
prev.onclick=()=>jump(Math.ceil(destination ?? current)-1);
next.onclick=()=>jump(Math.floor(destination ?? current)+1);
for(const event of ['wheel','touchstart','pointerdown'])addEventListener(event,e=>{
  if(!controls.contains(e.target))stopFlight();
},{passive:true});
addEventListener('keydown',e=>{if(['PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes(e.key))stopFlight();});
document.addEventListener('visibilitychange',()=>{stopFlight();clearTimeout(exhibitTimer);if(!document.hidden)schedule();});
dialog.addEventListener('close',schedule);
// CSS masks affect paint; explicitly exclude covered pointer targets as well.
layer.addEventListener('click',e=>{
  if(!e.detail)return;
  const path=signSilhouettes.get(e.target.closest('.trail-sign'));
  const box=atlas.getBoundingClientRect();
  if(path && hitContext.isPointInPath(path,e.clientX-box.left,e.clientY-box.top)){
    e.preventDefault();e.stopPropagation();
  }
},true);
const viewport=atlas.querySelector('.viewport');
viewport.tabIndex=0;
viewport.setAttribute('role','region');
viewport.setAttribute('aria-label',tr('Vue du paysage. Glisser avec le bouton gauche, ou utiliser les touches fléchées.','Landscape view. Drag with the left button or use the arrow keys.'));
const lookHint=document.createElement('span');lookHint.className='look-hint';
lookHint.textContent=tr('Clic gauche + glisser · Regarder autour','Left drag · Look around');
const centerButton=document.createElement('button');centerButton.type='button';centerButton.className='center-view';centerButton.hidden=true;
centerButton.textContent=tr('Recentrer','Recenter');
atlas.append(lookHint,centerButton);
let drag=null,resetFrame=0;
function refreshView(){
  renderedPosition=NaN;blurAmount=0;cachedExhibit=null;
  centerButton.hidden=Math.abs(lookYaw)+Math.abs(lookPitch)<.01;
  lookHint.hidden=!centerButton.hidden;
  schedule();
}
function cancelCenter(){cancelAnimationFrame(resetFrame);resetFrame=0;}
function centerView(instant=false){
  cancelCenter();
  if(!lookYaw && !lookPitch)return;
  if(instant || reduced.matches){lookYaw=0;lookPitch=0;refreshView();return;}
  const start=performance.now(),fromYaw=Math.atan2(sin(lookYaw),cos(lookYaw)),fromPitch=lookPitch;
  function tick(now){
    const t=clamp((now-start)/460),k=1-t*t*(3-2*t);
    lookYaw=fromYaw*k;lookPitch=fromPitch*k;refreshView();
    if(t<1)resetFrame=requestAnimationFrame(tick);
  }
  resetFrame=requestAnimationFrame(tick);
}
centerButton.onclick=()=>centerView();
atlas.addEventListener('pointerdown',e=>{
  if(!immersed || e.pointerType==='touch' || e.button!==0 || !e.isPrimary || e.target.closest('button,a'))return;
  stopFlight();cancelCenter();
  atlas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:lookYaw,pitch:lookPitch};
  atlas.classList.add('looking');
  viewport.focus({preventScroll:true});e.preventDefault();
});
atlas.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  lookYaw=drag.yaw+(drag.x-e.clientX)/Math.max(230,F)*1.25;
  lookPitch=clamp(drag.pitch+(e.clientY-drag.y)/Math.max(230,F),-.62,.76);
  refreshView();
});
function endDrag(e){
  if(e.pointerId!==drag?.id)return;
  drag=null;atlas.classList.remove('looking');
  if(atlas.hasPointerCapture(e.pointerId))atlas.releasePointerCapture(e.pointerId);
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])atlas.addEventListener(type,endDrag);
viewport.addEventListener('keydown',e=>{
  const steps={ArrowLeft:[-.16,0],ArrowRight:[.16,0],ArrowUp:[0,.09],ArrowDown:[0,-.09]};
  if(e.key==='Escape'){centerView();return;}
  if(!steps[e.key])return;
  stopFlight();cancelCenter();e.preventDefault();
  lookYaw+=steps[e.key][0];lookPitch=clamp(lookPitch+steps[e.key][1],-.62,.76);refreshView();
});
function measure(){
  const mast=document.querySelector('header').getBoundingClientRect().height;
  document.documentElement.style.setProperty('--nav-height',mast+'px');
  stops=chapters.map(sec=>sec.getBoundingClientRect().top+scrollY-mast);
  W=canvas.clientWidth;H=canvas.clientHeight;renderedPosition=NaN;blurAmount=0;
  if(immersed && W && H){
    const ratio=Math.min(devicePixelRatio||1,1.35);
    canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);
    ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
  }
  schedule();
}
function draw(){
  frame=0;
  let index=0;
  while(index+1<stops.length && scrollY>=stops[index+1])index++;
  const fraction=index===stops.length-1?0:clamp((scrollY-stops[index])/Math.max(1,stops[index+1]-stops[index]));
  const progress=index+fraction;
  current=Math.round(progress);
  for(const a of document.querySelectorAll('.languages a'))a.hash=current?chapters[current].id:'';
  if(!immersed || !W || !H)return;
  renderTravel(progress);
  for(let i=0;i<signs.length;i++){
    const sign=signs[i];
    const z=i*spacing;
    const narrow=W<700;
    const side=narrow?(chapters[i].id==='contact'?.38:-.50):-3.3;
    const x=trail(z)+side;
    const p=project(x,ground(x,z)+(narrow?.48:3.28),z);
    const scale=clamp((narrow?12:13.6)/Math.max(.1,p.depth),.10,1.48);
    const wingFocus=clamp((progress-4.07)/.16)*clamp((4.75-progress)/.19);
    const opacity=clamp((p.depth-4.9)/3.7)*clamp((60-p.depth)/11)*(1-wingFocus);
    sign.hidden=p.depth<4.9 || p.depth>60;
    if(sign.hidden){sign.inert=true;continue;}
    sign.style.left=p.x+'px';sign.style.top=p.y+'px';
    sign.style.opacity=opacity;
    const defocus=clamp((p.depth-20)/18)*6;
    sign.style.filter=defocus>.05?'blur('+defocus.toFixed(1)+'px)':'';
    sign.style.transform='translate(-50%, -40%) scale('+scale+')';
    sign.style.zIndex=String(65-Math.round(p.depth));
    if(sign.maskRevision!==viewRevision){
      const box=sign.getBoundingClientRect(), stage=atlas.getBoundingClientRect();
      const left=box.left-stage.left,top=box.top-stage.top;
      maskPanel(sign,p.depth,{left,top,right:left+box.width,bottom:top+box.height,width:box.width,height:box.height});
      sign.maskRevision=viewRevision;
    }
    sign.inert=p.depth>24 || opacity<.16;
  }
  const inspecting=progress>=4.22 && progress<=4.54 && !dialog.open && headPoint?.depth>0 && headPoint.x>0 && headPoint.x<W && headPoint.y>0 && headPoint.y<H;
  specimenTag.hidden=!inspecting;
  if(inspecting){
    const left=clamp(headPoint.x-specimenTag.offsetWidth*.52,12,W-specimenTag.offsetWidth-12);
    specimenTag.style.left=left+'px';
    specimenTag.style.top=clamp(headPoint.y-specimenTag.offsetHeight-13,12,H-70)+'px';
    specimenTag.style.setProperty('--leader',clamp(headPoint.x-left,3,specimenTag.offsetWidth-3)+'px');
  }
  const selected=destination ?? current;
  prev.disabled=selected<=0;next.disabled=selected>=chapters.length-1;
  number.textContent=String(current+1).padStart(2,'0')+' / '+String(chapters.length).padStart(2,'0');
  indicator.style.width=(100*progress/(chapters.length-1))+'%';
}
function schedule(){if(!frame)frame=requestAnimationFrame(draw);}
function changeMode(value,preserve=true){
  const before=current;
  centerView(true);stopFlight();clearTimeout(exhibitTimer);specimenTag.hidden=true;
  immersed=value;
  document.body.classList.toggle('on-trail',immersed);
  reading.textContent=immersed?tr('Lecture','Read'):tr('Visite 3D','3D trail');
  reading.setAttribute('aria-label',immersed?tr('Afficher la version lecture','Switch to reading view'):tr('Parcourir la montagne en 3D','Explore the 3D mountain trail'));
  atlas.hidden=!immersed;
  measure();
  if(preserve)chapters[before].scrollIntoView({block:'start'});
}
reading.onclick=()=>{preference=!immersed;changeMode(preference);};
function preferredMode(){return preference ?? (!reduced.matches && innerHeight>=490);}
reduced.addEventListener('change',()=>{preference=null;changeMode(preferredMode());});
addEventListener('resize',()=>{if(preferredMode()!==immersed)changeMode(preferredMode());else measure();});
addEventListener('scroll',schedule,{passive:true});
changeMode(preferredMode(),false);
if(location.hash){const target=document.getElementById(location.hash.slice(1));if(target?.matches('.chapter'))target.scrollIntoView();}
})();
