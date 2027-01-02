import React, { useEffect, useRef } from 'react';

const VERTEX = 'attribute vec2 p; varying vec2 v; void main(){ v = p * vec2(.5, -.5) + .5; gl_Position = vec4(p, 0., 1.); }';
// Moves each point of the photo by how near it is, so the lifted slice slides in front of the cake and the shelf behind stays back
const FRAGMENT = `precision mediump float; varying vec2 v; uniform sampler2D photo, depth; uniform vec2 zoom, start, look;
void main(){ vec2 at = start + v * zoom, q = at;
  for (int i = 0; i < 6; i++) q = at + look * (texture2D(depth, q).r - .35);
  gl_FragColor = texture2D(photo, q); }`;

/**
 * The main photo with real depth. public/hero_depth.jpg says how near each part is: light is near, dark is far.
 * The plain photo lies underneath, and is all you see without WebGL or when less motion is asked for.
 */
export const HeroPhoto: React.FC<{ alt: string; focus: [number, number]; className?: string }> = ({ alt, focus: [fx, fy], className = '' }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const el = canvas.current!, img = photo.current!;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const gl = el.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    let frame = 0, stopped = false, visible = true;
    const depth = new Image();
    depth.src = '/hero_depth.jpg';
    const aim = { x: 0, y: 0 }, now = { x: 0, y: 0 };
    let mouseAt = -1e9;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      mouseAt = performance.now();
      aim.x = e.clientX / window.innerWidth * 2 - 1;
      aim.y = e.clientY / window.innerHeight * 2 - 1;
    };
    const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible && ready) { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); } });
    let ready = false, uniforms: Record<string, WebGLUniformLocation | null> = {};

    const draw = (t: number) => {
      if (stopped || !visible) return;
      const ratio = Math.min(window.devicePixelRatio, 2), w = Math.round(el.clientWidth * ratio), h = Math.round(el.clientHeight * ratio);
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; gl.viewport(0, 0, w, h); }
      // Without a mouse the view drifts slowly by itself, like someone leaning from side to side
      if (t - mouseAt > 4000) { aim.x = Math.sin(t / 2600); aim.y = Math.cos(t / 3700) * .5; }
      now.x += (aim.x - now.x) * .05; now.y += (aim.y - now.y) * .05;
      // The same crop as object-fit: cover, a little closer so the edges never show
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.07;
      const zx = w / (img.naturalWidth * scale), zy = h / (img.naturalHeight * scale);
      gl.uniform2f(uniforms.zoom, zx, zy);
      gl.uniform2f(uniforms.start, (1 - zx) * fx, (1 - zy) * fy);
      gl.uniform2f(uniforms.look, now.x * .045, now.y * .03);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      el.style.opacity = '1';
      frame = requestAnimationFrame(draw);
    };

    Promise.all([img.decode(), depth.decode()]).then(() => {
      if (stopped) return;
      const program = gl.createProgram()!;
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
      }
      gl.bindAttribLocation(program, 0, 'p');
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      [img, depth].forEach((picture, i) => {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
        for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      });
      gl.uniform1i(gl.getUniformLocation(program, 'photo'), 0); gl.uniform1i(gl.getUniformLocation(program, 'depth'), 1);
      uniforms = Object.fromEntries(['zoom', 'start', 'look'].map(n => [n, gl.getUniformLocation(program, n)]));
      ready = true;
      frame = requestAnimationFrame(draw);
    }).catch(() => undefined); // the plain photo stays

    window.addEventListener('pointermove', move, { passive: true });
    watcher.observe(el);
    const lost = () => { stopped = true; el.style.opacity = '0'; };
    el.addEventListener('webglcontextlost', lost);
    return () => { stopped = true; cancelAnimationFrame(frame); watcher.disconnect(); window.removeEventListener('pointermove', move); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, [fx, fy]);

  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`}>
      <img ref={photo} src="/hero_cake.jpg" alt={alt} className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: `${fx * 100}% ${fy * 100}%` }} />
      <canvas ref={canvas} aria-hidden className="absolute inset-0 w-full h-full opacity-0 transition-opacity duration-500" />
    </div>
  );
};
