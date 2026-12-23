/* 도로 위 참교육 - WebGL2 그리기.
   게임 좌표(x 오른쪽, y 위, z 진행 방향)를 GL 좌표(X, Y, Z = -(z - 기준점))로 바꿔 그린다. */
(function () {
  "use strict";
  const Sim = window.Sim, GROUND = Sim.GROUND;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

  // 도로가 완만하게 휘는 정도
  const bend = (z) => 20 * Math.sin(z * 0.008) + 6 * Math.sin(z * 0.019);
  const slope = (z) => 0.16 * Math.cos(z * 0.008) + 0.114 * Math.cos(z * 0.019);

  // ------------------------------------------------------------------ 셰이더
  const VS_COMMON = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec4 a_col;
layout(location=3) in vec4 i_m0;
layout(location=4) in vec4 i_m1;
layout(location=5) in vec4 i_m2;
layout(location=6) in vec4 i_col;
layout(location=7) in vec4 i_par;
`;
  const VS_MAIN = VS_COMMON + `
uniform mat4 u_vp;
uniform mat4 u_lvp;
out vec3 v_pos; out vec3 v_nrm; out vec3 v_col; out vec3 v_loc; out vec4 v_sh;
flat out float v_mat; flat out vec4 v_tint; flat out vec4 v_par;
void main(){
  vec4 p = vec4(a_pos, 1.0);
  vec3 w = vec3(dot(i_m0,p), dot(i_m1,p), dot(i_m2,p));
  vec3 s2 = vec3(i_m0.x*i_m0.x+i_m1.x*i_m1.x+i_m2.x*i_m2.x,
                 i_m0.y*i_m0.y+i_m1.y*i_m1.y+i_m2.y*i_m2.y,
                 i_m0.z*i_m0.z+i_m1.z*i_m1.z+i_m2.z*i_m2.z);
  vec3 n = a_nrm / max(s2, vec3(1e-6));
  v_nrm = vec3(dot(i_m0.xyz,n), dot(i_m1.xyz,n), dot(i_m2.xyz,n));
  v_pos = w; v_col = a_col.rgb; v_mat = a_col.a; v_tint = i_col; v_par = i_par; v_loc = a_pos;
  v_sh = u_lvp * vec4(w, 1.0);
  gl_Position = u_vp * vec4(w, 1.0);
}`;
  const VS_SHADOW = VS_COMMON + `
uniform mat4 u_lvp;
void main(){
  vec4 p = vec4(a_pos, 1.0);
  gl_Position = u_lvp * vec4(dot(i_m0,p), dot(i_m1,p), dot(i_m2,p), 1.0);
}`;
  const FS_SHADOW = `#version 300 es
precision highp float;
void main(){}`;
  /* 재질: 0 무광  1 차체 도장  2 전조등  3 후미등  4 유리  5 왼 깜빡이  6 오른 깜빡이  7 발광
          8 건물  9 도로  10 색 입힌 무광  11 땅  13 그림판(표지)  14 둥근 자국  15 네모 자국 */
  const FS_MAIN = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 v_pos; in vec3 v_nrm; in vec3 v_col; in vec3 v_loc; in vec4 v_sh;
flat in float v_mat; flat in vec4 v_tint; flat in vec4 v_par;
uniform sampler2DShadow u_shadow;
uniform sampler2D u_atlas;
uniform vec3 u_cam, u_sunDir, u_sunCol, u_skyAmb, u_gndAmb, u_fogCol;
uniform float u_fogDen, u_night, u_wet, u_time, u_oz, u_lampOn;
uniform int u_ptN, u_spN;
uniform vec4 u_pt[16];
uniform vec3 u_ptc[16];
uniform vec4 u_spP[10];
uniform vec3 u_spD[10];
uniform vec3 u_spC[10];
out vec4 o_col;

float h21(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y);
}
float SS(float hi, float lo, float x){ return 1.0 - smoothstep(lo, hi, x); }
vec3 lin(vec3 c){ return c*c*(c*0.305306+0.682171)+c*0.012523; }
float shadow(vec3 n){
  vec3 q = v_sh.xyz / v_sh.w * 0.5 + 0.5;
  if (q.x < 0.01 || q.x > 0.99 || q.y < 0.01 || q.y > 0.99 || q.z > 1.0) return 1.0;
  float ndl = max(dot(n, u_sunDir), 0.0);
  float bias = mix(0.0016, 0.0005, ndl);
  float t = 1.0/float(textureSize(u_shadow, 0).x), s = 0.0;
  s += texture(u_shadow, vec3(q.xy + vec2(-0.7,-0.7)*t, q.z-bias));
  s += texture(u_shadow, vec3(q.xy + vec2( 0.7,-0.7)*t, q.z-bias));
  s += texture(u_shadow, vec3(q.xy + vec2(-0.7, 0.7)*t, q.z-bias));
  s += texture(u_shadow, vec3(q.xy + vec2( 0.7, 0.7)*t, q.z-bias));
  return s * 0.25;
}
void main(){
  int mat = int(v_mat + 0.5);
  vec3 N = normalize(v_nrm);
  vec3 V = normalize(u_cam - v_pos);
  if (dot(N, V) < 0.0 && mat != 11) N = -N;
  vec3 base = lin(v_col), emi = vec3(0.0);
  float spec = 0.05, gloss = 12.0, alpha = 1.0, refl = 0.0;
  float za = u_oz - v_pos.z;
  vec2 dux = dFdx(v_loc.xz), duy = dFdy(v_loc.xz);
  vec2 cdx = dFdx(v_col.xy), cdy = dFdy(v_col.xy);

  if (mat == 1) { base = lin(v_tint.rgb) * base; spec = 0.55; gloss = 70.0; refl = 0.16; }
  else if (mat == 2) { base = vec3(0.75); emi = vec3(1.0,0.93,0.75) * v_par.x * 5.0; spec = 0.5; gloss = 60.0; }
  else if (mat == 3) { base = vec3(0.35,0.01,0.01); emi = vec3(1.0,0.05,0.03) * v_par.y * 3.4; spec = 0.4; gloss = 50.0; }
  else if (mat == 4) { base = lin(v_col); spec = 0.9; gloss = 110.0; refl = 0.42; emi = v_tint.w * vec3(0.10,0.28,0.9); }
  else if (mat == 5) { base = vec3(0.5,0.2,0.02); emi = vec3(1.0,0.42,0.02) * v_par.z * 4.0; }
  else if (mat == 6) { base = vec3(0.5,0.2,0.02); emi = vec3(1.0,0.42,0.02) * v_par.w * 4.0; }
  else if (mat == 7) { base = lin(v_tint.rgb) * base; emi = base * v_tint.w; }
  else if (mat == 8) {
    base = lin(v_tint.rgb);
    if (abs(N.y) < 0.5) {
      float u = abs(N.x) > 0.5 ? za : v_pos.x;
      vec2 g = vec2(u/2.8, (v_pos.y + 58.0)/3.1);
      vec2 id = floor(g), f = fract(g);
      float win = step(0.18,f.x)*step(f.x,0.82)*step(0.28,f.y)*step(f.y,0.80);
      float far = SS(420.0,160.0, length(u_cam - v_pos));
      float r = h21(id + v_par.xy);
      base = mix(base, vec3(0.06,0.10,0.16), win*0.85*far);
      vec3 warm = mix(vec3(1.0,0.72,0.35), vec3(0.75,0.88,1.0), step(0.75, h21(id*1.7+3.0)));
      emi = warm * win * step(0.55, r) * u_night * 1.1;
      refl = win * 0.25 * far; spec = win * 0.5; gloss = 60.0;
    } else base *= 0.75;
  }
  else if (mat == 9) {
    float x = v_loc.x * v_par.y;
    float z = v_par.x - v_loc.z;
    float n1 = vnoise(vec2(x*7.0, z*7.0)), n2 = vnoise(vec2(x*0.5, z*0.09));
    vec3 asph = vec3(0.047,0.049,0.057) * (0.78 + 0.3*n1 + 0.35*n2);
    float lx = abs(fract((x+6.0)/3.6) - 0.5);
    asph *= 1.0 - 0.16*SS(0.10,0.0,abs(lx-0.24));
    if (x > 8.4) asph *= 1.12;
    float jt = abs(fract(z/48.0)*48.0 - 24.0);
    asph *= 1.0 - 0.55*SS(0.25,0.15,jt);
    float fw = fwidth(x) + 0.004;
    float wear = 0.72 + 0.28*vnoise(vec2(x*9.0, z*2.0));
    float solidY = (1.0-smoothstep(0.09,0.09+fw,abs(x+9.55)));
    float solidW = (1.0-smoothstep(0.09,0.09+fw,abs(x-8.4)));
    float ld = abs(fract((x+6.0)/3.6+0.5)-0.5)*3.6;
    float dash = step(fract(z/14.0), 0.46) * (1.0-smoothstep(0.08,0.08+fw,ld)) * step(-7.0,x) * step(x,6.0);
    vec3 c = asph;
    c = mix(c, vec3(0.85,0.52,0.05), solidY*wear);
    c = mix(c, vec3(0.80), max(solidW,dash)*wear);
    float edge = step(11.72, x) + step(x, -10.72);
    c = mix(c, vec3(0.36,0.35,0.33)*(0.8+0.25*n1), clamp(edge,0.0,1.0));
    if (N.y < 0.5) c = vec3(0.34,0.34,0.35)*(0.7+0.3*vnoise(v_pos.yz*0.6));
    base = c;
    float pud = u_wet * smoothstep(0.35,0.75,vnoise(vec2(x*0.7,z*0.16))) * step(0.5,N.y);
    spec = 0.10 + 1.1*u_wet*(0.35+pud); gloss = mix(14.0, 90.0, u_wet);
    refl = u_wet * (0.08 + 0.38*pud);
    base *= 1.0 - 0.35*u_wet;
  }
  else if (mat == 10) { base = lin(v_tint.rgb) * base; }
  else if (mat == 11) {
    vec2 p = vec2(v_pos.x, za);
    vec2 cell = floor(p/vec2(37.333,28.0));
    float r = h21(cell), r2 = h21(cell+17.0);
    float n = vnoise(p*0.05), nf = vnoise(p*0.6);
    vec3 grass = mix(vec3(0.13,0.24,0.06), vec3(0.24,0.31,0.09), r);
    if (r2 > 0.72) grass = mix(vec3(0.33,0.27,0.13), vec3(0.42,0.37,0.12), r);
    grass *= 0.88 + 0.12*step(0.5, fract((r>0.5?p.x:p.y)*0.28));
    base = grass * (0.62+0.5*n+0.2*nf);
    vec2 rd = abs(fract(p/vec2(112.0,84.0)+0.5)-0.5)*vec2(112.0,84.0);
    float road = min(rd.x, rd.y);
    base = mix(vec3(0.42,0.40,0.34)*0.7, base, smoothstep(3.6,4.4,road));
    base = mix(vec3(0.085,0.09,0.10), base, smoothstep(3.0,3.3,road));
    float dl = step(road,0.16)*step(0.5,fract((rd.x<rd.y?p.y:p.x)/8.0));
    base = mix(base, vec3(0.7), dl);
    float dv = abs(mod(p.y + 40.0*sin(p.x*0.012), 640.0) - 320.0);
    base = mix(vec3(0.42,0.37,0.24), base, smoothstep(33.0,40.0,dv));
    float water = SS(33.5,32.0,dv);
    if (water > 0.0) {
      float w1 = vnoise(p*0.35+vec2(u_time*0.6,u_time*0.3)), w2 = vnoise(p*0.9-vec2(u_time*0.5,-u_time*0.4));
      vec3 wn = normalize(vec3((w1-0.5)*0.35,1.0,(w2-0.5)*0.35));
      N = normalize(mix(N, wn, water));
      base = mix(base, vec3(0.02,0.09,0.13), water); spec = mix(spec, 1.3, water); gloss = mix(gloss, 120.0, water); refl = 0.5*water;
    }
    // 마을 불빛
    vec2 lp = abs(fract(p/vec2(28.0,28.0))-0.5);
    emi = vec3(1.0,0.6,0.25) * u_night * 0.35 * SS(12.0,0.0,road) * SS(0.30,0.0,length(lp)) * (1.0-water);
  }
  else if (mat == 13) {
    vec2 uv = v_par.xy + v_col.xy * v_par.zw;
    vec4 tx = textureGrad(u_atlas, uv, cdx*v_par.zw, cdy*v_par.zw);
    base = lin(tx.rgb); alpha = tx.a * v_tint.a; emi = base * v_tint.r;
    if (alpha < 0.02) discard;
  }
  else if (mat == 14) {
    float d = length(v_loc.xz)*2.0;
    alpha = v_tint.a * SS(1.0,0.25,d); base = lin(v_tint.rgb); emi = base * v_par.x;
    if (alpha < 0.01) discard;
  }
  else if (mat == 15) { alpha = v_tint.a * SS(0.5,0.36,abs(v_loc.x)); base = lin(v_tint.rgb); emi = base * v_par.x; }

  float ndl = max(dot(N, u_sunDir), 0.0);
  float sh = ndl > 0.0 ? shadow(N) : 0.0;
  vec3 amb = mix(u_gndAmb, u_skyAmb, N.y*0.5+0.5);
  vec3 H = normalize(u_sunDir + V);
  vec3 col = base * (amb + u_sunCol*ndl*sh) + u_sunCol * spec * pow(max(dot(N,H),0.0), gloss) * sh;
  float fre = pow(1.0 - max(dot(N,V),0.0), 3.0);
  if (refl > 0.0) {
    vec3 R = reflect(-V, N);
    vec3 sky = mix(u_fogCol, u_skyAmb*1.2, clamp(R.y,0.0,1.0));
    col = mix(col, sky, clamp(refl*(0.35+fre), 0.0, 0.85));
  }
  for (int i = 0; i < u_ptN; i++) {
    vec3 d = u_pt[i].xyz - v_pos; float l2 = dot(d,d), r = u_pt[i].w;
    float a = clamp(1.0 - l2/(r*r), 0.0, 1.0); if (a <= 0.0) continue; a *= a;
    vec3 L = d / sqrt(max(l2,1e-4));
    float k = max(dot(N,L),0.0);
    col += u_ptc[i] * a * (base*(0.12+0.88*k) + spec*0.6*pow(max(dot(N,normalize(L+V)),0.0), gloss));
  }
  for (int i = 0; i < u_spN; i++) {
    vec3 d = v_pos - u_spP[i].xyz; float l = length(d); if (l > u_spP[i].w) continue;
    vec3 L = d / max(l, 0.01);
    float c = smoothstep(0.80, 0.97, dot(L, u_spD[i])); if (c <= 0.0) continue;
    float a = 1.0 - l/u_spP[i].w; a *= a;
    float k = 0.30 + 0.70*max(dot(N,-L),0.0);
    col += u_spC[i] * c * a * (base*k + spec*0.35*pow(max(dot(N,normalize(-L+V)),0.0), gloss*0.5));
  }
  col += emi;
  float dist = length(u_cam - v_pos);
  float fog = 1.0 - exp(-pow(dist*u_fogDen, 1.5));
  col = mix(col, u_fogCol, clamp(fog,0.0,1.0));
  o_col = vec4(col, alpha);
}`;
  const VS_FULL = `#version 300 es
precision highp float;
out vec2 v_uv;
void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); v_uv = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
  const FS_SKY = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o_col;
uniform vec3 u_right, u_up, u_fwd, u_fogCol, u_zen, u_sunDir, u_sunCol; uniform vec2 u_tan; uniform float u_night, u_time;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec2 q = (v_uv*2.0-1.0)*u_tan;
  vec3 d = normalize(u_fwd + u_right*q.x + u_up*q.y);
  float y = max(d.y, 0.0);
  vec3 c = mix(u_fogCol, u_zen, pow(y, 0.55));
  float s = max(dot(d,u_sunDir),0.0);
  c += u_sunCol*(pow(s,900.0)*3.0 + pow(s,24.0)*0.10);
  vec2 cp = d.xz/(y+0.12)*1.6 + u_time*0.01;
  float cl = smoothstep(0.52,0.85, n2(cp)*0.6+n2(cp*2.3)*0.3+n2(cp*5.1)*0.15);
  c = mix(c, u_fogCol*1.12+u_sunCol*0.05, cl*0.65*smoothstep(0.02,0.25,y));
  vec2 sp = floor(d.xz/(y+0.3)*90.0);
  c += vec3(0.9)*step(0.9965,h(sp))*u_night*smoothstep(0.05,0.3,y)*(1.0-cl);
  o_col = vec4(c,1.0);
}`;
  const VS_PART = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_c;
layout(location=1) in vec4 i_ps;
layout(location=2) in vec4 i_c;
layout(location=3) in vec4 i_v;
uniform mat4 u_vp; uniform vec3 u_cam, u_right, u_up;
out vec2 v_c; out vec4 v_col; flat out float v_kind; flat out float v_seed;
void main(){
  vec3 p = i_ps.xyz; float s = i_ps.w, k = i_v.w; vec3 w;
  v_seed = 0.0;
  if (k > 1.5 && k < 2.5) {
    float l = length(i_v.xyz);
    vec3 ax = l > 0.001 ? i_v.xyz/l : vec3(0.0,1.0,0.0);
    vec3 sd = cross(ax, normalize(p-u_cam)); sd /= max(length(sd), 0.001);
    w = p + ax*a_c.y*(s + l*0.5) + sd*a_c.x*s;
  } else if (k > 2.5) { w = p + vec3(a_c.x, 0.0, a_c.y)*s; }
  else {
    float c = cos(i_v.x), n = sin(i_v.x); vec2 r = vec2(a_c.x*c - a_c.y*n, a_c.x*n + a_c.y*c);
    w = p + (u_right*r.x + u_up*r.y)*s; v_seed = i_v.y;
  }
  v_c = a_c; v_col = i_c; v_kind = k;
  if (k < 0.5) v_col.a *= smoothstep(1.2, 9.0, length(p-u_cam));   // 눈앞의 연기가 화면을 통째로 덮지 않게
  gl_Position = u_vp*vec4(w,1.0);
}`;
  const FS_PART = `#version 300 es
precision highp float;
in vec2 v_c; in vec4 v_col; flat in float v_kind; flat in float v_seed;
uniform vec3 u_light; out vec4 o_col;
float SS(float hi, float lo, float x){ return 1.0 - smoothstep(lo, hi, x); }
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  float d = length(v_c);
  if (v_kind < 0.5) {
    float n = n2(v_c*2.2+v_seed)*0.65 + n2(v_c*5.0+v_seed*1.7)*0.35;
    float a = SS(1.0,0.25,d + (n-0.5)*0.9) * v_col.a;
    vec3 c = v_col.rgb*u_light*(0.65+0.5*n+0.25*v_c.y);
    o_col = vec4(c*a, a);
  } else if (v_kind < 1.5) {
    float n = v_seed > 0.0 ? 0.55+0.9*n2(v_c*2.6+v_seed) : 1.0;
    float a = pow(max(1.0-d*n,0.0), 1.6)*v_col.a;
    o_col = vec4(v_col.rgb*a, a*0.15*step(0.001,v_seed));
  } else if (v_kind < 2.5) {
    float a = max(1.0-abs(v_c.x),0.0)*SS(1.0,0.2,abs(v_c.y))*v_col.a;
    o_col = vec4(v_col.rgb*a, 0.0);
  } else {
    float a = smoothstep(0.62,0.92,d)*SS(1.0,0.94,d)*v_col.a;
    o_col = vec4(v_col.rgb*a, a*0.2);
  }
}`;
  const FS_DOWN = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o_col; uniform sampler2D u_t; uniform vec2 u_px; uniform float u_first;
void main(){
  vec3 c = texture(u_t,v_uv+u_px*vec2(-1.0,-1.0)).rgb+texture(u_t,v_uv+u_px*vec2(1.0,-1.0)).rgb+texture(u_t,v_uv+u_px*vec2(-1.0,1.0)).rgb+texture(u_t,v_uv+u_px*vec2(1.0,1.0)).rgb;
  c *= 0.25;
  if (u_first > 0.5) { c = min(c, vec3(12.0)); float b = max(c.r,max(c.g,c.b)); c *= smoothstep(1.35,3.2,b); }
  o_col = vec4(c,1.0);
}`;
  const FS_UP = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o_col; uniform sampler2D u_t; uniform vec2 u_px;
void main(){
  vec3 c = texture(u_t,v_uv).rgb*4.0;
  c += (texture(u_t,v_uv+u_px*vec2(1.0,0.0)).rgb+texture(u_t,v_uv-u_px*vec2(1.0,0.0)).rgb+texture(u_t,v_uv+u_px*vec2(0.0,1.0)).rgb+texture(u_t,v_uv-u_px*vec2(0.0,1.0)).rgb)*2.0;
  c += texture(u_t,v_uv+u_px).rgb+texture(u_t,v_uv-u_px).rgb+texture(u_t,v_uv+u_px*vec2(1.0,-1.0)).rgb+texture(u_t,v_uv+u_px*vec2(-1.0,1.0)).rgb;
  o_col = vec4(c/16.0,1.0);
}`;
  // 1인칭 거울과 계기판. u_rect = 화면 위치(-1~1), 거울은 좌우를 뒤집어 비춘다.
  const VS_PANEL = `#version 300 es
precision highp float;
uniform vec4 u_rect; uniform mat4 u_vp; uniform vec4 u_q[4]; uniform float u_mode; out vec2 v_uv;
void main(){ int i = gl_VertexID==0||gl_VertexID==3 ? 0 : gl_VertexID==1 ? 1 : gl_VertexID==2||gl_VertexID==4 ? 2 : 3;
  vec2 p = vec2(i==1||i==2 ? 1.0 : 0.0, i>=2 ? 1.0 : 0.0); v_uv = p;
  gl_Position = u_mode > 0.5 ? u_vp*vec4(u_q[i].xyz,1.0) : vec4(mix(u_rect.xy,u_rect.zw,p), 0.0, 1.0); }`;
  const FS_PANEL = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o_col; uniform sampler2D u_t; uniform vec4 u_src; uniform vec2 u_size; uniform float u_mode, u_dim, u_side, u_amb; uniform vec3 u_body;
float rr(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r; }
void main(){
  if (u_mode > 0.5) { vec4 c = texture(u_t, vec2(v_uv.x, 1.0-v_uv.y)); o_col = vec4(c.rgb*c.rgb*2.4, 1.0); return; }
  vec2 p = (v_uv-0.5)*u_size; float r = u_size.y*(abs(u_side) > 0.5 ? 0.24 : 0.36);
  float d = rr(p, u_size*0.5-1.0, r), bz = max(3.0, u_size.y*0.055), a = 1.0-smoothstep(-0.8,0.8,d);
  if (a <= 0.0) discard;
  vec2 uv = vec2(1.0-v_uv.x, v_uv.y); uv.y = mix(uv.y, uv.y*0.55+0.02, u_dim);
  vec3 c = texture(u_t, u_src.xy + clamp(uv,0.004,0.996)*u_src.zw).rgb;
  c = mix(c, c*vec3(0.10,0.14,0.13), u_dim);
  float e = u_side > 0.5 ? v_uv.x : 1.0-v_uv.x;                    // 옆 거울 안쪽 가장자리에는 내 차 옆면이 비친다
  if (abs(u_side) > 0.5) { float k = smoothstep(0.10,0.085, e - 0.05*v_uv.y); c = mix(c, u_body*(0.25+0.6*v_uv.y)*u_amb, k); }
  c *= 1.0 - 0.25*smoothstep(0.2,0.5,length(v_uv-0.5));
  vec3 fr = vec3(0.022,0.024,0.03)*(0.6+u_amb*1.2)*(0.7+0.9*v_uv.y);
  c = mix(c, fr, smoothstep(-bz-1.0, -bz+1.0, d));
  o_col = vec4(c, a);
}`;
  const FS_POST = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o_col; uniform sampler2D u_t, u_b; uniform float u_blur, u_flash, u_exp, u_rage, u_bloom, u_glare, u_after, u_smoke, u_first, u_asp, u_time; uniform vec3 u_tint; uniform vec2 u_gp, u_gp2; uniform vec4 u_mud[5]; uniform vec3 u_mudC[5];
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
void main(){
  vec2 c = v_uv-0.5; vec3 s;
  if (u_blur > 0.003) { s = vec3(0.0); for (int i=0;i<7;i++) s += texture(u_t, 0.5 + c*(1.0 - u_blur*float(i)/7.0*dot(c,c)*4.0)).rgb; s /= 7.0; }
  else s = texture(u_t, v_uv).rgb;
  s += texture(u_b, v_uv).rgb*(u_bloom + u_glare*0.35);
  vec2 as = vec2(u_asp,1.0);
  s = aces(s*u_exp*u_tint);
  s = pow(s, vec3(1.0/2.2));
  float g = dot(s,vec3(0.3,0.59,0.11)); s = mix(vec3(g), s, 1.14);
  float v = dot(c,c);
  s *= 1.0 - v*0.62;
  s = mix(s, vec3(0.95,0.12,0.05), u_rage*smoothstep(0.16,0.5,v)*0.45);
  // 앞유리 얼룩: 천천히 흘러내린다
  for (int i=0;i<5;i++) if (u_mud[i].w > 0.001) {
    vec2 q = (v_uv-u_mud[i].xy)*as; float an = atan(q.y,q.x), rr = length(q)/u_mud[i].z;
    float w = rr + (n2(vec2(an*2.6+float(i)*7.0, 3.0))-0.5)*0.55 + (n2(q*40.0)-0.5)*0.25;
    float drip = smoothstep(0.10,0.05,abs(q.x/u_mud[i].z-0.25)) * step(q.y,0.0) * smoothstep(-2.0,-0.6,q.y/u_mud[i].z);
    float m = max(1.0-smoothstep(0.72,0.84,w), drip)*u_mud[i].w;
    s = mix(s, u_mudC[i]*(0.62+0.5*n2(q*26.0)+0.25*q.y/u_mud[i].z), m*0.94);
  }
  // 매연
  if (u_smoke > 0.002) { float n = n2(v_uv*as*2.6+vec2(u_time*0.25,-u_time*0.9))*0.6+n2(v_uv*as*6.0+vec2(-u_time*0.4,-u_time*1.6))*0.4; s = mix(s, vec3(0.20,0.19,0.18)*(0.6+0.7*n), clamp(u_smoke*(u_first > 0.5 ? 0.40+0.50*n : 0.18+0.5*n*smoothstep(0.0,0.9,v_uv.y)),0.0,0.95)); }
  // 눈부심: 거울에서 퍼지는 빛, 그 뒤에 남는 잔상
  float g1 = length((v_uv-u_gp)*as), g2 = length((v_uv-u_gp2)*as);
  float blob = smoothstep(0.30,0.04,g1)*u_after; s = mix(s, s*vec3(0.30,0.52,0.36)+vec3(0.03,0.0,0.06), blob*0.8); s *= 1.0-0.30*u_after*(1.0-u_glare);
  float wash = u_glare*u_glare*(u_first > 0.5 ? 0.93 : 0.66) + u_glare*(0.62*exp(-g1*3.2)+0.30*exp(-g2*5.0));
  s = mix(s, vec3(1.0,0.985,0.95), clamp(wash,0.0,u_first > 0.5 ? 0.97 : 0.86));
  s = mix(s, vec3(1.0,0.96,0.88), u_flash);
  o_col = vec4(s,1.0);
}`;

  // ------------------------------------------------------------------ 행렬 (열 우선)
  function perspective(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2), d = 1 / (n - f);
    return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * d, -1, 0, 0, 2 * f * n * d, 0];
  }
  function ortho(l, r, b, t, n, f) {
    return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1];
  }
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function lookAt(e, c, upv) {
    const f = norm([c[0] - e[0], c[1] - e[1], c[2] - e[2]]), r = norm(cross(f, upv)), u = cross(r, f);
    return { m: [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1], r, u, f };
  }
  function mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  // 물체 행렬: 행 우선 3x4. R = Ry * Rx * Rz
  function trs(out, x, y, z, ry, rx, rz, sx, sy, sz) {
    const cy = Math.cos(ry), s1 = Math.sin(ry), cx = Math.cos(rx), s2 = Math.sin(rx), cz = Math.cos(rz), s3 = Math.sin(rz);
    out[0] = (cy * cz + s1 * s2 * s3) * sx; out[1] = (-cy * s3 + s1 * s2 * cz) * sy; out[2] = s1 * cx * sz; out[3] = x;
    out[4] = cx * s3 * sx; out[5] = cx * cz * sy; out[6] = -s2 * sz; out[7] = y;
    out[8] = (-s1 * cz + cy * s2 * s3) * sx; out[9] = (s1 * s3 + cy * s2 * cz) * sy; out[10] = cy * cx * sz; out[11] = z;
    return out;
  }
  function mul34(o, a, b) {
    for (let r = 0; r < 3; r++) {
      const i = r * 4;
      for (let c = 0; c < 4; c++) o[i + c] = a[i] * b[c] + a[i + 1] * b[4 + c] + a[i + 2] * b[8 + c] + (c === 3 ? a[i + 3] : 0);
    }
    return o;
  }

  // ------------------------------------------------------------------ 모양 만들기
  function Builder() { this.v = []; }
  Builder.prototype = {
    tri(a, b, c, col, mat, ctr) {
      let n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
      if (ctr) { const m = [(a[0] + b[0] + c[0]) / 3 - ctr[0], (a[1] + b[1] + c[1]) / 3 - ctr[1], (a[2] + b[2] + c[2]) / 3 - ctr[2]]; if (dot(n, m) < 0) n = [-n[0], -n[1], -n[2]]; }
      for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], mat);
    },
    quad(a, b, c, d, col, mat, ctr) { this.tri(a, b, c, col, mat, ctr); this.tri(a, c, d, col, mat, ctr); return this; },
    box(x0, x1, y0, y1, z0, z1, col, mat) {
      const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]; mat = mat || 0;
      return this.frustum([x0, x1, z0, z1, y0], [x0, x1, z0, z1, y1], col, mat, c);
    },
    // 아래 사각형과 위 사각형을 잇는 덩어리. 사각형 = [x0,x1,z0,z1,y]
    frustum(b, t, col, mat, c, topCol, topMat) {
      c = c || [(b[0] + b[1]) / 2, (b[4] + t[4]) / 2, (b[2] + b[3]) / 2];
      const B = [[b[0], b[4], b[2]], [b[1], b[4], b[2]], [b[1], b[4], b[3]], [b[0], b[4], b[3]]];
      const T = [[t[0], t[4], t[2]], [t[1], t[4], t[2]], [t[1], t[4], t[3]], [t[0], t[4], t[3]]];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(B[i], B[j], T[j], T[i], col, mat, c); }
      this.quad(B[0], B[1], B[2], B[3], col, mat, c);
      this.quad(T[0], T[1], T[2], T[3], topCol || col, topMat === undefined ? mat : topMat, c);
      return this;
    },
    cyl(cx, cy, cz, axis, r0, r1, h, seg, col, mat, capCol) {
      const P = (a, r, k) => { const u = Math.cos(a) * r, w = Math.sin(a) * r; return axis === 0 ? [cx + k, cy + u, cz + w] : axis === 1 ? [cx + u, cy + k, cz + w] : [cx + u, cy + w, cz + k]; };
      const c = [cx, cy, cz];
      for (let i = 0; i < seg; i++) {
        const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2;
        this.quad(P(a, r0, -h / 2), P(b, r0, -h / 2), P(b, r1, h / 2), P(a, r1, h / 2), col, mat, c);
        this.tri(P(a, r0, -h / 2), P(b, r0, -h / 2), P(0, 0, -h / 2), capCol || col, mat, c);
        this.tri(P(a, r1, h / 2), P(b, r1, h / 2), P(0, 0, h / 2), capCol || col, mat, c);
      }
      return this;
    },
    // 차체: 앞에서 뒤로 단면을 이어 붙인다. 단면 = [z, 아래 y, 위 y, 너비 절반]
    body(st, col, mat) {
      const sec = (s) => { const [z, b, t, w] = s; return [[-(w - 0.14), t, z], [-w, t - 0.17, z], [-w, b + 0.16, z], [-(w - 0.07), b, z], [w - 0.07, b, z], [w, b + 0.16, z], [w, t - 0.17, z], [w - 0.14, t, z]]; };
      for (let i = 0; i < st.length - 1; i++) {
        const A = sec(st[i]), B = sec(st[i + 1]), c = [0, (st[i][1] + st[i][2]) / 2, (st[i][0] + st[i + 1][0]) / 2];
        for (let k = 0; k < 8; k++) { const j = (k + 1) % 8; this.quad(A[k], A[j], B[j], B[k], k === 3 ? [0.06, 0.06, 0.07] : col, k === 3 ? 0 : mat, c); }
      }
      const cap = (s, inner) => { const A = sec(s), c = [0, (s[1] + s[2]) / 2, inner]; for (let k = 1; k < 7; k++) this.tri(A[0], A[k], A[k + 1], col, mat, c); };
      cap(st[0], 0); cap(st[st.length - 1], 0);
      return this;
    },
    // 유리창이 있는 실내 부분
    cabin(zf, zr, w, y, rf, rr, rw, ry, col, glass) {
      const by = y - 0.03, c = [0, (y + ry) / 2, (zf + zr) / 2];
      const B = [[-w, by, zf], [w, by, zf], [w, by, zr], [-w, by, zr]], T = [[-rw, ry - 0.07, rf], [rw, ry - 0.07, rf], [rw, ry - 0.07, rr], [-rw, ry - 0.07, rr]];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4; this.quad(B[i], B[j], T[j], T[i], col, 1, c);
        const side = i === 1 || i === 3, parts = side ? [[0.07, 0.47], [0.53, 0.93]] : [[0.06, 0.94]];
        const L = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
        const e1 = [B[j][0] - B[i][0], B[j][1] - B[i][1], B[j][2] - B[i][2]], e2 = [T[i][0] - B[i][0], T[i][1] - B[i][1], T[i][2] - B[i][2]];
        let n = norm(cross(e1, e2)); const m = L(L(B[i], B[j], 0.5), L(T[i], T[j], 0.5), 0.5);
        if (dot(n, [m[0] - c[0], m[1] - c[1], m[2] - c[2]]) < 0) n = [-n[0], -n[1], -n[2]];
        const off = (p) => [p[0] + n[0] * 0.012, p[1] + n[1] * 0.012, p[2] + n[2] * 0.012];
        for (const [a, b] of parts) {
          const lo0 = L(B[i], B[j], a), lo1 = L(B[i], B[j], b), hi0 = L(T[i], T[j], a), hi1 = L(T[i], T[j], b);
          this.quad(off(L(lo0, hi0, 0.14)), off(L(lo1, hi1, 0.14)), off(L(lo1, hi1, 0.92)), off(L(lo0, hi0, 0.92)), glass || [0.10, 0.15, 0.20], 4, c);
        }
      }
      this.frustum([-rw, rw, rf, rr, ry - 0.07], [-rw + 0.09, rw - 0.09, rf + 0.1, rr - 0.1, ry], col, 1);
      return this;
    }
  };

  const WHITE = [1, 1, 1], DARK = [0.10, 0.10, 0.12], CHROME = [0.72, 0.74, 0.78];
  function lights(b, zf, zr, w, yf, yr, lw) {
    for (const s of [-1, 1]) {
      const X = (a, c) => (s < 0 ? [-c, -a] : [a, c]);
      let r = X(w - lw, w - 0.05); b.box(r[0], r[1], yf - 0.09, yf + 0.08, zf - 0.03, zf + 0.22, WHITE, 2);
      b.box(r[0], r[1], yr - 0.09, yr + 0.09, zr - 0.16, zr + 0.03, WHITE, 3);
      r = X(w - 0.10, w - 0.005); b.box(r[0], r[1], yf - 0.10, yf - 0.02, zf + 0.02, zf + 0.36, WHITE, s < 0 ? 5 : 6);
      b.box(r[0], r[1], yr - 0.11, yr + 0.01, zr - 0.34, zr + 0.02, WHITE, s < 0 ? 5 : 6);
    }
  }
  function common(b, o) {
    lights(b, o.zf, o.zr, o.lw, o.yf, o.yr, o.w || 0.34);
    b.box(-0.30, 0.30, o.yb + 0.10, o.yb + 0.25, o.zr - 0.04, o.zr + 0.035, [0.95, 0.95, 0.92]);              // 번호판(글자 없음)
    b.box(-0.30, 0.30, o.yb + 0.10, o.yb + 0.25, o.zf - 0.035, o.zf + 0.04, [0.95, 0.95, 0.92]);
    b.box(-0.45, 0.45, o.yf - 0.12, o.yf + 0.03, o.zf - 0.02, o.zf + 0.1, DARK);                            // 그릴
    for (const s of [-1, 1]) {
      const x = s * (o.mw || o.lw); b.box(Math.min(x, x + s * 0.2), Math.max(x, x + s * 0.2), o.my, o.my + 0.14, o.mz, o.mz + 0.12, WHITE, 1);
      for (const z of o.wheels) b.cyl(s * (o.lw - 0.02), o.wr || 0.36, z, 0, (o.wr || 0.36) + 0.09, (o.wr || 0.36) + 0.09, 0.06, 12, [0.05, 0.05, 0.06], 0);
    }
  }
  const WHEELS = {
    hatch: { z: [-1.22, 1.22], x: 0.80, r: 0.33 }, sedan: { z: [-1.45, 1.42], x: 0.83, r: 0.35 }, suv: { z: [-1.42, 1.42], x: 0.88, r: 0.42 },
    sports: { z: [-1.42, 1.38], x: 0.88, r: 0.35 }, player: { z: [-1.42, 1.38], x: 0.88, r: 0.35 }, limo: { z: [-2.45, 2.3], x: 0.90, r: 0.37 }, truck: { z: [-2.95, 1.6, 2.75], x: 1.06, r: 0.5 }
  };
  function buildCar(type) {
    const b = new Builder(), W = WHEELS[type];
    if (type === "hatch") {
      b.body([[-1.95, 0.40, 0.72, 0.74], [-1.78, 0.28, 0.83, 0.86], [-1.05, 0.26, 0.98, 0.90], [1.68, 0.26, 1.02, 0.90], [1.95, 0.38, 0.90, 0.82]], WHITE, 1);
      b.cabin(-1.02, 1.86, 0.80, 1.0, -0.30, 1.42, 0.65, 1.54, WHITE);
      common(b, { zf: -1.93, zr: 1.93, lw: 0.86, yf: 0.66, yr: 0.80, yb: 0.26, my: 1.0, mz: -0.72, wheels: W.z, wr: W.r });
      b.box(-0.6, 0.6, 1.50, 1.56, 1.40, 1.66, WHITE, 1);
    } else if (type === "sedan") {
      b.body([[-2.35, 0.38, 0.68, 0.76], [-2.15, 0.28, 0.79, 0.89], [-1.05, 0.26, 0.92, 0.93], [1.45, 0.26, 0.97, 0.93], [2.12, 0.28, 0.95, 0.90], [2.35, 0.40, 0.84, 0.82]], WHITE, 1);
      b.cabin(-0.95, 1.55, 0.82, 0.95, -0.22, 0.98, 0.65, 1.44, WHITE);
      common(b, { zf: -2.32, zr: 2.33, lw: 0.90, yf: 0.62, yr: 0.76, yb: 0.27, my: 0.95, mz: -0.62, wheels: W.z, wr: W.r });
      b.box(-0.93, 0.93, 0.44, 0.48, -1.0, 0.95, CHROME);
    } else if (type === "suv") {
      b.body([[-2.35, 0.50, 0.92, 0.86], [-2.18, 0.36, 1.05, 0.97], [-1.1, 0.34, 1.16, 1.0], [2.2, 0.34, 1.18, 1.0], [2.35, 0.46, 1.10, 0.95]], WHITE, 1);
      b.cabin(-1.02, 2.2, 0.90, 1.16, -0.42, 1.95, 0.76, 1.84, WHITE);
      common(b, { zf: -2.33, zr: 2.33, lw: 0.96, yf: 0.86, yr: 0.98, yb: 0.38, my: 1.18, mz: -0.75, wheels: W.z, wr: W.r });
      for (const s of [-1, 1]) b.box(s * 0.62 - 0.035, s * 0.62 + 0.035, 1.86, 1.93, -0.25, 1.8, CHROME);
      b.box(-0.9, 0.9, 0.40, 0.58, -2.44, -2.3, DARK); b.cyl(0, 0.98, 2.44, 2, 0.34, 0.34, 0.18, 12, DARK, 0, [0.25, 0.25, 0.27]);
    } else if (type === "sports" || type === "player") {
      b.body([[-2.25, 0.30, 0.48, 0.80], [-1.98, 0.20, 0.60, 0.95], [-1.0, 0.20, 0.77, 0.98], [-0.2, 0.20, 0.80, 0.95], [1.15, 0.20, 0.91, 0.98], [2.05, 0.24, 0.93, 0.96], [2.25, 0.36, 0.84, 0.88]], WHITE, 1);
      b.cabin(-0.80, 1.40, 0.78, 0.82, 0.02, 0.72, 0.58, 1.22, WHITE);
      common(b, { zf: -2.2, zr: 2.23, lw: 0.94, yf: 0.50, yr: 0.76, yb: 0.24, my: 0.82, mz: -0.45, wheels: W.z, wr: W.r, w: 0.30 });
      b.box(-0.86, 0.86, 0.16, 0.22, -2.32, -1.9, DARK); b.box(-0.55, 0.55, 0.22, 0.38, 2.2, 2.29, DARK);
      for (const s of [-1, 1]) b.cyl(s * 0.4, 0.32, 2.28, 2, 0.07, 0.07, 0.12, 8, CHROME, 0, DARK);
      if (type === "sports") {
        b.box(-0.94, 0.94, 1.22, 1.27, 1.78, 2.2, DARK); for (const s of [-1, 1]) { b.box(s * 0.6 - 0.04, s * 0.6 + 0.04, 0.9, 1.23, 1.92, 2.04, DARK); b.box(s * 0.94 - 0.03, s * 0.94 + 0.03, 1.12, 1.34, 1.74, 2.24, WHITE, 1); }
        for (const x of [-0.42, 0.42]) b.quad([x - 0.1, 0.785, -0.98], [x + 0.1, 0.785, -0.98], [x + 0.1, 0.63, -1.95], [x - 0.1, 0.63, -1.95], DARK, 0, [0, 0, -1.4]);
      } else {
        // 주인공 차: 흰 줄무늬 두 개
        for (const x of [-0.2, 0.2]) {
          const q = (y0, z0, y1, z1) => b.quad([x - 0.11, y0, z0], [x + 0.11, y0, z0], [x + 0.11, y1, z1], [x - 0.11, y1, z1], [0.97, 0.97, 0.95], 0, [0, 0, (z0 + z1) / 2]);
          q(0.625, -1.95, 0.785, -1.0); q(0.785, -1.0, 0.805, -0.82); q(1.232, 0.12, 1.232, 0.62); q(0.935, 1.44, 0.945, 2.04);
        }
        b.box(-0.84, 0.84, 1.02, 1.06, 1.86, 2.18, WHITE, 1); for (const s of [-1, 1]) b.box(s * 0.6 - 0.04, s * 0.6 + 0.04, 0.9, 1.03, 1.96, 2.06, DARK);
      }
    } else if (type === "limo") {
      b.body([[-3.5, 0.40, 0.72, 0.84], [-3.3, 0.28, 0.84, 0.96], [-2.0, 0.26, 0.97, 1.0], [2.5, 0.26, 1.0, 1.0], [3.25, 0.28, 0.97, 0.96], [3.5, 0.42, 0.86, 0.88]], WHITE, 1);
      b.cabin(-1.85, 2.65, 0.88, 0.99, -1.15, 2.1, 0.70, 1.48, WHITE, [0.03, 0.03, 0.05]);
      common(b, { zf: -3.47, zr: 3.48, lw: 0.96, yf: 0.64, yr: 0.78, yb: 0.27, my: 0.99, mz: -1.5, wheels: W.z, wr: W.r });
      const GOLD = [0.93, 0.72, 0.22];
      b.box(-1.01, 1.01, 0.46, 0.52, -2.0, 1.85, GOLD); b.box(-0.03, 0.03, 0.84, 1.02, -3.42, -3.3, GOLD); b.box(-0.48, 0.48, 0.52, 0.72, -3.54, -3.44, GOLD);
      for (const s of [-1, 1]) { b.box(s * 0.82 - 0.012, s * 0.82 + 0.012, 0.8, 1.45, -3.0, -2.976, CHROME); b.box(s * 0.82 - 0.01, s * 0.82 + 0.01, 1.2, 1.45, -2.97, -2.55, [0.85, 0.08, 0.1]); }
      b.box(-0.32, 0.32, 1.485, 1.52, -0.2, 0.7, [0.05, 0.05, 0.07]);
    } else {
      // 트럭: 운전실 + 짐칸 + 위태롭게 쌓인 상자
      b.frustum([-1.14, 1.14, -3.9, -2.05, 0.5], [-1.14, 1.14, -3.9, -2.05, 1.35], WHITE, 1);
      b.cabin(-3.88, -2.06, 1.13, 1.36, -3.55, -2.12, 1.02, 2.42, WHITE);
      lights(b, -3.9, 3.88, 1.12, 0.86, 0.86, 0.36);
      b.box(-1.16, 1.16, 0.42, 0.66, -3.98, -3.8, DARK); b.box(-0.6, 0.6, 0.9, 1.2, -3.93, -3.85, DARK);
      b.box(-0.45, 0.45, 0.55, 0.85, -2.05, 3.8, DARK); b.box(-1.2, 1.2, 0.92, 1.08, -1.95, 3.9, [0.35, 0.37, 0.42]);
      for (const s of [-1, 1]) b.box(s * 1.18 - 0.04, s * 1.18 + 0.04, 1.08, 1.5, -1.95, 3.9, [0.25, 0.45, 0.72]);
      b.box(-1.2, 1.2, 1.08, 1.5, 3.82, 3.9, [0.25, 0.45, 0.72]); b.box(-1.2, 1.2, 1.08, 2.2, -1.95, -1.87, [0.25, 0.45, 0.72]);
      const tones = [[0.80, 0.60, 0.36], [0.72, 0.52, 0.30], [0.86, 0.68, 0.44], [0.62, 0.44, 0.26]]; let k = 0;
      for (let layer = 0; layer < 4; layer++) for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
        if (layer === 3 && (i + j) % 2) continue;
        const h = 0.86, x = -0.55 + j * 1.1 + (hash(k) - 0.5) * 0.16 * layer, z = -1.25 + i * 1.12 + (hash(k + 50) - 0.5) * 0.2, y = 1.08 + layer * h, w = 0.51;
        b.box(x - w, x + w, y, y + h - 0.03, z - 0.52, z + 0.52, tones[k++ % 4]);
        b.box(x - 0.07, x + 0.07, y + h - 0.03, y + h - 0.02, z - 0.52, z + 0.52, [0.93, 0.86, 0.62]);
      }
      b.box(-1.16, 1.16, 3.70, 3.75, 0.9, 0.98, [0.9, 0.2, 0.2]);
      for (const s of [-1, 1]) b.box(s * 1.17 - 0.02, s * 1.17 + 0.02, 1.3, 3.75, 0.9, 0.98, [0.9, 0.2, 0.2]);
    }
    return b;
  }

  function buildMeshes() {
    const M = {};
    for (const t of ["hatch", "sedan", "suv", "sports", "player", "limo", "truck"]) M["car_" + t] = buildCar(t);
    let b = M.wheel = new Builder(); b.cyl(0, 0, 0, 0, 1, 1, 0.68, 14, [0.07, 0.07, 0.08], 0, [0.09, 0.09, 0.10]);
    for (const s of [-1, 1]) { b.cyl(s * 0.35, 0, 0, 0, 0.62, 0.55, 0.05, 10, [0.68, 0.70, 0.74], 0); b.box(Math.min(s * 0.36, s * 0.40), Math.max(s * 0.36, s * 0.40), -0.55, 0.55, -0.09, 0.09, DARK); b.box(Math.min(s * 0.36, s * 0.40), Math.max(s * 0.36, s * 0.40), -0.09, 0.09, -0.55, 0.55, DARK); }
    // 고가도로 8m 조각 (z: 0 ~ -8)
    b = M.deck = new Builder();
    { const c = [0.5, -0.8, -4], G = WHITE;
      b.quad([-11.3, 0, 0], [12.3, 0, 0], [12.3, 0, -8], [-11.3, 0, -8], G, 9, c);
      for (const [x0, x1] of [[-11.3, -10.8], [11.8, 12.3]]) b.box(x0, x1, 0.0, 0.24, -8, 0, [0.62, 0.61, 0.58]);
      b.quad([-11.3, 0.2, 0], [-11.3, -1.1, 0], [-11.3, -1.1, -8], [-11.3, 0.2, -8], [0.55, 0.55, 0.54], 0, c);
      b.quad([12.3, 0.2, 0], [12.3, -1.1, 0], [12.3, -1.1, -8], [12.3, 0.2, -8], [0.55, 0.55, 0.54], 0, c);
      b.quad([-11.3, -1.1, 0], [12.3, -1.1, 0], [12.3, -1.1, -8], [-11.3, -1.1, -8], [0.42, 0.42, 0.43], 0, c);
      for (const x of [-7.5, 0.5, 8.5]) b.box(x - 1.2, x + 1.2, -3.0, -1.1, -8, 0, [0.46, 0.47, 0.48]); }
    // 가드레일 4m 조각 (원점 = 안쪽 면, 바깥쪽 +x)
    b = M.rail = new Builder();
    { const g = [0.74, 0.77, 0.80];
      b.box(0.0, 0.07, 0.42, 0.60, -4, 0, g); b.box(0.05, 0.11, 0.55, 0.68, -4, 0, [0.5, 0.52, 0.55]); b.box(0.0, 0.09, 0.66, 0.84, -4, 0, g);
      for (const z of [-1, -3]) { b.box(0.08, 0.2, 0, 0.86, z - 0.06, z + 0.06, [0.45, 0.47, 0.5]); }
      b.box(-0.02, 0.02, 0.6, 0.7, -2.08, -1.92, [1, 0.62, 0.1], 7); }
    // 부러진 가드레일 끝
    b = M.stub = new Builder(); b.box(0.08, 0.2, 0, 0.5, -0.06, 0.06, [0.45, 0.47, 0.5]); b.box(0.1, 0.9, 0.3, 0.42, -0.5, 0.3, [0.74, 0.77, 0.80]);
    b = M.pillar = new Builder(); b.box(-2.3, 2.3, -58, -4, -1.5, 1.5, [0.60, 0.60, 0.59]); b.frustum([-2.3, 2.3, -1.5, 1.5, -7.6], [-10.2, 10.2, -1.5, 1.5, -3], [0.64, 0.64, 0.62], 0, [0, -5, 0]);
    b = M.lamp = new Builder(); b.cyl(0, 4.4, 0, 1, 0.13, 0.08, 8.8, 7, [0.45, 0.48, 0.52], 0); b.box(-2.3, 0, 8.7, 8.82, -0.06, 0.06, [0.45, 0.48, 0.52]); b.box(-2.7, -1.8, 8.62, 8.76, -0.17, 0.17, [0.4, 0.42, 0.46]); b.box(-2.62, -1.88, 8.58, 8.62, -0.13, 0.13, [1, 0.86, 0.6], 7);
    // 1인칭 운전석 (차 좌표, 앞 = -z). 눈 위치는 EYE.
    b = M.cockpit = new Builder(); { const D = [0.115, 0.12, 0.14], D2 = [0.075, 0.08, 0.095], P = [0.09, 0.09, 0.105], c = [0, 0.3, 0];
      b.quad([-0.97, 0.80, -0.36], [0.97, 0.80, -0.36], [0.97, 0.915, -0.62], [-0.97, 0.915, -0.62], D, 0, c); b.quad([-0.97, 0.915, -0.62], [0.97, 0.915, -0.62], [0.95, 0.885, -1.02], [-0.95, 0.885, -1.02], D2, 0, c);
      b.quad([-0.97, 0.35, -0.30], [0.97, 0.35, -0.30], [0.97, 0.80, -0.36], [-0.97, 0.80, -0.36], D2, 0, [0, 0.5, -2]);
      b.frustum([-0.53, -0.11, -0.66, -0.44, 0.88], [-0.50, -0.14, -0.66, -0.47, 0.975], D2, 0);                                  // 계기판 덮개
      b.box(0.10, 0.44, 0.80, 0.905, -0.46, -0.40, [0.03, 0.035, 0.05]); b.box(0.13, 0.41, 0.815, 0.89, -0.40, -0.395, [0.05, 0.16, 0.24]);   // 가운데 화면(글자 없음)
      for (const x of [0.56, 0.72, 0.88, -0.86, -0.70]) b.box(x - 0.055, x + 0.055, 0.835, 0.885, -0.47, -0.41, [0.03, 0.03, 0.035]);
      for (const s of [-1, 1]) {                                                                                                   // 앞기둥, 문
        const A = [s * 0.99, 0.86, -1.0], B = [s * 0.70, 1.50, -0.12], w = 0.045; b.quad([A[0], A[1], A[2]], [A[0] - s * w, A[1], A[2]], [B[0] - s * w, B[1], B[2]], [B[0] + s * 0.03, B[1], B[2]], P, 0, [0, 1, 2]);
        b.box(Math.min(s * 0.90, s * 1.0), Math.max(s * 0.90, s * 1.0), 0.4, 0.885, -0.95, 1.2, D2);
      }
      b.box(-0.80, 0.80, 1.44, 1.58, -0.34, 0.4, P); }
    b = M.hood = new Builder(); 
    { const c = [0, 0, -1.6]; const Q = (x0, x1, y0, y1, z0, z1, col, m) => b.quad([x0, y0, z0], [x1, y0, z0], [x1 * 0.96, y1, z1], [x0 * 0.96, y1, z1], col, m, c);
      Q(-0.95, 0.95, 0.875, 0.83, -1.0, -1.6, WHITE, 1); Q(-0.912, 0.912, 0.83, 0.735, -1.6, -2.15, WHITE, 1); Q(-0.876, 0.876, 0.735, 0.5, -2.15, -2.3, WHITE, 1);
      for (const x of [-0.2, 0.2]) { b.quad([x - 0.11, 0.881, -1.0], [x + 0.11, 0.881, -1.0], [x + 0.108, 0.836, -1.6], [x - 0.108, 0.836, -1.6], [0.97, 0.97, 0.95], 0, c); b.quad([x - 0.108, 0.836, -1.6], [x + 0.108, 0.836, -1.6], [x + 0.105, 0.741, -2.15], [x - 0.105, 0.741, -2.15], [0.97, 0.97, 0.95], 0, c); } }
    b = M.steer = new Builder(); { const n = 28, R0 = 0.19, q = 0.017, G = [0.06, 0.06, 0.07]; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, e = (i + 1) / n * 6.2832, grip = (i > 0 && i < 4) || (i > 9 && i < 13) ? [0.16, 0.16, 0.19] : G; for (let k = 0; k < 6; k++) { const u = k / 6 * 6.2832, v = (k + 1) / 6 * 6.2832, P = (t, w) => [Math.cos(t) * (R0 + Math.cos(w) * q), Math.sin(t) * (R0 + Math.cos(w) * q), Math.sin(w) * q]; b.quad(P(a, u), P(e, u), P(e, v), P(a, v), grip, 0, [Math.cos(a) * R0, Math.sin(a) * R0, 0]); } }
      b.cyl(0, 0, 0, 2, 0.062, 0.055, 0.035, 14, [0.09, 0.09, 0.11], 0, [0.12, 0.12, 0.15]); b.box(-0.18, 0.18, -0.018, 0.018, -0.008, 0.008, [0.13, 0.13, 0.16]); b.box(-0.018, 0.018, -0.18, 0, -0.008, 0.008, [0.13, 0.13, 0.16]); b.box(-0.012, 0.012, 0.172, 0.21, -0.02, 0.02, [0.9, 0.2, 0.12]); }
    b = M.cube = new Builder(); b.box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, WHITE, 10);
    b = M.glow = new Builder(); b.box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, WHITE, 7);
    b = M.building = new Builder(); b.box(-0.5, 0.5, 0, 1, -0.5, 0.5, WHITE, 8);
    b = M.tree = new Builder(); b.cyl(0, 0.8, 0, 1, 0.22, 0.16, 1.8, 5, [0.35, 0.25, 0.16], 0); b.cyl(0, 2.5, 0, 1, 1.5, 0.75, 2.2, 7, WHITE, 10); b.cyl(0, 4.2, 0, 1, 1.15, 0.05, 2.4, 7, [1.1, 1.1, 1.05], 10);
    b = M.hill = new Builder(); { const seg = 9; let last = null; for (let r = 0; r < 4; r++) { const R = [1, 0.72, 0.36, 0][r], y = [0, 0.38, 0.78, 1][r], ring = []; for (let i = 0; i <= seg; i++) { const k = i % seg, a = k / seg * 6.283 + r * 0.3, q = R * (0.82 + 0.36 * hash(k * 3 + r * 17)); ring.push([Math.cos(a) * q, y * (r === 3 ? 1 : 0.9 + 0.2 * hash(k + r * 7)), Math.sin(a) * q]); } if (last) for (let i = 0; i < seg; i++) b.quad(last[i], last[i + 1], ring[i + 1], ring[i], WHITE, 10, [0, -0.3, 0]); last = ring; } }
    b = M.arch = new Builder(); { const pts = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 - i / 10); pts.push([0.5 + Math.cos(a) * 12.7, 0.2 + Math.pow(Math.sin(a), 0.7) * 8.2]); } for (let i = 0; i < 10; i++) { const p = pts[i], q = pts[i + 1], c = [0.5, 2, 0]; for (const z of [-0.14, 0.14]) b.quad([p[0], p[1], z], [q[0], q[1], z], [q[0] * 0.965 + 0.017, q[1] * 0.955, z], [p[0] * 0.965 + 0.017, p[1] * 0.955, z], [0.86, 0.88, 0.9], 0, [0.5, 2, 0]); b.quad([p[0], p[1], -0.14], [q[0], q[1], -0.14], [q[0], q[1], 0.14], [p[0], p[1], 0.14], [0.86, 0.88, 0.9], 0, c); } }
    b = M.gantry = new Builder(); { const g = [0.55, 0.58, 0.62]; b.box(12.32, 12.72, -1.2, 5.6, -0.2, 0.2, g); b.box(12.5, 18.8, 5.0, 5.3, -0.15, 0.15, g); b.box(12.5, 18.8, 3.2, 3.4, -0.1, 0.1, g); }
    const uvq = (P) => { const m = new Builder(), uv = [[0, 1], [1, 1], [1, 0], [0, 0]], n = P.n; for (const i of [0, 1, 2, 0, 2, 3]) m.v.push(P[i][0], P[i][1], P[i][2], n[0], n[1], n[2], uv[i][0], uv[i][1], 0, 13); return m; };
    M.sign = uvq(Object.assign([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]], { n: [0, 0, 1] }));
    M.paint = uvq(Object.assign([[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]], { n: [0, 1, 0] }));
    const flat = (mat) => { const m = new Builder(); m.quad([-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], WHITE, mat, [0, -1, 0]); return m; };
    M.blob = flat(14); M.mark = flat(15); M.ground = flat(11);
    b = M.ring = new Builder(); for (let i = 0; i < 40; i++) { if (i % 5 === 4) continue; const a = i / 40 * 6.2832, c = (i + 1) / 40 * 6.2832; b.quad([Math.cos(a), 0, Math.sin(a)], [Math.cos(c), 0, Math.sin(c)], [Math.cos(c) * 0.86, 0, Math.sin(c) * 0.86], [Math.cos(a) * 0.86, 0, Math.sin(a) * 0.86], WHITE, 7, [0, -1, 0]); }
    b = M.arrow = new Builder(); b.cyl(0, 0.45, 0, 1, 0.02, 0.62, 0.9, 4, WHITE, 7); b.box(-0.2, 0.2, 0.9, 1.6, -0.2, 0.2, WHITE, 7);
    b = M.carton = new Builder(); b.box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, WHITE, 10); b.box(-0.09, 0.09, -0.505, 0.505, -0.505, 0.505, [1.25, 1.35, 1.5], 10);
    b = M.cup = new Builder(); b.cyl(0, 0, 0, 1, 0.12, 0.17, 0.36, 8, WHITE, 10, [0.4, 0.25, 0.15]);
    b = M.peel = new Builder(); b.cyl(0, 0, 0, 1, 0.05, 0.22, 0.12, 6, WHITE, 10);
    b = M.canopy = new Builder(); { const seg = 12, R = [[2.6, 0], [2.45, 0.7], [1.85, 1.35], [0.95, 1.75], [0, 1.9]]; for (let r = 0; r < 4; r++) for (let i = 0; i < seg; i++) { const a = i / seg * 6.2832, c = (i + 1) / seg * 6.2832, p = (k, t) => [Math.cos(t) * R[k][0], R[k][1] + 3.2, Math.sin(t) * R[k][0]]; b.quad(p(r, a), p(r, c), p(r + 1, c), p(r + 1, a), i % 2 ? WHITE : [0.98, 0.35, 0.22], 0, [0, 2, 0]); } for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832, x = Math.cos(a) * 2.5, z = Math.sin(a) * 2.5; b.quad([x, 3.25, z], [x + 0.05, 3.25, z + 0.05], [0.05, 0.7, 0.05], [0, 0.7, 0], [0.9, 0.9, 0.9], 0); } }
    b = M.person = new Builder(); { const soot = [0.13, 0.12, 0.12], skin = [0.33, 0.25, 0.21];
      b.box(-0.3, 0.3, -0.2, 0.55, -0.18, 0.18, WHITE, 10); b.cyl(0, 0.85, 0, 1, 0.26, 0.24, 0.5, 9, skin, 0, soot); b.box(-0.27, 0.27, 1.02, 1.24, -0.26, 0.2, soot);
      for (const s of [-1, 1]) { b.box(s * 0.42 - 0.1, s * 0.42 + 0.1, 0.3, 1.0, -0.1, 0.1, soot); b.box(s * 0.16 - 0.11, s * 0.16 + 0.11, -0.85, -0.2, -0.12, 0.12, soot); b.box(s * 0.1 - 0.05, s * 0.1 + 0.05, 0.86, 0.96, 0.23, 0.27, WHITE); b.box(s * 0.24 - 0.07, s * 0.24 + 0.07, 1.2, 1.42, -0.1, 0.08, soot); } }
    return M;
  }

  // ------------------------------------------------------------------ 한글 표지판 그림
  const SIGNS = [
    ["참교육 분기점", "2 km  직진", "#0b6b3a"], ["분노 나들목", "오른쪽 500 m", "#0b6b3a"], ["1차로는 추월차로", "추월 뒤 비워 주세요", "#0d4fa3"],
    ["갓길 통행 금지", "구급차가 지나갑니다", "#0d4fa3"], ["안전거리 확보", "앞차와 100 m", "#0b6b3a"], ["졸음 쉼터", "3 km  푹 자고 가요", "#0b6b3a"],
    ["전방 추락 주의", "낙하산 대여 형님상사", "#7a3b12"], ["깜빡이는 배려", "켜면 멋있습니다", "#0d4fa3"]
  ];
  function drawAtlas() {
    const c = document.createElement("canvas"); c.width = 2048; c.height = 1024;
    const g = c.getContext("2d"), F = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
    g.textAlign = "center"; g.textBaseline = "middle";
    SIGNS.forEach((s, i) => {
      const x = (i % 4) * 512, y = Math.floor(i / 4) * 256;
      g.fillStyle = "#f4f6f4"; g.fillRect(x + 4, y + 4, 504, 248); g.fillStyle = s[2]; g.fillRect(x + 14, y + 14, 484, 228);
      g.fillStyle = "#fff"; g.font = "bold 66px " + F; g.fillText(s[0], x + 256, y + 96, 460); g.font = "bold 42px " + F; g.fillText(s[1], x + 256, y + 184, 450);
    });
    ["추월", "2차로", "3차로", "천천히"].forEach((t, i) => { g.fillStyle = "#f2f2ee"; g.font = "bold 170px " + F; g.fillText(t, i * 512 + 256, 512 + 132, 480); });
    ["4차로", "5차로"].forEach((t, i) => { g.font = "bold 170px " + F; g.fillText(t, (i + 1) * 512 + 256, 768 + 132, 480); });
    // 화살표
    g.fillStyle = "#f2f2ee"; g.beginPath(); g.moveTo(256, 780); g.lineTo(420, 880); g.lineTo(300, 880); g.lineTo(300, 1015); g.lineTo(212, 1015); g.lineTo(212, 880); g.lineTo(92, 880); g.fill();
    return c;
  }

  // ------------------------------------------------------------------ 시간대별 색
  const TIMES = {
    day:    { sun: [0.46, 0.80, 0.36], sunC: [2.7, 2.45, 2.05], sky: [0.62, 0.78, 1.05], gnd: [0.34, 0.33, 0.30], fog: [0.62, 0.79, 0.95], zen: [0.12, 0.36, 0.86], den: 0.0017, night: 0, wet: 0, exp: 0.60, head: 0, lamp: 0, tint: [1, 1, 1] },
    sunset: { sun: [-0.74, 0.46, -0.42], sunC: [2.9, 1.62, 0.85], sky: [0.62, 0.50, 0.72], gnd: [0.34, 0.24, 0.24], fog: [0.98, 0.56, 0.36], zen: [0.22, 0.20, 0.52], den: 0.0021, night: 0.22, wet: 0, exp: 0.66, head: 0.35, lamp: 0.5, tint: [1.04, 0.98, 0.95] },
    night:  { sun: [0.42, 0.80, 0.30], sunC: [0.17, 0.23, 0.46], sky: [0.085, 0.115, 0.235], gnd: [0.05, 0.05, 0.09], fog: [0.022, 0.034, 0.080], zen: [0.006, 0.010, 0.035], den: 0.0024, night: 1, wet: 0, exp: 1.12, head: 1, lamp: 1, tint: [0.98, 1, 1.05] },
    rain:   { sun: [0.25, 0.92, 0.25], sunC: [0.60, 0.66, 0.74], sky: [0.42, 0.49, 0.60], gnd: [0.22, 0.23, 0.25], fog: [0.34, 0.41, 0.50], zen: [0.20, 0.25, 0.33], den: 0.0044, night: 0.42, wet: 1, exp: 0.95, head: 0.8, lamp: 0.7, tint: [0.95, 1, 1.05] }
  };
  const NPC_COLOR = { slowlane: [0.96, 0.55, 0.72], cutin: [0.74, 0.62, 0.42], shoulder: [0.95, 0.93, 0.86], weave: [1.0, 0.80, 0.05], drift: [0.45, 0.88, 0.55], stealth: [0.055, 0.055, 0.075], tailgate: [0.80, 0.09, 0.08], cargo: [0.20, 0.52, 0.86], brakecheck: [0.58, 0.22, 0.80], gang: [0.035, 0.035, 0.045] };
  const CIV_COLOR = [[0.90, 0.91, 0.92], [0.60, 0.63, 0.67], [0.30, 0.34, 0.40], [0.93, 0.93, 0.88], [0.36, 0.52, 0.62], [0.55, 0.30, 0.26], [0.78, 0.80, 0.82], [0.24, 0.40, 0.36]];
  const PLAYER_COLOR = [0.05, 0.33, 0.98];

  // ================================================================== 만들기
  function create(canvas) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance", stencil: false, depth: false });
    if (!gl) return null;
    let failed = "";

    function program(vs, fs, name) {
      const mk = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { failed = name; console.error("[셰이더 오류] " + name + (type === gl.VERTEX_SHADER ? " VS" : " FS") + "\n" + gl.getShaderInfoLog(s)); }
        return s;
      };
      const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { failed = name; console.error("[셰이더 연결 오류] " + name + "\n" + gl.getProgramInfoLog(p)); }
      const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace("[0]", ""); u[k] = gl.getUniformLocation(p, a.name); }
      return { p, u };
    }
    const P = {
      main: program(VS_MAIN, FS_MAIN, "main"), shadow: program(VS_SHADOW, FS_SHADOW, "shadow"), sky: program(VS_FULL, FS_SKY, "sky"),
      part: program(VS_PART, FS_PART, "part"), down: program(VS_FULL, FS_DOWN, "down"), up: program(VS_FULL, FS_UP, "up"), post: program(VS_FULL, FS_POST, "post"), panel: program(VS_PANEL, FS_PANEL, "panel")
    };
    if (failed) return null;

    // 인스턴스 묶음
    const STRIDE = 20, meshes = {};
    const src = buildMeshes();
    for (const k in src) {
      const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(src[k].v), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
      gl.bindBuffer(gl.ARRAY_BUFFER, ib);
      for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16); gl.vertexAttribDivisor(3 + i, 1); }
      meshes[k] = { vao, ib, count: src[k].v.length / 10, data: new Float32Array(STRIDE * 16), n: 0, cap: 0 };
    }
    gl.bindVertexArray(null);
    const COCKPIT = ["cockpit", "hood", "steer"], IN_MIRROR = { deck: 1, rail: 1, wheel: 1, lamp: 1, carton: 1, building: 1, ground: 1, arch: 1, stub: 1, cube: 1 };
    const DECALS = ["blob", "mark", "paint"], NO_SHADOW = { cockpit: 1, hood: 1, steer: 1, blob: 1, mark: 1, paint: 1, ground: 1, ring: 1, arrow: 1, hill: 1 };
    function add(name, m, r, g, b, w, p0, p1, p2, p3) {
      const q = meshes[name];
      if ((q.n + 1) * STRIDE > q.data.length) { const d = new Float32Array(q.data.length * 2); d.set(q.data); q.data = d; }
      const o = q.n++ * STRIDE, d = q.data;
      for (let i = 0; i < 12; i++) d[o + i] = m[i];
      d[o + 12] = r; d[o + 13] = g; d[o + 14] = b; d[o + 15] = w; d[o + 16] = p0 || 0; d[o + 17] = p1 || 0; d[o + 18] = p2 || 0; d[o + 19] = p3 || 0;
    }
    function upload() {
      for (const k in meshes) {
        const q = meshes[k]; if (!q.n) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, q.ib);
        if (q.cap < q.data.length) { q.cap = q.data.length; }
        gl.bufferData(gl.ARRAY_BUFFER, q.cap * 4, gl.DYNAMIC_DRAW);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, q.data, 0, q.n * STRIDE);
      }
    }
    function drawAll(filter) { for (const k in meshes) { const q = meshes[k]; if (!q.n || !filter(k)) continue; gl.bindVertexArray(q.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, q.count, q.n); } }

    // 화질 단계: 해상도 상한, 그림자, 입자 수, 풍경 거리, 거울 주기, 가장자리 다듬기
    const QUALITY = [
      { dpr: 1.75, sh: 2048, parts: 2600, puff: 1, far: 1, rain: 620, mirror: 0, ms: 4 },
      { dpr: 1.5, sh: 1024, parts: 1300, puff: 0.65, far: 0.78, rain: 380, mirror: 1, ms: 4 },
      { dpr: 1.25, sh: 768, parts: 700, puff: 0.42, far: 0.6, rain: 220, mirror: 2, ms: 2 }
    ];
    let Q = QUALITY[0], msNow = 0;

    // 입자
    const PMAX = 4200, pbuf = new Float32Array(PMAX * 12); let pn = 0;
    const pvao = gl.createVertexArray(), pq = gl.createBuffer(), pi = gl.createBuffer();
    gl.bindVertexArray(pvao); gl.bindBuffer(gl.ARRAY_BUFFER, pq); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, pi); gl.bufferData(gl.ARRAY_BUFFER, pbuf.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
    const emptyVao = gl.createVertexArray(); gl.bindVertexArray(null);
    function sprite(X, Y, Z, s, r, g, b, a, vx, vy, vz, kind) {
      if (pn >= PMAX) return; const o = pn++ * 12;
      pbuf[o] = X; pbuf[o + 1] = Y; pbuf[o + 2] = Z; pbuf[o + 3] = s; pbuf[o + 4] = r; pbuf[o + 5] = g; pbuf[o + 6] = b; pbuf[o + 7] = a; pbuf[o + 8] = vx; pbuf[o + 9] = vy; pbuf[o + 10] = vz; pbuf[o + 11] = kind;
    }

    // 그림판
    const atlas = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, drawAtlas()); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const aniso = gl.getExtension("EXT_texture_filter_anisotropic"); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    const cellUV = (i) => [(i % 4) / 4, Math.floor(i / 4) / 4, 0.25, 0.25];

    // 그림자
    let SH = 0, shTex = null; const shFbo = gl.createFramebuffer();
    function makeShadow(size) {
    if (size === SH) return; if (shTex) gl.deleteTexture(shTex);
    SH = size; shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    }
    makeShadow(Q.sh);

    // 화면 버퍼
    const canHdr = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
    let hdr = canHdr, W = 0, H = 0, T = null, scale = 1;
    function makeTargets(w, h) {
      if (T) { gl.deleteFramebuffer(T.ms); gl.deleteRenderbuffer(T.rc); gl.deleteRenderbuffer(T.rd); for (const l of [T.scene].concat(T.lv)) { gl.deleteTexture(l.t); gl.deleteFramebuffer(l.f); } }
      const fmt = hdr ? gl.RGBA16F : gl.RGBA8, type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
      const tex = (tw, th) => {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, tw, th, 0, gl.RGBA, type, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { t, f, w: tw, h: th };
      };
      const o = { scene: tex(w, h), lv: [] };
      let good = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      let lw = w, lh = h; for (let i = 0; i < 5; i++) { lw = Math.max(2, lw >> 1); lh = Math.max(2, lh >> 1); o.lv.push(tex(lw, lh)); }
      msNow = Q.ms; const sm = Math.min(Q.ms, (gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) || [0])[0] || 0);
      o.rc = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, o.rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, sm, fmt, w, h);
      o.rd = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, o.rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, sm, gl.DEPTH_COMPONENT24, w, h);
      o.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, o.ms);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, o.rc); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, o.rd);
      good = good && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); T = o; W = w; H = h;
      if (!good && hdr) { console.warn("HDR 버퍼를 쓸 수 없어 일반 색으로 그립니다."); hdr = false; makeTargets(w, h); }
    }
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, Q.dpr) * scale;
      const w = Math.max(16, Math.round(canvas.clientWidth * dpr)), h = Math.max(16, Math.round(canvas.clientHeight * dpr));
      if (w !== W || h !== H || msNow !== Q.ms) { canvas.width = w; canvas.height = h; makeTargets(w, h); }
    }

    // 거울 버퍼: 위 = 룸미러(640x164), 아래 = 좌우 옆거울(320x236)
    const MW = 640, MH = 400, MROOM = [0, 236, 640, 164], MSIDE = [[0, 0, 320, 236], [320, 0, 320, 236]]; let mir = null;
    function mirrorBuffer() {
      if (mir) return mir;
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, MW, MH, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, MW, MH);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      return (mir = { t, f });
    }
    // 계기판 그림: 속도와 회전계
    const dial = document.createElement("canvas"); dial.width = 384; dial.height = 144; const dg = dial.getContext("2d"), dialTex = gl.createTexture(); let dialKey = "";
    gl.bindTexture(gl.TEXTURE_2D, dialTex); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    function drawDial(S) {
      const kmh = Math.round(S.player.vz * 3.6), key = kmh + "|" + Math.round(S.boost * 20) + "|" + Math.round(S.hp / 5) + S.boosting; if (key === dialKey) return; dialKey = key;
      const g = dg; g.fillStyle = "#05070c"; g.fillRect(0, 0, 384, 144); g.lineCap = "butt";
      const arc = (x, v, c) => { g.lineWidth = 13; g.strokeStyle = "#1d2432"; g.beginPath(); g.arc(x, 82, 52, 2.5, 6.92); g.stroke(); g.strokeStyle = c; g.beginPath(); g.arc(x, 82, 52, 2.5, 2.5 + 4.42 * clamp(v, 0.01, 1)); g.stroke(); const a = 2.5 + 4.42 * clamp(v, 0, 1); g.lineWidth = 5; g.strokeStyle = "#ff5a3c"; g.beginPath(); g.moveTo(x + Math.cos(a) * 14, 82 + Math.sin(a) * 14); g.lineTo(x + Math.cos(a) * 58, 82 + Math.sin(a) * 58); g.stroke(); };
      arc(64, kmh / 220, "#e9eef8"); arc(320, S.boost, "#4aa8ff");
      g.textAlign = "center"; g.fillStyle = S.boosting ? "#7fd0ff" : "#ffffff"; g.font = "bold 70px sans-serif"; g.fillText(String(kmh), 192, 84); g.fillStyle = "#9aa6bd"; g.font = "bold 22px sans-serif"; g.fillText("km/h", 192, 112);
      g.fillStyle = "#1d2432"; g.fillRect(138, 124, 108, 9); g.fillStyle = S.hp < 35 ? "#ff4636" : "#4bd670"; g.fillRect(138, 124, 108 * S.hp / 100, 9);
      gl.bindTexture(gl.TEXTURE_2D, dialTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, dial);
    }

    // ---------------------------------------------------------------- 효과
    const fx = { parts: [], debris: [], marks: [], lights: [], fires: [], shake: 0, flash: 0, after: 0, t: 0, queue: [] };
    function part(o) { if (fx.parts.length < Q.parts) fx.parts.push(Object.assign({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0.3, gs: 0, r: 1, g: 1, b: 1, a: 1, life: 1, t: 0, kind: 0, grav: 0, drag: 0.8, rot: Math.random() * 6.28, seed: Math.random() * 40 + 1, floor: true }, o)); }
    const dimmed = () => (opt.soft ? 0.4 : 1), few = (n) => (n < 3 ? n : Math.max(2, Math.round(n * Q.puff)));   // 눈부심 약하게, 화질에 따른 입자 수
    function sparks(x, y, z, n, pow, vz, nx) {
      n = few(n);
      for (let i = 0; i < n; i++) part({ x, y, z, vx: rnd(-1, 1) * pow * 0.6 + (nx || 0) * pow * 0.3, vy: rnd(0.1, 1) * pow * 0.6, vz: (vz || 0) * 0.75 + rnd(-1, 1) * pow * 0.6, s: rnd(0.025, 0.055), r: 6, g: rnd(2.2, 4), b: 0.7, life: rnd(0.25, 0.7), kind: 2, grav: 14, drag: 0.6 });
    }
    function smoke(x, y, z, n, o) {
      n = few(n);
      for (let i = 0; i < n; i++) { const c = o.c === undefined ? 0.7 : o.c; part({ x: x + rnd(-1, 1) * (o.sp || 0.4), y: y + rnd(0, 0.4), z: z + rnd(-1, 1) * (o.sp || 0.4), vx: rnd(-1, 1) * (o.v || 1), vy: rnd(0.2, 1) * (o.up || 1.5), vz: (o.vz || 0) + rnd(-1, 1) * (o.v || 1), s: (o.s || 0.5) * rnd(0.7, 1.3), gs: o.gs || 1.4, r: c, g: c * (o.g || 1), b: c * (o.b || 1), a: o.a || 0.5, life: (o.life || 1) * rnd(0.7, 1.3), kind: 0, drag: 1.4 }); }
    }
    function chunk(x, y, z, n, pow, vz, cols, size) {
      for (let i = 0; i < n; i++) { if (fx.debris.length > 260) fx.debris.shift(); const c = cols[i % cols.length], s = size || 1; fx.debris.push({ x: x + rnd(-0.5, 0.5), y: y + rnd(0, 0.5), z: z + rnd(-0.6, 0.6), vx: rnd(-1, 1) * pow, vy: rnd(0.3, 1) * pow, vz: (vz || 0) + rnd(-1, 1) * pow, a: rnd(0, 6), b: rnd(0, 6), c: rnd(0, 6), ra: rnd(-9, 9), rb: rnd(-9, 9), sx: rnd(0.08, 0.4) * s, sy: rnd(0.04, 0.12) * s, sz: rnd(0.1, 0.5) * s, col: c, life: rnd(2, 4.5) }); }
    }
    function light(x, y, z, r, c, life) { if (opt.soft) c = c.map((v) => v * 0.4); fx.lights.push({ x, y, z, r, c, life, t: 0 }); }
    function explode(x, y, z, k) {
      const dm = dimmed(); for (let i = 0; i < few(64); i++) { const a = rnd(0, 6.283), e = rnd(0.05, 1), p = rnd(3, 15) * k; part({ x, y: y + 3 * k, z, vx: Math.cos(a) * p * (1 - e * 0.4), vy: e * p * 1.15, vz: Math.sin(a) * p * (1 - e * 0.4), s: rnd(2.2, 4.4) * k, gs: 3.6 * k, r: rnd(2.2, 3.6) * dm, g: rnd(0.6, 1.35) * dm, b: 0.12 * dm, a: 0.85, life: rnd(0.6, 1.5), kind: 1, drag: 2.1, floor: false }); }
      for (let i = 0; i < few(42); i++) { const a = rnd(0, 6.283), p = rnd(1, 9) * k; part({ x, y: y + 2, z, vx: Math.cos(a) * p, vy: rnd(2, 11) * k, vz: Math.sin(a) * p, s: rnd(1.4, 3) * k, gs: 2.6 * k, r: 0.13, g: 0.115, b: 0.11, a: 0.75, life: rnd(1.8, 4), kind: 0, drag: 1.1, floor: false, delay: rnd(0, 0.35) }); }
      for (let i = 0; i < few(90); i++) { const a = rnd(0, 6.283), p = rnd(8, 34) * k; part({ x, y: y + 1, z, vx: Math.cos(a) * p, vy: rnd(4, 30) * k, vz: Math.sin(a) * p, s: rnd(0.07, 0.16), r: 7, g: 3, b: 0.7, life: rnd(0.6, 1.7), kind: 2, grav: 16, drag: 0.5, floor: false }); }
      part({ x, y: y + 0.6, z, s: 2, gs: 46 * k, r: 1.5 * dm, g: 0.85 * dm, b: 0.4 * dm, a: 0.7, life: 0.75, kind: 3, drag: 0, floor: false });
      part({ x, y: y + 5, z, s: 1, gs: 30 * k, r: 0.9 * dm, g: 0.8 * dm, b: 0.7 * dm, a: 0.3, life: 0.55, kind: 3, drag: 0, floor: false });
      part({ x, y: y + 2, z, s: 11 * k, gs: -10, r: 5 * dm, g: 3 * dm, b: 1.2 * dm, a: 0.9, life: 0.3, kind: 1, seed: 0, floor: false });
      chunk(x, y + 1, z, Math.round(30 * k), 15 * k, 0, [[0.12, 0.12, 0.13], [0.3, 0.3, 0.32], fx.bodyCol || [0.8, 0.2, 0.1], [0.7, 0.72, 0.75]], 2.4);
      light(x, y + 6, z, 52 * k, [7, 3.0, 0.8], 1.5);
      fx.fires.push({ x, y, z, t: 0, k });
    }
    function onEvent(e, S) {
      const near = (z) => Math.abs(z - S.player.z) < 90;
      switch (e.type) {
        case "hit": {
          const p = Math.min(24, e.power);
          sparks(e.x, e.y, e.z, 10 + p * 2.4, 5 + p * 0.45, e.vz, e.nx); smoke(e.x, e.y, e.z, 5, { c: 0.75, v: 2, vz: e.vz * 0.7, s: 0.5, life: 0.7, a: 0.4 });
          if (e.rage) { chunk(e.x, e.y, e.z, 3 + p * 0.5, 4 + p * 0.2, e.vz * 0.8, [[0.12, 0.12, 0.14], [0.9, 0.9, 0.92], fx.bodyCol || [1, 1, 1], [1, 0.35, 0.1]]); part({ x: e.x, y: e.y + 0.2, z: e.z, vz: e.vz, s: 1.6 + p * 0.1, r: 6 * dimmed(), g: 4.2 * dimmed(), b: 2 * dimmed(), life: 0.14, kind: 1, seed: 0, drag: 0 }); light(e.x, 1.5, e.z, 14, [6, 3.6, 1.4], 0.22); }
          fx.shake = Math.min(1, fx.shake + 0.16 + p * 0.03); break;
        }
        case "civhit": sparks(e.x, e.y, e.z, 16, 6, e.vz); smoke(e.x, e.y, e.z, 5, { vz: e.vz * 0.7, v: 2 }); fx.shake = Math.min(1, fx.shake + 0.3); break;
        case "railhit": if (near(e.z)) { sparks(e.x, e.y, e.z, 14, 5, e.vz); if (e.player) fx.shake = Math.min(1, fx.shake + 0.22); } break;
        case "scrape": if (near(e.z)) sparks(e.x, e.y, e.z, 4, 4, e.vz === undefined ? S.player.vz : e.vz, -e.side); break;
        case "railbreak":
          sparks(e.x, e.y, e.z, 60, 12, e.vz * 0.7); chunk(e.x, e.y, e.z, 26, 9, e.vz * 0.7, [[0.74, 0.77, 0.8], [0.6, 0.6, 0.58], [0.8, 0.82, 0.85]], 2.1); smoke(e.x, 0.3, e.z, 16, { c: 0.72, v: 4, s: 0.9, gs: 2.4, life: 1.4, vz: e.vz * 0.4 });
          fx.shake = 1; light(e.x, 1.5, e.z, 20, [7, 5, 2.5], 0.35); break;
        case "knockout": smoke(e.x, 0.4, e.z, 14, { c: 0.85, v: 3, vz: 18, s: 0.8, gs: 2.4, life: 1.2 }); fx.shake = Math.min(1, fx.shake + 0.4); break;
        case "explode":
          explode(e.x, e.y, e.z, e.size * 1.25); fx.queue.push({ t: 0.38, f: () => { explode(e.x + 3, e.y + 1, e.z - 2, 0.55 * e.size); fx.shake = Math.min(1, fx.shake + 0.4); } });
          fx.shake = 1; fx.flash = e.size > 0.9 ? 0.6 : 0.2; break;
        case "broken": explodeSmall(e.x, e.z); break;
        case "chute": smoke(e.x, e.y + 3, e.z, 10, { c: 0.95, v: 4, s: 0.7, gs: 2, life: 0.8 }); break;
        case "skid": smoke(e.x, 0.15, e.z, e.big ? 12 : 5, { c: 0.85, v: 1.6, vz: S.player.vz * 0.55, s: 0.45, gs: 2, life: 0.9, a: 0.4 }); break;
        case "dust": smoke(e.x, 0.15, e.z, 1, { c: 0.72, g: 0.9, b: 0.74, v: 1.2, vz: S.player.vz * 0.4, s: 0.5, gs: 2.2, life: 1, a: 0.42 }); break;
        case "exhaust": smoke(e.x, 0.5, e.z, e.big ? 3 : 1, { c: e.big ? 0.10 : 0.25, v: 1.5, up: 2.2, vz: e.vz * 0.62, s: e.big ? 0.8 : 0.4, gs: 3.2, life: 1.0, a: e.big ? 0.72 : 0.4 }); break;
        case "pit": smoke(e.x, 0.3, e.z - 2, 14, { c: 0.88, v: 3, vz: S.player.vz * 0.5, s: 0.6, gs: 2.6, life: 1, a: 0.45 }); sparks(e.x, 0.6, e.z - 2, 24, 6, S.player.vz); fx.shake = Math.min(1, fx.shake + 0.35); break;
        case "dodge": smoke(e.x, 0.15, e.z - 1.5, 7, { c: 0.9, v: 2, vz: S.player.vz * 0.5, s: 0.45, gs: 2.2, life: 0.8, a: 0.4 }); break;
        case "boxhit": chunk(e.x, e.y, e.z, 18, 6, e.vz, [[0.8, 0.6, 0.36], [0.86, 0.68, 0.44], [0.7, 0.5, 0.3]], 1.5); smoke(e.x, 0.6, e.z, 6, { c: 0.7, g: 0.85, b: 0.65, vz: e.vz * 0.7, v: 2 }); fx.shake = Math.min(1, fx.shake + 0.25); break;
        case "thud": smoke(e.x, 0.1, e.z, 3, { c: 0.6, vz: 12, v: 1.4, s: 0.4, life: 0.6, a: 0.3 }); break;
        case "trashhit": chunk(e.x, e.y, e.z, 4, 3, S.player.vz, [[0.95, 0.95, 0.95], [1, 0.6, 0.1]], 0.7); break;
        case "phase": if (e.name === "intro" || (e.name === "rage" && S.fails)) reset(); break;
      }
    }
    function explodeSmall(x, z) { smoke(x, 0.8, z, 20, { c: 0.16, v: 2.5, up: 5, s: 1, gs: 1.8, life: 2.2, a: 0.7 }); sparks(x, 0.9, z, 50, 9, 6); light(x, 2, z, 18, [7, 3.5, 1], 0.5); fx.shake = 0.8; }
    function reset() { fx.parts.length = fx.debris.length = fx.marks.length = fx.lights.length = fx.fires.length = fx.queue.length = 0; fx.flash = 0; fx.after = 0; cam.snap = true; }

    function updateFx(dt, S) {
      fx.t += dt; fx.after = Math.max(S.glare > 0.55 ? Math.min(1, fx.after + dt * 2) : 0, fx.after - dt * 0.6);
      for (const q of fx.queue) q.t -= dt; for (const q of fx.queue.filter((q) => q.t <= 0)) q.f(); fx.queue = fx.queue.filter((q) => q.t > 0);
      const inDeck = (x) => x > Sim.EDGE_L && x < Sim.EDGE_R;
      for (const p of fx.parts) {
        if (p.delay > 0) { p.delay -= dt; continue; }
        p.t += dt; p.vy -= p.grav * dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.vz *= d;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s = Math.max(0.01, p.s + p.gs * dt); p.rot += dt * 0.5;
        if (p.floor && p.y < 0.03 && p.y > -1 && inDeck(p.x)) { p.y = 0.03; p.vy *= -0.4; }
      }
      fx.parts = fx.parts.filter((p) => p.t < p.life);
      for (const d of fx.debris) {
        d.life -= dt; d.vy -= 18 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.a += d.ra * dt; d.b += d.rb * dt;
        const fl = inDeck(d.x) && d.y > -1 ? 0.05 : GROUND + 0.1;
        if (d.y < fl) { d.y = fl; d.vy = Math.abs(d.vy) > 2 ? -d.vy * 0.35 : 0; d.vx *= 0.7; d.vz *= 0.8; d.ra *= 0.6; d.rb *= 0.6; }
      }
      fx.debris = fx.debris.filter((d) => d.life > 0);
      for (const l of fx.lights) l.t += dt; fx.lights = fx.lights.filter((l) => l.t < l.life);
      for (const f of fx.fires) { f.t += dt; if (f.t < 9 && Math.random() < dt * 26) { part({ x: f.x + rnd(-2, 2) * f.k, y: f.y + 0.5, z: f.z + rnd(-2, 2) * f.k, vy: rnd(3, 6), s: rnd(0.8, 1.6), gs: -0.3, r: 4, g: 1.5, b: 0.3, a: 0.8, life: rnd(0.4, 0.8), kind: 1, floor: false }); smoke(f.x, f.y + 3, f.z, 1, { c: 0.12, v: 1, up: 9, s: 1.5, gs: 2, life: 3, a: 0.5 }); fx.parts[fx.parts.length - 1].floor = false; } }
      fx.fires = fx.fires.filter((f) => f.t < 14);
      // 타이어 자국과 연기
      for (const c of [S.player].concat(S.foes)) {
        if (c.mode === "air" || c.mode === "gone") continue;
        const slip = Math.abs(c.spin) > 0.13 || c.mode === "lost" || c.mode === "breaking" || (c.braking && c.vz > 14) || Math.abs(c.vx) > 8.4;
        c.markD = (c.markD || 0) + c.vz * dt;
        if (slip && c.markD > 0.7) {
          const len = Math.min(3, c.markD + 0.15); c.markD = 0; const w = WHEELS[c.type] || WHEELS.sedan;
          for (const s of [-1, 1]) fx.marks.push({ x: c.x + s * w.x, z: c.z - w.z[w.z.length - 1] * 0.9, yaw: Math.atan2(c.vx, Math.max(6, c.vz)), len });
          if (fx.marks.length > 420) fx.marks.splice(0, fx.marks.length - 420);
          if (Math.random() < 0.6) smoke(c.x + rnd(-0.8, 0.8), 0.12, c.z - c.hl * 0.8, 1, { c: 0.86, v: 1, vz: c.vz * 0.4, s: 0.4, gs: 1.9, life: 0.8, a: 0.3 });
        }
        if (c.role !== "player" && c.balance < 45 && Math.random() < dt * (c.balance < 20 ? 26 : 12)) smoke(c.x, 0.95, c.z + c.hl * 0.6, 1, { c: c.balance < 20 ? 0.12 : 0.4, vz: c.vz * 0.7, up: 2.4, s: 0.35, gs: 1.6, life: 1.1, a: 0.55 });
      }
      if (S.hp < 35 && Math.random() < dt * 14) smoke(S.player.x, 0.9, S.player.z + 1.2, 1, { c: 0.25, vz: S.player.vz * 0.7, up: 2, s: 0.3, gs: 1.5, life: 1, a: 0.5 });
      if (S.boosting) for (const s of [-0.4, 0.4]) part({ x: S.player.x + s, y: 0.34, z: S.player.z - 2.35, vz: S.player.vz - 9, vx: S.player.vx, s: 0.26, gs: -0.5, r: 1.2, g: 2.6, b: 7, a: 1, life: 0.2, kind: 1, seed: 0, drag: 0 });
      for (const f of S.foes) if (f.mode === "air" && Math.random() < dt * 60) smoke(f.x, f.y + 0.6, f.z, 1, { c: 0.2, v: 1, s: 0.8, gs: 1.6, life: 1.6, a: 0.55 }), (fx.parts[fx.parts.length - 1].floor = false);
      if (S.player.mode === "air" && Math.random() < dt * 50) { smoke(S.player.x, S.player.y + 0.6, S.player.z, 1, { c: 0.3, s: 0.8, life: 1.4 }); fx.parts[fx.parts.length - 1].floor = false; }
    }
    function updateReal(dt) { fx.shake = Math.max(0, fx.shake - dt * 1.7); fx.flash = Math.max(0, fx.flash - dt * 1.6); }

    // ---------------------------------------------------------------- 카메라
    const cam = { p: [0, 30, 10], t: [0, 0, 0], snap: true, yaw: 0, fov: 0.87, vp: null, r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, -1], oz: 0, blur: 0, mode: "" };
    const m0 = new Float32Array(12), m1 = new Float32Array(12), m2 = new Float32Array(12), m3 = new Float32Array(12);
    const EYE = [-0.32, 1.20, 0.22], opt = { view: "top", soft: false, hudTop: 0, inL: 0, inR: 0, touch: false, lefty: false, gas: true, aim: null };
    const driving = (S) => (S.phase === "provoke" || S.phase === "argue" || S.phase === "rage") && (S.player.mode === "road" || S.player.mode === "breaking");
    const firstOn = (S) => opt.view === "first" && !S.menu && driving(S);
    // 1인칭: 눈 위치를 차에 고정한다. 차의 흔들림은 조금만 따라간다.
    function firstCamera(S, a, dt, asp) {
      const p = S.player, ip = (k) => lerp(p["p" + k], p[k], a), x = ip("x"), y = ip("y"), z = ip("z"), road = Math.atan(slope(z)), yaw = lerp(p.pyaw, p.yaw, a), rol = lerp(p.proll, p.roll, a), pit = lerp(p.ppitch, p.pitch, a);
      cam.oz = Math.floor(z / 64) * 64; cam.mode = "first"; cam.snap = true; cam.pose = { x, y, z, ry: -(yaw + road), rx: -pit, rz: -rol };
      const tt = performance.now() * 0.001, sh = fx.shake * fx.shake * 0.05, j = (q) => (Math.sin(tt * 47 + q * 9) + Math.sin(tt * 71 + q * 5)) * 0.5 * sh;
      trs(m0, bend(z) + x, y, -(z - cam.oz), cam.pose.ry, cam.pose.rx, cam.pose.rz, 1, 1, 1); const W3 = (q) => [m0[0] * q[0] + m0[1] * q[1] + m0[2] * q[2] + m0[3], m0[4] * q[0] + m0[5] * q[1] + m0[6] * q[2] + m0[7], m0[8] * q[0] + m0[9] * q[1] + m0[10] * q[2] + m0[11]];
      const e = W3(EYE); e[0] += j(1); e[1] += j(2) + Math.sin(tt * 23) * 0.0016;
      const ahead = Math.atan((bend(z + 22) - bend(z)) / 22), dir = lerp(road, ahead, 0.55) + yaw * 0.62, dn = -0.065 - pit * 0.4;      // 굽은 길 안쪽을 조금 바라본다
      const v = lookAt(e, [e[0] + Math.sin(dir) + j(3), e[1] + dn + j(4), e[2] - Math.cos(dir)], [-Math.sin(rol * 0.45) * Math.cos(dir), 1, -Math.sin(rol * 0.45) * Math.sin(dir)]);
      const fov = (asp < 0.8 ? 1.28 : 1.0) + clamp((p.vz - 34) * 0.004, 0, 0.10); cam.fov = lerp(cam.fov, fov, dt ? 1 - Math.exp(-6 * dt) : 1); if (Math.abs(cam.fov - fov) > 0.3) cam.fov = fov;
      cam.p = e; cam.r = v.r; cam.u = v.u; cam.f = v.f; cam.t = [e[0] + v.f[0] * 20, 0, e[2] + v.f[2] * 20]; cam.tan = [Math.tan(cam.fov / 2) * asp, Math.tan(cam.fov / 2)];
      cam.vp = mul(perspective(cam.fov, asp, 0.1, 1500), v.m); cam.blur = lerp(cam.blur, S.boosting ? 0.14 : 0, 1 - Math.exp(-8 * dt));
      cam.W3 = W3; cam.dir = yaw + road;
    }
    // 거울 자리(화면 픽셀): 룸미러는 위쪽, 옆거울은 좌우
    function mirrorRects() {
      const w = canvas.clientWidth, h = canvas.clientHeight, tall = w / h < 0.8, rw = clamp(w * (tall ? 0.62 : 0.27), 200, 470), rh = rw * 0.256, sw = clamp(w * 0.165, 84, 260), sh = sw * 0.74;
      if (opt.touch && w > h) {                                    // 가로로 든 휴대폰: 옆거울은 페달과 핸들 위에서 비켜나고, 룸미러는 '거울 꺾기' 버튼 왼쪽에 둔다
        const mw = clamp(w * 0.15, 84, 104), mh = mw * 0.74, my = Math.min(h * 0.52, h - 112 - mh), rm = clamp(w * 0.27, 180, 300), side = opt.gas ? 118 : 190, l = opt.inL + (opt.lefty ? side : 8), r = w - opt.inR - (opt.lefty ? 8 : side) - mw;
        return { room: [opt.lefty ? opt.inL + 146 : w - opt.inR - 126 - rm, opt.hudTop + 6, rm, rm * 0.256], left: [l, my, mw, mh], right: [r, my, mw, mh] };
      }
      const wide = w > 1180, rx = tall ? (w - rw) / 2 : wide ? w * 0.5 + 236 : w - rw - 14, ry = wide ? 74 : opt.hudTop + 8, sy = h * (tall ? 0.50 : 0.53);
      return { room: [Math.min(rx, w - rw - 12), ry, rw, rh], left: [8, sy, sw, sh], right: [w - sw - 8, sy, sw, sh] };
    }
    const L = { off: [0, 0, 0], tgt: [0, 0, 0] };   // 게임 좌표 기준 위치(부드럽게 따라감)
    function camera(S, a, dt) {
      const p = S.player, n = S.npc, asp = canvas.clientWidth / Math.max(1, canvas.clientHeight), tall = asp < 0.8;
      const ip = (v, k) => lerp(v["p" + k], v[k], a);
      if (firstOn(S)) { firstCamera(S, a, dt, asp); return; }
      let P3, T3, rate = 6, mode = "drive", fov = tall ? 1.02 : 0.87;
      const px = ip(p, "x"), pz = ip(p, "z");
      if (S.menu) {
        mode = "menu"; const q = S.realClock * 0.12;
        P3 = [px + Math.sin(q) * 11, 5.2 + Math.sin(q * 0.7) * 1.4, pz - 11 - Math.cos(q) * 4]; T3 = [px + (tall ? 0 : -4.5), 1.2, pz + 7]; rate = 3;
      } else if (S.phase === "intro") {
        mode = "intro"; const e = Math.min(1, S.phaseTime / 5);
        P3 = [px + lerp(9, 5, e), lerp(7, 11, e), pz - lerp(9, 15, e)]; T3 = [n.x * 0.5 + px * 0.5, 0.5, pz + clamp(n.z - p.z, -4, 14) * 0.6 + 4]; rate = 4;
      } else if (S.phase === "fall" || (S.phase === "fail" && S.failReason === "fall")) {
        const who = S.phase === "fall" ? n : p, c = S.chute, side = S.fallSide || 1; mode = "fall"; rate = 3.4;
        if (S.explodedAt >= 0 && c) {
          const cx = lerp(c.px, c.x, a), cy = lerp(c.py, c.y, a), cz = lerp(c.pz, c.z, a), e = clamp((S.phaseTime - S.explodedAt - 0.7) / 1.4, 0, 1);
          P3 = [who.x + side * 7, GROUND + lerp(19, 23, e), who.z - 33]; T3 = [lerp(who.x, cx, e), lerp(GROUND + 4, cy + 1.5, e), lerp(who.z, cz, e)];
          if (e > 0) { P3 = [lerp(P3[0], cx + side * 3, e), lerp(P3[1], Math.max(GROUND + 8, cy + 5), e), lerp(P3[2], cz - 21, e)]; }
        } else {
          const wx = ip(who, "x"), wy = ip(who, "y"), wz = ip(who, "z"), e = clamp(S.phaseTime / 1.6, 0, 1);
          P3 = [side < 0 ? Math.max(-23, wx - lerp(3, 12, e)) : wx + lerp(3, 17, e), Math.max(GROUND + 9, wy + lerp(16, 11, e)), wz - lerp(15, 17, e)]; T3 = [wx, wy - 1, wz + 2]; rate = 4.5;
        }
      } else if (S.phase === "result") {
        mode = "result"; P3 = [px + 8, 9, pz - 13]; T3 = [px, 0.5, pz + 6]; rate = 3;
      } else {
        const sp = (p.vz - 26) * 0.12, tail = S.behavior === "tailgate" && S.phase !== "rage" ? 1 : 0, k = tall ? 1.24 : 1;
        const gap = n.mode === "road" ? clamp(n.z - p.z, -12, 22) : 8;
        const ahead = 5.0 + clamp(gap - 10, -10, 12) * 0.28 + Math.min(0, gap) * 0.35 - tail * 5;
        const fxk = tall ? 0.86 : 0.72; P3 = [px * fxk + 0.15, (28 + sp + Math.max(0, gap - 12) * (tall ? 1.1 : 0.35)) * k, pz - (13 + tail * 4) * k]; T3 = [px * fxk + 0.15, 0, pz + ahead];
        if (n.mode === "lost" || n.mode === "breaking") { mode = "lost"; T3 = [lerp(px, n.x, 0.6), 0, pz + clamp((ip(n, "z") - pz) * 0.5, -4, 5)];  /* 내 차가 자막 쪽으로 내려가지 않게 */ P3[1] *= 0.72; rate = 5; } else rate = 9;
        fov += clamp((p.vz - 38) * 0.006, 0, 0.12);
      }
      // 플레이어 기준 상대 위치로 부드럽게 옮겨 속도 때문에 뒤처지지 않게 한다.
      const ax = 0, az = pz, rel = [P3[0] - ax, P3[1], P3[2] - az], rt = [T3[0] - ax, T3[1], T3[2] - az];
      if (cam.snap) { L.off = rel.slice(); L.tgt = rt.slice(); cam.snap = false; cam.yaw = slope(pz) * 0.85; cam.fov = fov; }
      const k = 1 - Math.exp(-rate * dt);
      for (let i = 0; i < 3; i++) { L.off[i] = lerp(L.off[i], rel[i], k); L.tgt[i] = lerp(L.tgt[i], rt[i], k); }
      cam.fov = lerp(cam.fov, fov, k); cam.yaw = lerp(cam.yaw, Math.atan(slope(pz)) * 0.9, 1 - Math.exp(-4 * dt)); cam.mode = mode;
      cam.oz = Math.floor(pz / 64) * 64;
      const sh = fx.shake * fx.shake, tt = performance.now() * 0.001, j = (q) => (Math.sin(tt * 47 + q * 9) + Math.sin(tt * 71 + q * 5)) * 0.5 * sh;
      const base = bend(pz), rot = (o) => { const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), zz = o[2]; return [base + o[0] * c + zz * s, o[1], -(pz - cam.oz) - (zz * c - o[0] * s)]; };
      const e = rot(L.off), t = rot(L.tgt); e[0] += j(1) * 0.9; e[1] += j(2) * 0.8; e[2] += j(3) * 0.9; t[0] += j(4) * 0.5; t[2] += j(5) * 0.5;
      const v = lookAt(e, t, [0, 1, 0]); cam.p = e; cam.r = v.r; cam.u = v.u; cam.f = v.f; cam.t = t;
      cam.tan = [Math.tan(cam.fov / 2) * asp, Math.tan(cam.fov / 2)];
      cam.vp = mul(perspective(cam.fov, asp, 0.8, 1500), v.m);
      cam.blur = lerp(cam.blur, S.boosting ? 0.12 : 0, 1 - Math.exp(-8 * dt));
    }
    // 화면의 점이 가리키는 도로 위치
    function pick(mx, my) {
      if (!cam.vp) return null; const nx = (mx / canvas.clientWidth * 2 - 1) * cam.tan[0], ny = (1 - my / canvas.clientHeight * 2) * cam.tan[1], d = [0, 1, 2].map((i) => cam.f[i] + cam.r[i] * nx + cam.u[i] * ny);
      if (d[1] > -0.02) return null; const k = -cam.p[1] / d[1], z = cam.oz - (cam.p[2] + d[2] * k); return { x: cam.p[0] + d[0] * k - bend(z), z };
    }
    const wx = (x, z) => bend(z) + x, wz = (z) => -(z - cam.oz);
    function project(x, y, z) {
      const m = cam.vp; if (!m) return null; const X = wx(x, z), Z = wz(z);
      const w = m[3] * X + m[7] * y + m[11] * Z + m[15]; if (w <= 0.1) return { x: 0, y: 0, behind: true };
      return { x: ((m[0] * X + m[4] * y + m[8] * Z + m[12]) / w * 0.5 + 0.5) * canvas.clientWidth, y: (0.5 - (m[1] * X + m[5] * y + m[9] * Z + m[13]) / w * 0.5) * canvas.clientHeight, behind: false, w };
    }

    // ---------------------------------------------------------------- 장면 채우기
    let ptN = 0, spN = 0; const pt = new Float32Array(64), ptc = new Float32Array(48), spP = new Float32Array(40), spD = new Float32Array(30), spC = new Float32Array(30);
    function addPoint(X, Y, Z, r, c, k) { if (ptN >= 16) return; pt.set([X, Y, Z, r], ptN * 4); ptc.set([c[0] * k, c[1] * k, c[2] * k], ptN * 3); ptN++; }
    function put(name, x, y, z, ry, rx, rz, sx, sy, sz, r, g, b, w, p0, p1, p2, p3) { add(name, trs(m1, wx(x, z), y, wz(z), ry, rx, rz, sx, sy, sz), r, g, b, w, p0, p1, p2, p3); }
    function segment(name, x, z0, len, flip, r, g, b, w, p0, p1) {   // 휘어진 도로를 따라 이어지는 조각
      const b0 = bend(z0), k = (bend(z0 + len) - b0) / len;
      m1[0] = flip; m1[1] = 0; m1[2] = -k; m1[3] = b0 + x; m1[4] = 0; m1[5] = 1; m1[6] = 0; m1[7] = 0; m1[8] = 0; m1[9] = 0; m1[10] = 1; m1[11] = wz(z0);
      add(name, m1, r, g, b, w, p0, p1);
    }
    const OPP = -39;   // 반대편 고가도로 위치

    function drawCar(v, a, E, S, col, mesh, o) {
      const x = lerp(v.px, v.x, a), y = lerp(v.py, v.y, a), z = lerp(v.pz, v.z, a), yaw = lerp(v.pyaw, v.yaw, a) + Math.atan(slope(z)), pit = lerp(v.ppitch, v.pitch, a), rol = lerp(v.proll, v.roll, a);
      const t = fx.t, lift = Math.abs(Math.sin(rol)) * v.hw * 0.7 * (v.mode === "air" ? 0 : 1), hum = v.mode === "road" ? Math.sin(t * 31 + v.id) * 0.008 : 0;
      const X = wx(x, z), Z = wz(z);
      trs(m1, X, y + lift + hum, Z, -yaw, -pit, -rol, 1, 1, 1);
      const on = v.lights === false ? 0 : E.head, head = on * (v.high ? 2.6 : 1) + (v.high ? 1.2 : 0), tail = v.lights === false ? 0 : (v.braking ? 2.6 : 0.14 + on * 0.7);
      const bl = v.blink && Math.sin(t * 11) > 0 ? 1 : 0, haz = v.mode === "lost" ? (Math.sin(t * 20) > 0 ? 1 : 0) : 0;
      if (!o.hide) add(mesh, m1, col[0], col[1], col[2], o.glass || 0, head, tail, v.blink < 0 ? bl : haz, v.blink > 0 ? bl : haz);
      const W = WHEELS[mesh.slice(4)], steer = clamp(v.vx * 0.045, -0.45, 0.45); v.roll3 = (v.roll3 || 0) + 0;
      const spin = -(z / W.r) % 6.28318;
      if (!o.hide) for (let i = 0; i < W.z.length; i++) for (const s of [-1, 1]) {
        trs(m2, s * W.x, W.r, W.z[i], i === 0 ? -steer : 0, spin, 0, W.r * 0.75, W.r, W.r); mul34(m3, m1, m2); add("wheel", m3, 1, 1, 1, 0);
      }
      if (v.mode !== "air") put("blob", x, 0.035, z, -yaw, 0, 0, v.hw * 2.7, 1, v.hl * 2.45, 0, 0, 0, 0.55 - 0.2 * E.night);
      // 불빛
      const fw = [Math.sin(yaw), 0, -Math.cos(yaw)], rt = [Math.cos(yaw), 0, Math.sin(yaw)];
      if (v.beam > 0.02) {                                         // 상향등: 멀리 뻗는 빛줄기와 큰 번짐
        for (const s of [-1, 1]) { const q = v.hl, w = v.hw * 0.72, bx = X + fw[0] * q + rt[0] * w * s, bz = Z + fw[2] * q + rt[2] * w * s; sprite(bx, y + 0.72, bz, 1.7 + v.beam * 1.5, 3.4 * v.beam, 3.5 * v.beam, 3.7 * v.beam, 0.6, 0, 0, 0, 1); if (!o.hide) sprite(bx + fw[0] * 6.5, y + 0.85, bz + fw[2] * 6.5, 1.1, 0.9 * v.beam, 0.95 * v.beam, 1.05 * v.beam, 0.30, fw[0] * 12, 0.4, fw[2] * 12, 2); }
      }
      if (head > 0.02 && v.mode !== "gone") {
        if (spN < 10 && z - S.player.z > -45 && z - S.player.z < 75 && (E.night > 0.1 || v.high)) {
          const d = norm([fw[0], -0.16, fw[2]]), k = (v.role === "player" ? (o.hide ? 4.6 : 9.5) : 5) * (E.night > 0.9 ? 1 : 0.55) * (v.high ? 1.8 : 1);
          spP.set([X + fw[0] * (v.hl - 0.6), y + 1.1, Z + fw[2] * (v.hl - 0.6), v.role === "player" ? 52 : 34], spN * 4); spD.set(d, spN * 3); spC.set([k, k * 0.93, k * 0.76], spN * 3); spN++;
        }
        if (!o.hide) for (const s of [-1, 1]) { const q = v.hl - 0.02, w = v.hw * 0.72; sprite(X + fw[0] * q + rt[0] * w * s, y + 0.68, Z + fw[2] * q + rt[2] * w * s, v.high ? 1.5 : 0.5, 1.5 * head, 1.4 * head, 1.1 * head, 0.42, 0, 0, 0, 1); }
      }
      if (!o.hide && tail > 0.5 && (E.night > 0.1 || v.braking)) for (const s of [-1, 1]) { const q = -(v.hl + 0.02), w = v.hw * 0.72; sprite(X + fw[0] * q + rt[0] * w * s, y + 0.8, Z + fw[2] * q + rt[2] * w * s, v.braking ? 0.8 : 0.45, 1.5 * tail, 0.08, 0.05, 0.4, 0, 0, 0, 1); }
      return { X, Y: y, Z, x, y, z, yaw };
    }

    function scenery(S, E) {
      const pz = S.player.z, first = cam.mode === "first", low = cam.mode !== "drive" && cam.mode !== "lost", far = Math.round((first ? 400 : low ? 460 : 210) * Q.far), back = first ? 100 : low ? 110 : 60;
      add("ground", trs(m1, 0, GROUND, wz(pz + 200), 0, 0, 0, 2600, 1, 2600), 1, 1, 1, 0);
      for (let i = Math.floor((pz - back) / 8); i * 8 < pz + far; i++) { segment("deck", 0, i * 8, 8, 1, 1, 1, 1, 0, i * 8, 1); segment("deck", OPP, i * 8, 8, -1, 1, 1, 1, 0, i * 8, 1); }
      const railFar = Math.min(far, 260);
      for (let i = Math.floor((pz - back) / 4); i * 4 < pz + railFar; i++) {
        const z0 = i * 4, zc = z0 + 2;
        for (const s of [-1, 1]) {
          const br = S.breaks.some((b) => b.side === s && zc > b.z0 && zc < b.z1), x = s > 0 ? Sim.RAIL_R : Sim.RAIL_L;
          if (!br) segment("rail", x, z0, 4, s, 1, 0.7, 0.2, 0.3 + E.night * 1.6);
          else { trs(m1, wx(x, zc), 0, wz(zc), s > 0 ? -0.5 : 0.5, 0, s * -0.35, s, 1, 1); add("stub", m1, 1, 1, 1, 0); }
          segment("rail", OPP - (s > 0 ? Sim.RAIL_R : Sim.RAIL_L), z0, 4, -s, 1, 0.7, 0.2, 0.3 + E.night * 1.6);
        }
      }
      for (let i = Math.floor((pz - back) / 48); i * 48 < pz + far; i++) { const z = i * 48 + 24; put("pillar", 0.5, 0, z, -Math.atan(slope(z)), 0, 0, 1, 1, 1, 1, 1, 1, 0); put("pillar", OPP - 0.5, 0, z, -Math.atan(slope(z)), 0, 0, 1, 1, 1, 1, 1, 1, 0); }
      // 가로등
      for (let i = Math.floor((pz - 40) / 36); i * 36 < pz + Math.min(far, 260); i++) {
        const z = i * 36, y = -Math.atan(slope(z)), on = E.lamp;
        put("lamp", 12.45, 0, z, y, 0, 0, 1, 1, 1, 1, 0.86, 0.6, on * 7); put("lamp", OPP - 12.8, 0, z + 18, y + Math.PI, 0, 0, 1, 1, 1, 1, 0.86, 0.6, on * 7);
        put("lamp", -11.45, 0, z + 18, y + Math.PI, 0, 0, 1, 1, 1, 1, 0.86, 0.6, on * 7);      // 도로가 넓어 왼쪽에도 세운다
        if (on > 0.05) for (const [lx, px, lz] of [[10.2, 7.8, z], [-9.2, -6.8, z + 18]]) { sprite(wx(lx, lz), 8.5, wz(lz), 1.5, 1.5 * on, 1.1 * on, 0.6 * on, 0.35, 0, 0, 0, 1); if (lz > pz - 24 && lz < pz + 84) addPoint(wx(px, lz), 8.3, wz(lz), 24, [1.0, 0.72, 0.40], 2.5 * on * (E.night > 0.9 ? 1 : 0.5)); }
      }
      // 표지판과 노면 글자
      for (let i = Math.floor((pz - 30) / 200); i * 200 < pz + Math.min(far, 300); i++) {
        const z = i * 200 + 126; if (z < pz - 30) continue; const y = -Math.atan(slope(z)), k = ((i % 8) + 8) % 8;
        put("gantry", 0, 0, z, y, 0, 0, 1, 1, 1, 1, 1, 1, 0);
        [k].forEach((c) => { const u = cellUV(c); put("sign", 16.2, 2.7, z - 1.9, y, -0.5, 0, 6.6, 3.3, 1, 0.22 + E.night * 0.6, 0, 0, 1, u[0], u[1], u[2], u[3]); });
      }
      for (let i = Math.floor((pz - 30) / 90); i * 90 < pz + 200; i++) {
        const z = i * 90 + 40, y = -Math.atan(slope(z)), k = ((i % 3) + 3) % 3;
        for (let l = 0; l < 5; l++) { const c = k === 0 ? [8, 9, 10, 13, 14][l] : k === 1 ? 12 : (l % 2 ? 11 : -1); if (c < 0) continue; const u = cellUV(c); put("paint", Sim.LANES[l], 0.022, z, y, 0, 0, k === 1 ? 2.6 : 2.7, 1, k === 1 ? 6.5 : 5.2, 0, 0, 0, 0.85, u[0], u[1], u[2], u[3]); }
      }
      // 방음터널 뼈대
      const tn = Math.floor((pz + 100) / 900) * 900 + 420;
      for (let i = 0; i < 12; i++) { const z = tn + i * 12; if (z > pz - 40 && z < pz + 260) { put("arch", 0, 0, z, -Math.atan(slope(z)), 0, 0, 1, 1, 1, 1, 1, 1, 0); put("glow", 0.5, 8.0, z, -Math.atan(slope(z)), 0, 0, 2.6, 0.08, 0.2, 1, 0.8, 0.5, 1 + E.lamp * 5); } }
      // 아래 마을: 건물, 나무, 산 (도로가 휘어도 움직이지 않는 절대 위치)
      const river = (x, z) => Math.abs((((z + 40 * Math.sin(x * 0.012)) % 640) + 640) % 640 - 320);
      const cz0 = Math.floor((pz - 120) / 28), cz1 = Math.floor((pz + (low ? 520 : 250)) / 28), cw = low ? 12 : 8;
      for (let i = cz0; i <= cz1; i++) for (let j = -cw; j < cw; j++) {
        const h = hash(i * 57.3 + j * 191.7), x = j * 28 + 14, z = i * 28 + 14, dx = x - bend(z);
        if (river(x, z) < 52) continue;
        if (fx.fires.some((f) => Math.abs(f.x - dx) < 22 && z - f.z < 20 && z - f.z > -34)) continue;   // 폭발에 휩쓸린 자리
        const clear = dx > -60 && dx < 52, under = dx > -70 && dx < 64, h2 = hash(i * 13.1 + j * 71.9 + 5), h3 = hash(i * 91.7 + j * 7.7 + 9);
        if (h < 0.52) {
          let ht = 7 + h2 * 20; if (h3 > 0.6) ht = 30 + h2 * 16; if (!under && Math.abs(dx) > 75 && h3 > 0.86) ht = 48 + h2 * 26; if (under) ht = Math.min(ht, 30); if (clear) ht = 3.5 + h2 * 3.5;
          const w = 9 + h3 * 8, d = 9 + h2 * 7, c = [[0.88, 0.86, 0.80], [0.70, 0.76, 0.82], [0.82, 0.70, 0.60], [0.60, 0.62, 0.66], [0.92, 0.91, 0.90]][Math.floor(h * 97) % 5];
          add("building", trs(m1, x, GROUND, wz(z), 0, 0, 0, w, ht, d), c[0], c[1], c[2], 0, h2 * 50, h3 * 50);
          add("cube", trs(m1, x + w * 0.2, GROUND + ht + 0.9, wz(z), 0, 0, 0, w * 0.3, 1.8, d * 0.3), c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 0);
          if (h3 > 0.4) add("cube", trs(m1, x - w * 0.22, GROUND + ht + 0.7, wz(z) + d * 0.2, 0, 0, 0, 2.2, 1.4, 2.2), 0.16, 0.45, 0.75, 0);
        } else for (let k = 0; k < 4; k++) {
          const a = hash(h * 977 + k * 3.1), b = hash(h * 577 + k * 5.7), s = 1 + a * 1.1, g = 0.75 + b * 0.4;
          add("tree", trs(m1, x + (a - 0.5) * 19, GROUND, wz(z + (b - 0.5) * 19), a * 6, 0, 0, s, s * 1.15, s), 0.22 * g, 0.46 * g, 0.18 * g, 0);
        }
      }
      if (low) for (let i = Math.floor((pz - 300) / 170); i * 170 < pz + 1000; i++) for (const s of [-1, 1]) {
        const h = hash(i * 7.3 + s * 3.1), h2 = hash(i * 3.7 + s * 9.1), z = i * 170 + h * 80, r = 120 + h2 * 90;
        add("hill", trs(m1, s * (430 + h * 160), GROUND - 4, wz(z), h * 6, 0, 0, r, 95 + h * 110, r), 0.26 + h * 0.08, 0.38 + h2 * 0.08, 0.25, 0);
      }
      // 반대편 차들
      for (let i = 0; i < 12; i++) { const lane = i % 5, sp = 24 + lane * 2, span = 380, z = pz + 280 - (((fx.t * sp + pz + i * 71 + 1000) % span) + span) % span; const type = ["sedan", "suv", "hatch"][i % 3], c = CIV_COLOR[(i * 3) % 8]; const y = -Math.atan(slope(z)) + Math.PI, x = OPP + [7.8, 4.2, 0.6, -3.0, -6.6][lane]; put("car_" + type, x, 0, z, y, 0, 0, 1, 1, 1, c[0], c[1], c[2], 0, E.head, 0.1 + E.head * 0.6); const X = wx(x, z), Z = wz(z); if (E.head > 0.2) for (const s of [-0.65, 0.65]) sprite(X + s, 0.7, Z + 2, 0.6, 1.5 * E.head, 1.4 * E.head, 1.1 * E.head, 0.4, 0, 0, 0, 1); }
    }

    // ---------------------------------------------------------------- 그리기
    let env = TIMES.day, last = null;
    function render(S, alpha, dtReal) {
      if (gl.isContextLost()) return;
      resize();
      const E = env = TIMES[S.story && S.story.time] || TIMES.day; last = S;
      const col = NPC_COLOR[S.behavior] || [1, 1, 1]; fx.bodyCol = col;
      camera(S, alpha, dtReal);
      for (const k in meshes) meshes[k].n = 0; pn = 0; ptN = 0; spN = 0;
      const t = fx.t, p = S.player;

      // 폭발 같은 순간 빛을 먼저 넣는다.
      for (const l of fx.lights) { const k = 1 - l.t / l.life; addPoint(wx(l.x, l.z), l.y, wz(l.z), l.r, l.c, k * k); }
      for (const f of fx.fires) if (f.t < 10 && ptN < 6) addPoint(wx(f.x, f.z), f.y + 3, wz(f.z), 26, [4, 1.6, 0.4], (0.8 + 0.2 * Math.sin(t * 23)) * (1 - f.t / 10));
      const first = cam.mode === "first";
      if (p.mode !== "gone") drawCar(p, alpha, E, S, PLAYER_COLOR, "car_player", { hide: first });
      if (first) {
        trs(m1, m0[3], m0[7], m0[11], cam.pose.ry, cam.pose.rx, cam.pose.rz, 1, 1, 1); add("cockpit", m1, 1, 1, 1, 0); add("hood", m1, PLAYER_COLOR[0], PLAYER_COLOR[1], PLAYER_COLOR[2], 0);
        fx.wheel = lerp(fx.wheel || 0, S.steer, 0.25); trs(m2, EYE[0], 0.855, -0.30, 0, -0.42, 0, 1, 1, 1); mul34(m3, m1, m2); trs(m2, 0, 0, 0, 0, 0, -fx.wheel * 0.95, 1, 1, 1); const mk = new Float32Array(12); mul34(mk, m3, m2); add("steer", mk, 1, 1, 1, 0);
        const g = cam.W3([-0.32, 1.05, -0.2]); addPoint(g[0], g[1], g[2], 1.5, [0.75, 0.85, 1.0], E.night > 0.9 ? 0.55 : 0.32); drawDial(S);
      }
      // 마우스가 가리키는 자리
      if (opt.aim && !first && driving(S)) { const q = opt.aim; put("ring", clamp(q.x, Sim.RAIL_L + 0.6, Sim.RAIL_R - 0.6), 0.07, q.z, t * 2, 0, 0, 0.75, 1, 0.75, 0.55, 0.85, 1, 1.6); }
      // 공격 예고: 위험한 자리를 노면에 붉게 칠한다(초당 2번 이하로 천천히 깜박인다).
      { const n = S.npc, A = S.phase === "rage" && n.mode === "road" && n.atk; if (A && (n.ai === "warn" || n.ai === "go")) {
        const k = n.ai === "go" ? 0.42 : 0.26 + 0.16 * Math.sin(n.aiT * 11), zone = (x, z, w, len) => put("mark", x, 0.03, z, -Math.atan(slope(z)), 0, 0, w, 1, len, 1, 0.10, 0.05, k, 1.4);
        if (A.type === "ram" || A.type === "spin") zone(lerp(p.x, n.x, 0.5), lerp(p.z, n.z, 0.5), Math.abs(n.x - p.x) + 1.6, 4.6);
        else if (A.type === "squeeze") { zone(p.x, p.z, 7.4, 4.8); }
        else { const a0 = Math.min(p.z, n.z) + 2, b0 = Math.max(p.z, n.z) + (n.z > p.z ? -n.hl : 4), m = Math.max(4, b0 - a0); for (let i = 0; i < 4; i++) zone(A.x, a0 + m * (i + 0.5) / 4, 3.2, m / 4 + 0.05); }
      } }
      if (S.boosting) addPoint(wx(p.x, p.z), 0.8, wz(p.z - 3), 8, [0.8, 1.8, 5], 1);
      for (const f of S.foes) {
        if (f.mode === "gone") continue;
        const phone = f.boss && S.behavior === "drift";
        const q = drawCar(f, alpha, E, S, f.boss ? col : [0.05, 0.05, 0.065], "car_" + f.type, { glass: phone ? 0.9 + 0.4 * Math.sin(t * 7) : 0 });
        if (phone && f.mode !== "air") { addPoint(q.X, 1.7, q.Z, 7, [0.35, 0.8, 2.6], 1.5); sprite(q.X, 1.5, q.Z - 0.3, 1.5, 0.3, 0.8, 2.4, 0.5, 0, 0, 0, 1); }
        if (f.boss && f.mode === "road") {
          const rage = S.phase === "rage", talk = S.phase === "provoke" || S.phase === "argue";
          const open = rage && f.ai === "open", ak = first ? 0.3 : 1;
          if (open) { const s = f.hl + 1.0 + Math.sin(t * 9) * 0.2; put("ring", q.x, 0.05, q.z, t * 3, 0, 0, s, 1, s, 0.25, 1, 0.35, 2.4); put("arrow", q.x, (f.type === "truck" ? 5.2 : 2.5) + Math.sin(t * 9) * 0.35, q.z, t * 4, 0, 0, 1.25 * ak, 1.25 * ak, 1.25 * ak, 0.3, 1, 0.35, 2.2); }
          else if (rage) { const s = f.hl + 0.75 + Math.sin(t * 7) * 0.12; put("ring", q.x, 0.05, q.z, t * 1.8, 0, 0, s, 1, s, 1, 0.12, 0.05, 2.6); put("arrow", q.x, (f.type === "truck" ? 5.2 : 2.5) + Math.sin(t * 6) * 0.25, q.z, t * 2.5, 0, 0, ak, ak, ak, 1, 0.16, 0.05, 2.2); }
          else if (talk && S.behavior !== "stealth") { const s = f.hl + 0.6; put("ring", q.x, 0.05, q.z, t * 0.7, 0, 0, s, 1, s, 1, 0.75, 0.2, 0.9); }
        }
      }
      for (const c of S.traffic) if (Math.abs(c.z - p.z) < 230) drawCar(c, alpha, E, S, CIV_COLOR[c.color % 8], "car_" + c.type, {});
      for (const o of S.props) {
        const big = o.kind === "box";
        if (big) { const c = [[0.80, 0.60, 0.36], [0.70, 0.50, 0.30], [0.88, 0.70, 0.46]][o.look]; put("carton", o.x, o.y, o.z, o.r, o.y > 0.55 ? o.r * 0.7 : 0, 0, 1, 1, 1, c[0], c[1], c[2], 0); if (o.x > Sim.EDGE_L && o.x < Sim.EDGE_R) put("blob", o.x, 0.03, o.z, 0, 0, 0, 1.7, 1, 1.7, 0, 0, 0, 0.5); }
        else if (o.look === 1) put("peel", o.x, o.y, o.z, o.r, o.r * 1.3, 0, 1.7, 1.7, 1.7, 1, 0.55, 0.08, 0); else put("cup", o.x, o.y, o.z, o.r, o.r * 1.3, 0.4, 1.7, 1.7, 1.7, 0.95, 0.95, 0.92, 0);
      }
      if (S.chute) {
        const c = S.chute, x = lerp(c.px, c.x, alpha), y = lerp(c.py, c.y, alpha), z = lerp(c.pz, c.z, alpha), sw = Math.sin(t * 2.2) * 0.14 * c.open;
        const body = c.who === "npc" ? col : PLAYER_COLOR;
        trs(m1, wx(x, z), y, wz(z), 0.3, c.spin, sw, 1.7, 1.7, 1.7); add("person", m1, body[0] * 0.5 + 0.05, body[1] * 0.5 + 0.05, body[2] * 0.5 + 0.05, 0);
        if (c.open > 0.02) { trs(m1, wx(x, z), y, wz(z), t * 0.2, 0, sw, 1.7 * c.open, 1.7 * (0.5 + 0.5 * c.open), 1.7 * c.open); add("canopy", m1, 1, 1, 1, 0); }
        if (E.night > 0.4) addPoint(wx(x, z), y + 3, wz(z) + 5, 18, [1, 0.8, 0.6], 2.4);
      }
      for (const d of fx.debris) put("cube", d.x, d.y, d.z, d.a, d.b, d.c, d.sx, d.sy, d.sz, d.col[0], d.col[1], d.col[2], 0);
      for (const k of fx.marks) if (k.z > p.z - 50) put("mark", k.x, 0.018, k.z, -k.yaw - Math.atan(slope(k.z)), 0, 0, 0.26, 1, k.len, 0.02, 0.02, 0.025, 0.55);
      for (const f of fx.fires) add("blob", trs(m1, wx(f.x, f.z), GROUND + 0.15, wz(f.z), 0, 0, 0, 20 * f.k, 1, 20 * f.k), 0.02, 0.02, 0.02, 0.85);
      scenery(S, E);
      // 입자
      for (const q of fx.parts) {
        if (q.delay > 0) continue; const k = 1 - q.t / q.life, X = wx(q.x, q.z), Z = wz(q.z);
        if (q.kind === 2) sprite(X, q.y, Z, q.s, q.r, q.g, q.b, k, q.vx * 0.05, q.vy * 0.05, -(q.vz - (q.y > -1 ? p.vz * 0.6 : 0)) * 0.05, 2);
        else if (q.kind === 0) sprite(X, q.y, Z, q.s, q.r, q.g, q.b, q.a * Math.min(1, k * 1.4) * Math.min(1, q.t * 12), q.rot, q.seed, 0, 0);
        else if (q.kind === 1) sprite(X, q.y, Z, q.s, q.r * (0.35 + 0.65 * k), q.g * k, q.b * k * k, q.a * Math.min(1, k * 1.6), q.rot, q.seed, 0, 1);
        else sprite(X, q.y, Z, q.s, q.r, q.g, q.b, q.a * k, 0, 0, 0, 3);
      }
      if (E.wet) {
        const cx = cam.p[0], cy = cam.p[1], cz = cam.p[2], near = cam.mode === "first" ? 2.2 : 0, T0 = performance.now() * 0.001, dir = [0.05, -1.5, 0.35 + p.vz * 0.012];
        for (let i = 0; i < Q.rain; i++) {
          const a = hash(i + 1), b = hash(i + 801), c = hash(i + 1601), H0 = Math.max(30, cy + 6 - (cam.mode === "fall" ? GROUND : 0)), f = (a + T0 * (1.1 + b * 0.5)) % 1;
          if (near && Math.hypot((b - 0.5) * 60 + cam.f[0] * 12, (c - 0.5) * 60 + cam.f[2] * 22) < near) continue;   // 차 안에는 비가 내리지 않는다
          sprite(cx + (b - 0.5) * 60 + cam.f[0] * 12, cy + 6 - f * H0, cz + (c - 0.5) * 60 + cam.f[2] * 22 , 0.018, 0.7, 0.8, 0.95, 0.75, dir[0], dir[1], dir[2], 2);
        }
        if (cam.mode !== "fall") for (let i = 0; i < 90; i++) { const f = (hash(i + 31) + T0 * 2.6) % 1, k = Math.floor(hash(i + 31) + T0 * 2.6), x = lerp(-10.5, 11.5, hash(i * 3.3 + k * 1.7)), z = Math.floor((p.z) / 2) * 2 - 8 + hash(i * 7.1 + k * 2.3) * 60; sprite(wx(x, z), 0.05, wz(z), 0.05 + f * 0.32, 0.45, 0.52, 0.62, (1 - f) * 0.45, 0, 0, 0, 3); }
      }
      upload();
      gl.bindBuffer(gl.ARRAY_BUFFER, pi); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pbuf, 0, pn * 12);

      // 1) 그림자
      const sun = norm(E.sun), fall = cam.mode === "fall", R = fall ? 60 : 72;
      const ctr = fall ? cam.t.slice() : first ? [wx(p.x * 0.3, p.z + 34), 0, wz(p.z + 34)] : [wx(p.x * 0.3, p.z + 16), 0, wz(p.z + 16)];
      let lv = lookAt([ctr[0] + sun[0] * 160, ctr[1] + sun[1] * 160, ctr[2] + sun[2] * 160], ctr, [0, 0, -1]);
      const tx = 2 * R / SH; lv.m[12] = Math.round(lv.m[12] / tx) * tx; lv.m[13] = Math.round(lv.m[13] / tx) * tx;   // 그림자 떨림 방지
      const lvp = mul(ortho(-R, R, -R, R, 10, 320), lv.m);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.viewport(0, 0, SH, SH); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(P.shadow.p); gl.uniformMatrix4fv(P.shadow.u.u_lvp, false, lvp);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); drawAll((k) => !NO_SHADOW[k] && !(first && k === "building")); gl.disable(gl.POLYGON_OFFSET_FILL);

      // 2) 장면
      const view = (c, keep) => {
        gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND); gl.bindVertexArray(emptyVao);
        let u = P.sky.u; gl.useProgram(P.sky.p);
        gl.uniform3fv(u.u_right, c.r); gl.uniform3fv(u.u_up, c.u); gl.uniform3fv(u.u_fwd, c.f); gl.uniform2fv(u.u_tan, c.tan); gl.uniform3fv(u.u_fogCol, E.fog); gl.uniform3fv(u.u_zen, E.zen); gl.uniform3fv(u.u_sunDir, sun); gl.uniform3fv(u.u_sunCol, E.sunC); gl.uniform1f(u.u_night, E.night > 0.9 ? 1 : 0); gl.uniform1f(u.u_time, t);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.useProgram(P.main.p); u = P.main.u;
        gl.uniformMatrix4fv(u.u_vp, false, c.vp); gl.uniformMatrix4fv(u.u_lvp, false, lvp); gl.uniform3fv(u.u_cam, c.p); gl.uniform3fv(u.u_sunDir, sun); gl.uniform3fv(u.u_sunCol, E.sunC); gl.uniform3fv(u.u_skyAmb, E.sky); gl.uniform3fv(u.u_gndAmb, E.gnd); gl.uniform3fv(u.u_fogCol, E.fog);
        gl.uniform1f(u.u_fogDen, E.den); gl.uniform1f(u.u_night, E.night); gl.uniform1f(u.u_wet, E.wet); gl.uniform1f(u.u_time, t); gl.uniform1f(u.u_oz, cam.oz);
        gl.uniform1i(u.u_ptN, ptN); gl.uniform1i(u.u_spN, spN); gl.uniform4fv(u.u_pt, pt); gl.uniform3fv(u.u_ptc, ptc); gl.uniform4fv(u.u_spP, spP); gl.uniform3fv(u.u_spD, spD); gl.uniform3fv(u.u_spC, spC);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.uniform1i(u.u_shadow, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.uniform1i(u.u_atlas, 1); gl.activeTexture(gl.TEXTURE0);
        drawAll((k) => keep(k) && !DECALS.includes(k) && k !== "ground"); drawAll((k) => k === "ground");
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        for (const d of ["paint", "mark", "blob"]) drawAll((k) => k === d);
        // 입자 (미리 곱한 알파)
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(P.part.p); u = P.part.u;
        gl.uniformMatrix4fv(u.u_vp, false, c.vp); gl.uniform3fv(u.u_cam, c.p); gl.uniform3fv(u.u_right, c.r); gl.uniform3fv(u.u_up, c.u);
        gl.uniform3f(u.u_light, E.sky[0] + E.sunC[0] * 0.35 + E.night * 0.08, E.sky[1] + E.sunC[1] * 0.35 + E.night * 0.07, E.sky[2] + E.sunC[2] * 0.35 + E.night * 0.06);
        gl.bindVertexArray(pvao); if (pn) gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, pn);
        gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(emptyVao);
      };
      let u, rects = null;
      if (first) {                                                // 거울에 비칠 뒤쪽: 룸미러는 매번, 옆거울은 번갈아 그린다. 화질을 낮추면 셋을 돌아가며 그린다
        const M = mirrorBuffer(), rear = (pos, yaw, pitch, fov, asp) => { const e = cam.W3(pos), a = cam.dir + yaw, v = lookAt(e, [e[0] - Math.sin(a), e[1] + pitch, e[2] + Math.cos(a)], [0, 1, 0]), tn = Math.tan(fov / 2); return { p: e, r: v.r, u: v.u, f: v.f, tan: [tn * asp, tn], vp: mul(perspective(fov, asp, 0.3, 900), v.m) }; };
        const keep = (k) => IN_MIRROR[k] || k.startsWith("car_"); fx.turn = (fx.turn || 0) + 1; fx.mirrorOk = fx.mirrorOk && fx.lastFirst === fx.turn - 1; rects = mirrorRects(); const turn = fx.turn % (Q.mirror === 2 ? 6 : 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, M.f); gl.enable(gl.SCISSOR_TEST);
        const jobs = Q.mirror && fx.mirrorOk && turn !== 0 ? [] : [[MROOM, rear([0, 1.24, 0.6], 0, -0.045, 0.30, 3.9)]], sides = [[MSIDE[0], () => rear([-1.05, 1.0, -0.4], -0.14, -0.07, 0.40, 1.356)], [MSIDE[1], () => rear([1.05, 1.0, -0.4], 0.14, -0.07, 0.40, 1.356)]];
        for (let q = 0; q < 2; q++) if (!fx.mirrorOk || (Q.mirror ? turn === (Q.mirror === 2 ? 2 : 1) * (q + 1) : q === fx.turn % 2)) jobs.push([sides[q][0], sides[q][1]()]);
        for (const [q, c] of jobs) { gl.viewport(q[0], q[1], q[2], q[3]); gl.scissor(q[0], q[1], q[2], q[3]); gl.clear(gl.DEPTH_BUFFER_BIT); view(c, keep); }
        gl.disable(gl.SCISSOR_TEST); fx.mirrorOk = true; fx.lastFirst = fx.turn;
      } else fx.mirrorOk = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      view(cam, (k) => !COCKPIT.includes(k));
      if (first) {                                                // 운전석은 입자와 비 위에 덮어 그린다
        gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(P.main.p); drawAll((k) => COCKPIT.includes(k)); gl.bindVertexArray(emptyVao);
        gl.useProgram(P.panel.p); u = P.panel.u; gl.uniform1i(u.u_t, 0); gl.uniform1f(u.u_mode, 1); gl.uniformMatrix4fv(u.u_vp, false, cam.vp);
        const Q = [[-0.475, 0.862, -0.425], [-0.165, 0.862, -0.425], [-0.165, 0.966, -0.462], [-0.475, 0.966, -0.462]].map((v) => cam.W3(v).concat(1)); gl.uniform4fv(u.u_q, new Float32Array(Q.flat())); gl.bindTexture(gl.TEXTURE_2D, dialTex); gl.depthFunc(gl.LEQUAL); gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(u.u_mode, 0); gl.bindTexture(gl.TEXTURE_2D, mir.t); gl.uniform3f(u.u_body, 0.02, 0.12, 0.85); gl.uniform1f(u.u_amb, E.night > 0.9 ? 0.25 : 0.9);
        fx.dim = lerp(fx.dim || 0, S.mirrorDown ? 1 : 0, 0.2); const cw = canvas.clientWidth, ch = canvas.clientHeight, dp = W / cw;
        const panel = (q, src, side, dim) => { gl.uniform4f(u.u_rect, q[0] / cw * 2 - 1, 1 - (q[1] + q[3]) / ch * 2, (q[0] + q[2]) / cw * 2 - 1, 1 - q[1] / ch * 2); gl.uniform4f(u.u_src, src[0] / MW, src[1] / MH, src[2] / MW, src[3] / MH); gl.uniform2f(u.u_size, q[2] * dp, q[3] * dp); gl.uniform1f(u.u_side, side); gl.uniform1f(u.u_dim, dim); gl.drawArrays(gl.TRIANGLES, 0, 6); };
        panel(rects.left, MSIDE[0], -1, fx.dim * 0.5); panel(rects.right, MSIDE[1], 1, fx.dim * 0.5); panel(rects.room, MROOM, 0, fx.dim); gl.disable(gl.BLEND);
      }

      // 4) 번짐과 색 보정
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.useProgram(P.down.p); u = P.down.u; gl.uniform1i(u.u_t, 0); let s = T.scene;
      T.lv.forEach((l, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, l.f); gl.viewport(0, 0, l.w, l.h); gl.bindTexture(gl.TEXTURE_2D, s.t); gl.uniform2f(u.u_px, 0.5 / l.w, 0.5 / l.h); gl.uniform1f(u.u_first, i ? 0 : 1); gl.drawArrays(gl.TRIANGLES, 0, 3); s = l; });
      gl.useProgram(P.up.p); u = P.up.u; gl.uniform1i(u.u_t, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = T.lv.length - 1; i > 0; i--) { const a = T.lv[i], b = T.lv[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform2f(u.u_px, 1 / a.w, 1 / a.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.useProgram(P.post.p); u = P.post.u;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.lv[0].t); gl.uniform1i(u.u_b, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.scene.t); gl.uniform1i(u.u_t, 0);
      { const cw = canvas.clientWidth, ch = canvas.clientHeight; let g1 = [0.5, 0.5], g2 = [0.5, 0.2];
        if (rects) { g1 = [(rects.room[0] + rects.room[2] / 2) / cw, 1 - (rects.room[1] + rects.room[3] / 2) / ch]; const sd = S.npc.x < p.x ? rects.left : rects.right; g2 = [(sd[0] + sd[2] / 2) / cw, 1 - (sd[1] + sd[3] / 2) / ch]; }
        else { const q = project(p.x, 0.8, p.z), n = project(S.npc.x, 0.8, S.npc.z); if (q && !q.behind) g1 = [q.x / cw, 1 - q.y / ch]; if (n && !n.behind) g2 = [n.x / cw, 1 - n.y / ch]; }
        const gl0 = S.menu ? 0 : (S.glare || 0) * (opt.soft ? 0.42 : 1), on = driving(S), mud = new Float32Array(20), mc = new Float32Array(15), k = first ? 1 : 0.55;
        if (on) S.mud.slice(0, 5).forEach((m, i) => { const e = m.t / m.life; mud.set([0.5 + m.x * (first ? 0.62 : 0.78), (first ? 0.44 : 0.5) + (m.y - 0.35) * (first ? 0.55 : 1.2) - e * e * 0.16, m.r * k * Math.min(1, 0.4 + m.t * 9), Math.min(1, (1 - e) * 2.5)], i * 4); mc.set([[0.88, 0.86, 0.80], [0.93, 0.52, 0.10], [0.36, 0.20, 0.10]][m.look] || [0.4, 0.25, 0.1], i * 3); });
        gl.uniform1f(u.u_glare, on ? gl0 : 0); gl.uniform1f(u.u_after, on ? fx.after * (opt.soft ? 0.4 : 1) : 0); gl.uniform1f(u.u_smoke, on ? S.smoke || 0 : 0); gl.uniform1f(u.u_first, first ? 1 : 0); gl.uniform1f(u.u_asp, cw / ch); gl.uniform1f(u.u_time, t); gl.uniform2fv(u.u_gp, g1); gl.uniform2fv(u.u_gp2, g2); gl.uniform4fv(u.u_mud, mud); gl.uniform3fv(u.u_mudC, mc); }
      gl.uniform1f(u.u_blur, cam.blur); gl.uniform1f(u.u_flash, fx.flash * dimmed()); gl.uniform1f(u.u_exp, E.exp); gl.uniform1f(u.u_bloom, 0.30); gl.uniform3fv(u.u_tint, E.tint);
      gl.uniform1f(u.u_rage, S.phase === "rage" ? 0.55 + 0.25 * Math.sin(performance.now() * 0.006) : S.phase === "argue" ? S.rage / 260 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    }

    return {
      gl, render, project, pick, opt, mirrorRects, isFirst: () => cam.mode === "first", stepCamera: (S, dt) => camera(S, 1, dt), onEvent, updateFx, updateReal, reset, cam, fx,
      setScale(s) { scale = clamp(s, 0.5, 1); }, getScale: () => scale,
      setQuality(level, s) { Q = QUALITY[clamp(level | 0, 0, 2)]; scale = clamp(s === undefined ? 1 : s, 0.5, 1); makeShadow(Q.sh); },
      stats: () => { let tris = 0; for (const k in meshes) tris += meshes[k].n * meshes[k].count / 3; return { tris: Math.round(tris), particles: pn, w: W, h: H, scale, level: QUALITY.indexOf(Q), shadow: SH, samples: msNow, hdr, error: gl.getError() }; }
    };
  }
  window.Render = { create };
})();
