export const vertex = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 paint;
layout(location=3) in vec2 coord;
uniform mat4 model;
uniform bool dressed;
uniform float time;
uniform vec2 camera;
out vec3 p,n,base;
out vec2 uv;
flat out int mat;
void main(){
  p=dressed?(model*vec4(pos/16.,1.)).xyz:pos;
  n=dressed?mat3(model)*normal:normal;
  uv=dressed?vec2((pos.x+.22*pos.z)/660.,pos.y/645.):coord;
  base=paint.bgr;
  mat=int(round(paint.a*255.));
  vec2 lens=vec2(631,470);
  float w=1.-p.z/2400.;
  float ride=sin(time*1.7)+.27*sin(time*6.);
  vec2 eye=camera+vec2(12.*sin(.37*time),2.*ride);
  vec2 xy=p.xy-lens+eye*(1.-w);
  if(p.z < -200.) xy.x-=min(-p.z/1800.,1.)*36.*sin(.13*time);
  xy.y+=1.7*ride;
  gl_Position=vec4(xy/vec2(631.,-470.5),w-1.5,w);
}`;

export const fragment = `#version 300 es
precision highp float;
in vec3 p,n,base;
in vec2 uv;
flat in int mat;
uniform sampler2D press;
uniform float time,day,lamp,clouds,snow;
out vec4 pixel;
float hash(vec2 a){
 vec3 b=fract(a.xyx*vec3(.1031,.103,.0973));
 b+=dot(b,b.yzx+33.33);
 return fract((b.x+b.y)*b.z);
}
float noise(vec2 a){
 vec2 b=floor(a),f=fract(a);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(b),hash(b+vec2(1,0)),f.x),mix(hash(b+vec2(0,1)),hash(b+1.),f.x),f.y);
}
float sq(float x){return x*x;}
void main(){
 vec3 N=normalize(n);
 vec3 V=normalize(vec3(631,470,2400)-p);
 float z=1.-p.z/2400.;
 vec2 q=(p.xy-vec2(631,470))/z+vec2(631,470);
 bool outside=p.z < -200.;
 vec3 c=base;
 float metal=float(mat==1);
 float grain=hash(floor(gl_FragCoord.xy))-.5;
 vec3 haze=mix(vec3(.115,.16,.265),vec3(.99,.824,.643),day);
 vec3 sky=mix(vec3(.036,.064,.14),vec3(.29,.54,.66),day);
 float sun=exp(-length((q-vec2(374,241))*vec2(.005,.009)));
 vec3 amber=vec3(1,.65,.28);
 float lit=0.;
 if(mat==8){
   vec2 a=q*vec2(.007,.018)+vec2(time*.016,0);
   float billow=noise(a)*.52+noise(a*2.35)*.28+noise(a*5.8)*.15+noise(a*15.)*.05;
   float w=smoothstep(.32-.14*clouds,.75,billow);
   c=mix(sky,haze,smoothstep(100.,410.,q.y));
   c=mix(c,mix(vec3(.17,.2,.3),vec3(1.,.91,.78),day),w*.78);
   c+=sun*amber*day*(1.-.7*clouds);
   if(day<.25)c+=smoothstep(.996,1.,hash(floor(q*.55)))*.75;
 }else if(mat==9){
   float wave=noise(q*vec2(.019,.6)+vec2(time*.45,time*.7));
   float refl=noise(vec2(q.x*.046+wave*.62,1.));
   c=mix(sky,haze,refl*.58)*(.59+wave*.41);
   c+=smoothstep(.57,.88,refl)*wave*amber*(.88-.36*day);
   c+=smoothstep(.86,.95,wave)*.28;
 }else{
  if(mat==4 && abs(N.y)<.6){
   vec2 a=vec2(p.x*N.z-p.z*N.x,p.y)/z;
   vec2 f=fract(a/vec2(12,17));
   vec2 cell=floor(a/vec2(12,17));
   if(abs(f.x-.5)<.245 && abs(f.y-.5)<.32){
    c*=.28;
    if(hash(cell)>.38 && abs(f.x-.5)>.033 && abs(f.y-.4)>.038)lit=.84;
   } else if(f.y>.93)c*=.58;
   else if(f.y<.08)c*=1.28;
  }
  if(mat==5||mat==17){
   vec2 a=uv;
   a.x+=.5*mod(floor(a.y),2.);
   vec2 f=fract(a)-.5;
   float angle=atan(f.y,f.x)+hash(floor(a))*5.;
   float d=length(f);
   if(d<.11+.04*sin(angle*5.))c=d<.05?vec3(.72,.39,.14):mix(vec3(.55,.12,.11),vec3(.88,.49,.34),d*4.);
   else if(length((abs(f)-vec2(.22,.19))*vec2(.8,2.))<.11)c=vec3(.22,.36,.21);
   c*=.99+.025*sin(p.y*3.);
  }
  if(mat==16){ c*=.8+.2*smoothstep(.0,.18,abs(fract(uv.x*12.)-.5)); c*=.68+.32*smoothstep(.0,.3,abs(fract(uv.y*6.)-.5)); }
  if(mat==6||mat==18){
    c*=texture(press,vec2(uv.x*.5+(mat==18?.5:0.),uv.y)).rgb;
    c*=.68+.32*smoothstep(0.,.14,mat==18?1.-uv.x:uv.x);
  }
  if(mat==7){
   vec2 grid=vec2(p.x/99.,(p.y-669.)/71.);
   vec2 seam=abs(fract(vec2(grid.x+.5*grid.y,grid.x-.5*grid.y)+.5)-.5);
   c*=.47+.71*smoothstep(0.,.17,min(seam.x,seam.y))+.2*sin(p.y*.085);
  }
  if(mat==12){
    vec2 a=p.y>800.?p.yx:p.xy;
    c*=.76+.43*noise(vec2(a.x*.32,a.y*.009)+2.*noise(a*.022));
  }
  vec3 toLamp=vec3(1046,177,8)-p;
  float lampPower=lamp/(1.+dot(toLamp,toLamp)*.000018);
  vec3 L=normalize(vec3(-.72,-.83,.38));
  float ndl=max(0.,dot(N,L));
  float rim=pow(1.-abs(dot(N,V)),3.);
  float spec=pow(max(0.,dot(N,normalize(V+L))),mix(15.,52.,metal));
  if(outside){
    c=mix(c,vec3(.93,.94,.99),snow*smoothstep(.25,.84,-N.y));
    c*=mix(vec3(.22,.29,.51),vec3(.76,.71,.72),day)+ndl*day*vec3(.52,.42,.27);
    c+=spec*metal*.36;
    if(mat==13)lit=1.;
    c=mix(c,amber*vec3(1,1.12,1.16),lit*(1.-day*.48));
    c=mix(c,haze,clamp((z-1.)*.115+clouds*.13,.0,.83));
    if(mat==10)c=mix(c,haze,.62);
    if(mat==14 || mat==15)c=mix(c,vec3(.78,.88,1),.6);
  }else{
    float shadow=1.-.33*smoothstep(595.,813.,p.y);
    if(mat==12 && p.y>795. && p.z>80.)shadow+=.18;
    if(mat==12&&p.y>820.){
      shadow-=.47*exp(-sq((p.x-282.)/85.)-sq((p.z-158.)/68.));
      shadow-=.45*exp(-sq((p.x-462.)/48.)-sq((p.z-133.)/44.));
      shadow-=.42*exp(-sq((p.x-375.)/63.)-sq((p.z-229.)/39.));
    }
    if(mat==7){
      shadow-=.37*exp(-sq((p.x-581.)/136.)-sq((p.y-745.)/123.));
      shadow-=.41*exp(-sq((p.x-972.)/220.)-sq((p.y-780.)/150.));
    }
    if(mat==5)shadow*=.78+.16*smoothstep(480.,545.,p.y);
    if(mat==17)shadow*=.86+.14*sin(uv.x*1.2);
    if(mat==0 && p.x>920. && p.y<452.)shadow*=.94;
    if(p.y>323. && p.y<450. && p.x>924. && p.x<1110.)shadow*=.84;
    vec3 diffuse=vec3(.39,.34,.39)+day*vec3(.22,.26,.27);
    diffuse+=ndl*vec3(.65,.61,.53)*(.21+.79*day);
    diffuse+=lampPower*vec3(1.07,.62,.23)*(.34+max(0.,dot(N,normalize(toLamp))));
    c*=diffuse*shadow;
    c+=vec3(1,.77,.51)*(rim*(.07+.19*metal)+spec*(.052+.68*metal))*(.36+day*.64);
    c+=metal*.2*vec3(1,.65,.24)*sq(sin(8.*N.y+N.z));
    if(mat==3)c=mix(vec3(.16,.1,.058),vec3(1.28,.94,.5),lamp);
  }
 }
 c*=1.-.26*clouds*float(outside);
 if(!outside)c+=amber*lamp*.27*exp(-length(q-vec2(1046,177))*.018);
 c*=1.-.21*dot((q-vec2(631,470))/vec2(695,600),(q-vec2(631,470))/vec2(695,600));
 c+=grain*.035;
 float alpha=mat==10?.13:mat==14?.39:1.;
 pixel=vec4(c,alpha);
}`;
