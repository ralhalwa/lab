import React, { useEffect, useRef } from 'react'

// Sample the existing wireframe at moving coordinates. Only the background
// texture bends, so the lights and foreground keep their own positions.
const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 point = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  uv = vec2(point.x, 1. - point.y);
  gl_Position = vec4(point * 2. - 1., 0., 1.);
}`
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D grid;
uniform float phase;
uniform vec2 size;
out vec4 color;
void main() {
  vec2 p = uv * size;
  float strength = .32 + .68 * smoothstep(.07, .48, abs(uv.x - .5));
  float across = sin(p.x * .009 + p.y * .004 - phase);
  float down = sin(p.y * .010 - p.x * .003 - phase);
  vec2 offset = vec2(down * 32. + across * 9., across * 38. - down * 8.);
  color = texture(grid, uv + strength * offset / max(size, vec2(1300.)));
}`

export default function WaveGrid({ backgroundMotionEnabled, backgroundCycleSeconds }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!backgroundMotionEnabled) return
    const canvas = ref.current
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const image = new Image()
    let frame, gl, program, texture

    function draw(time) {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      const scale = Math.min(devicePixelRatio, 1.5, 3072 / Math.max(width, height))
      const w = Math.round(width * scale)
      const h = Math.round(height * scale)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        gl.viewport(0, 0, w, h)
        gl.uniform2f(gl.getUniformLocation(program, 'size'), width, height)
      }
      const period = backgroundCycleSeconds * 1000 / 10
      gl.uniform1f(gl.getUniformLocation(program, 'phase'), time % period / period * Math.PI * 2)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      frame = requestAnimationFrame(draw)
    }

    function sync() {
      cancelAnimationFrame(frame)
      if (reduced.matches || !image.naturalWidth) return
      if (!texture) {
        gl = canvas.getContext('webgl2', { antialias: false, depth: false })
        if (!gl) return // The CSS texture remains visible without WebGL.
        program = gl.createProgram()
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
          const shader = gl.createShader(type)
          gl.shaderSource(shader, source)
          gl.compileShader(shader)
          gl.attachShader(program, shader)
          gl.deleteShader(shader)
        }
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
        gl.useProgram(program)
        texture = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
          gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
        }
      }
      frame = requestAnimationFrame(draw)
    }

    // Reuse the CSS URL, including embedded images in standalone previews.
    image.onload = sync
    image.src = getComputedStyle(canvas.parentElement).backgroundImage.slice(5, -2)
    reduced.addEventListener('change', sync)
    return () => {
      image.onload = null
      reduced.removeEventListener('change', sync)
      cancelAnimationFrame(frame)
      gl?.deleteTexture(texture)
      gl?.deleteProgram(program)
    }
  }, [backgroundMotionEnabled, backgroundCycleSeconds])

  return <div className="lab-background__texture"><canvas ref={ref}/></div>
}
