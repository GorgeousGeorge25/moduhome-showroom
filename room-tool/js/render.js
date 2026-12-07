/* ModuHome room tool — WebGL2 renderer.
   Every pixel of the photo is turned into a camera ray; the ray is intersected with the floor plane or with the wall
   plane it belongs to, and the material is sampled at that real-world point (metres). That gives true perspective,
   real plank / panel sizes and correct foreshortening. The original photo's lighting (shadows, light fall-off,
   reflections) is kept by multiplying with a smooth shading map taken from the photo itself. */
"use strict";
(function () {
const VS = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.,1.); }`;

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uPhoto, uLabel, uShade, uTexF, uTexW;
uniform vec2 uRes;            // image size in px
uniform float uFocal, uPitch, uRoll, uCamH;
uniform vec3 uGainF, uGainW;  // exposure * colour cast of the room, per surface
uniform float uSplit;         // compare: pixels left of this x (0..1) show the original
uniform int uShowF, uShowW;   // 1 = draw the new material
uniform float uTint;          // highlight of the surface being edited (0..1)
uniform int uActive;          // 0 floor, 1 walls
uniform float uGrid;          // perspective grid strength
// materials: kind 0 = planks with known rows, 1 = planks mirrored, 2 = tiles/sheets
uniform int uKindF, uKindW, uRowsNF, uRowsNW;
uniform float uRowsF[9], uRowsW[9];
uniform vec2 uTexMF, uTexMW, uTileF, uTileW;
uniform float uPlankLen, uYaw; uniform vec2 uOff;
uniform int uWallN;
uniform vec4 uWallA[4];       // xy = base point A (X,Z), zw = unit direction along the wall
uniform float uWallOff[4];

float h1(float n){ return fract(sin(n*127.1+311.7)*43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float mirr(float x){ float m = mod(x,2.); return m<1.? m : 2.-m; }
vec2 mirr2(vec2 v){ return vec2(mirr(v.x), mirr(v.y)); }
// a thin dark line of half-width w around d=0; fw = footprint of one pixel in the same units
float line(float d, float w, float fw){
  float a = clamp(1. - (d - w)/max(fw,1e-6), 0., 1.);
  return a * min(1., 2.*w/max(fw,1e-6));
}

// camera ray in a level world frame (Y down, Z forward)
vec3 ray(vec2 px){
  vec2 c = uRes*.5;
  vec3 d = vec3((px.x-c.x)/uFocal, (px.y-c.y)/uFocal, 1.);
  float cr = cos(uRoll), sr = sin(uRoll);
  d.xy = vec2(cr*d.x - sr*d.y, sr*d.x + cr*d.y);
  float cp = cos(uPitch), sp = sin(uPitch);
  return vec3(d.x, d.y*cp + d.z*sp, -d.y*sp + d.z*cp);
}

vec3 material(sampler2D tex, int kind, int nRows, float rows[9], vec2 texM, vec2 tileM, vec2 p, out float ok){
  ok = 1.;
  vec2 dx = dFdx(p), dy = dFdy(p);
  if (kind == 0) {
    float nr = float(nRows);
    float PW = texM.y / nr;
    float b = p.y / PW, r = floor(b), f = b - r;
    int k = int(min(nr-1., floor(h1(r)*nr)));
    float v0 = rows[k], v1 = rows[k+1], ins = .02;
    float v = mix(v0, v1, mix(ins, 1.-ins, f));
    float a = p.x + h1(r+17.3)*uPlankLen*3.;
    float c = floor(a/uPlankLen), q = a - c*uPlankLen;
    float uu = q/texM.x + h2(vec2(r,c))*6.;
    float u = mirr(uu);
    float sv = (v1-v0)*(1.-2.*ins)/PW;
    vec3 col = textureGrad(tex, vec2(u, v), vec2(dx.x/texM.x, dx.y*sv), vec2(dy.x/texM.x, dy.y*sv)).rgb;
    col *= 1. + (h2(vec2(r*3.1, c*7.7)) - .5)*.07;          // plank-to-plank tone
    float fwb = fwidth(b), fwa = fwidth(a/uPlankLen);
    float sy = line(min(f,1.-f), .0006/PW, fwb);
    float qn = q/uPlankLen;
    float sx = line(min(qn,1.-qn), .0006/uPlankLen, fwa);
    return col * (1. - .30*max(sy, sx));
  }
  if (kind == 1) {
    vec2 g = p/texM;
    return textureGrad(tex, mirr2(g), dx/texM, dy/texM).rgb;
  }
  vec2 g = p/tileM, id = floor(g), l = g - id;
  vec2 room = max(texM - tileM, vec2(0.));
  vec2 o = vec2(h2(id), h2(id+3.1))*room;
  vec2 m = (l*tileM + o)/texM;
  if (h2(id+9.2) > .5) m.x = -m.x;
  if (h2(id+5.7) > .5) m.y = -m.y;
  vec3 col = textureGrad(tex, mirr2(m), dx/texM, dy/texM).rgb;
  col *= 1. + (h2(id+1.3) - .5)*.04;
  vec2 fw = fwidth(g), dd = min(l, 1.-l);
  float s = max(line(dd.x, .0007/tileM.x, fw.x), line(dd.y, .0007/tileM.y, fw.y));
  return col * (1. - .30*s);
}

void main(){
  vec2 px = vec2(vUv.x, 1.-vUv.y)*uRes;
  vec2 tuv = vec2(vUv.x, 1.-vUv.y);
  vec3 photo = texture(uPhoto, tuv).rgb;
  vec4 lab = texture(uLabel, tuv);
  vec2 sh = texture(uShade, tuv).rg;
  float aF = lab.r, aW = lab.g;
  int wi = int(floor(lab.b*3.999));
  vec3 d = ray(px);
  vec3 col = photo;
  bool before = tuv.x < uSplit;

  if (!before && uShowF == 1 && aF > 0.002 && d.y > 1e-4) {
    float t = uCamH/d.y;
    vec2 P = vec2(d.x, d.z)*t;
    float cy = cos(uYaw), sy = sin(uYaw);
    vec2 q = vec2(cy*P.x - sy*P.y, sy*P.x + cy*P.y) + uOff;
    float ok;
    vec3 m = material(uTexF, uKindF, uRowsNF, uRowsF, uTexMF, uTileF, q.yx, ok);
    col = mix(col, m*sh.r*uGainF, aF);
  }
  if (!before && uShowW == 1 && aW > 0.002 && uWallN > 0) {
    vec4 W = uWallA[min(wi, uWallN-1)];
    vec2 nrm = vec2(-W.w, W.z);
    float dn = dot(nrm, vec2(d.x, d.z));
    if (abs(dn) > 1e-5) {
      float t = dot(nrm, W.xy)/dn;
      if (t > 0.) {
        vec3 P = d*t;
        float along = dot(vec2(P.x, P.z) - W.xy, W.zw) + uWallOff[min(wi, uWallN-1)];
        float up = uCamH - P.y;
        float ok;
        vec3 m = material(uTexW, uKindW, uRowsNW, uRowsW, uTexMW, uTileW, vec2(along, -up), ok);
        col = mix(col, m*sh.g*uGainW, aW);
      }
    }
  }
  if (uTint > 0.) {
    float a = uActive == 0 ? aF : aW;
    col = mix(col, vec3(.69,.39,.23), a*uTint);
  }
  if (uGrid > 0. && d.y > 1e-4 && !before) {
    float t = uCamH/d.y;
    vec2 P = vec2(d.x, d.z)*t;
    float cy = cos(uYaw), sy = sin(uYaw);
    vec2 q = (vec2(cy*P.x - sy*P.y, sy*P.x + cy*P.y) + uOff)/.5;
    vec2 fw = fwidth(q), dd = abs(fract(q+.5)-.5);
    float g = max(line(dd.x, .012, fw.x), line(dd.y, .012, fw.y)) * clamp(1.5 - t/12., 0., 1.);
    col = mix(col, vec3(1.,.82,.55), g*uGrid*.9);
  }
  if (abs(tuv.x - uSplit) < 1.2/uRes.x && uSplit > 0. && uSplit < 1.) col = vec3(1.);
  o = vec4(col, 1.);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

class RoomRenderer {
  constructor(canvas) {
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false });
    if (!gl) throw new Error("WebGL2 is not available in this browser");
    this.gl = gl; this.canvas = canvas;
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.p = p; gl.useProgram(p);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "aPos");
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i), name = info.name.replace(/\[0\]$/, "");
      this.u[name] = gl.getUniformLocation(p, info.name);
    }
    this.aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.getExtension("EXT_color_buffer_float");
    this.tex = {};
    ["uPhoto", "uLabel", "uShade", "uTexF", "uTexW"].forEach((k, i) => { gl.uniform1i(this.u[k], i); });
  }
  _tex(unit, key) {
    const gl = this.gl;
    if (!this.tex[key]) this.tex[key] = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[key]);
    return this.tex[key];
  }
  _clampLinear() {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  setPhoto(source, w, h) {
    const gl = this.gl;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    this._tex(0, "photo");
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    this._clampLinear();
  }
  /* label: Uint8Array w*h*4 (r floor alpha, g wall alpha, b wall index*85) */
  setLabel(bytes) {
    const gl = this.gl;
    this._tex(1, "label");
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    this._clampLinear();
    // wall index must not be interpolated
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  /* shade: Float32Array w*h*2 (floor, wall) */
  setShade(f32) {
    const gl = this.gl;
    this._tex(2, "shade");
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, this.w, this.h, 0, gl.RG, gl.FLOAT, f32);
    this._clampLinear();
  }
  setMaterial(slot, img) {
    const gl = this.gl;
    this._tex(slot === "floor" ? 3 : 4, slot);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8 ? gl.RGBA8 : gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(16, gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  /* s: full render state from room.js */
  draw(s) {
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(this.p);
    // rebind textures (units 0..4)
    [["photo", 0], ["label", 1], ["shade", 2], ["floor", 3], ["wall", 4]].forEach(([k, i]) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[k] || null);
    });
    gl.uniform2f(u.uRes, this.w, this.h);
    gl.uniform1f(u.uFocal, s.focal); gl.uniform1f(u.uPitch, s.pitch); gl.uniform1f(u.uRoll, s.roll);
    gl.uniform1f(u.uCamH, s.camH);
    gl.uniform3fv(u.uGainF, s.gainF); gl.uniform3fv(u.uGainW, s.gainW);
    gl.uniform1f(u.uSplit, s.split);
    gl.uniform1i(u.uShowF, s.floor ? 1 : 0); gl.uniform1i(u.uShowW, s.wall ? 1 : 0);
    gl.uniform1f(u.uTint, s.tint); gl.uniform1i(u.uActive, s.active === "wall" ? 1 : 0);
    gl.uniform1f(u.uGrid, s.grid);
    const mat = (m, sfx) => {
      if (!m) return;
      gl.uniform1i(u["uKind" + sfx], m.kindN);
      gl.uniform1i(u["uRowsN" + sfx], m.rowsN);
      const r = new Float32Array(9); (m.rows || [0, 1]).forEach((v, i) => { if (i < 9) r[i] = v; });
      gl.uniform1fv(u["uRows" + sfx], r);
      gl.uniform2f(u["uTexM" + sfx], m.texM[0], m.texM[1]);
      gl.uniform2f(u["uTile" + sfx], m.tile[0], m.tile[1]);
    };
    mat(s.floor, "F"); mat(s.wall, "W");
    gl.uniform1f(u.uPlankLen, s.plankLen); gl.uniform1f(u.uYaw, s.yaw);
    gl.uniform2f(u.uOff, s.off[0], s.off[1]);
    const walls = s.walls || [], A = new Float32Array(16), off = new Float32Array(4);
    walls.slice(0, 4).forEach((w, i) => { A.set([w.A[0], w.A[1], w.dir[0], w.dir[1]], i * 4); off[i] = w.off || 0; });
    gl.uniform1i(u.uWallN, Math.min(4, walls.length));
    gl.uniform4fv(u.uWallA, A); gl.uniform1fv(u.uWallOff, off);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
window.RoomRenderer = RoomRenderer;
})();
