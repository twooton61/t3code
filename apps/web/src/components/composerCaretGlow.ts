const VERTEX_SOURCE = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT_SOURCE = `#version 300 es
precision highp float;

uniform vec2 resolution;
uniform vec2 size;
uniform vec4 currentCaret;
uniform vec2 flameTip;
uniform float remaining;
out vec4 color;

float rectDistance(vec2 point, vec4 rect) {
  vec2 offset = abs(point - (rect.xy + 0.5 * rect.zw)) - 0.5 * rect.zw;
  return length(max(offset, 0.0)) + min(max(offset.x, offset.y), 0.0);
}

float flameOpacity(float taper) {
  return 0.078 * clamp(taper / 0.12, 0.0, 1.0)
       + 0.255 * clamp((taper - 0.12) / 0.29, 0.0, 1.0)
       + 0.377 * clamp((taper - 0.41) / 0.31, 0.0, 1.0)
       + 0.29 * clamp((taper - 0.72) / 0.28, 0.0, 1.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 point = vec2(uv.x, 1.0 - uv.y) * size;
  vec2 center = currentCaret.xy + 0.5 * currentCaret.zw;
  vec2 tail = flameTip - center;
  float fullLength = length(tail);
  float reach = fullLength * remaining;
  vec2 direction = tail / max(fullLength, 0.001);
  vec2 across = vec2(-direction.y, direction.x);
  vec2 offset = point - center;
  float along = dot(direction, offset);
  float taper = clamp(1.0 - along / max(reach, 0.001), 0.0, 1.0);
  float halfWidth = dot(abs(across), currentCaret.zw) * 0.5;
  float edge = max(abs(dot(across, offset)) - halfWidth * taper, -along);
  float core = 1.0 - smoothstep(-0.5, 0.8, edge);
  float halo = 0.68 * exp(-max(edge, 0.0) / 5.2);
  float trail = max(core, halo) * flameOpacity(taper) * smoothstep(0.0, 5.0, reach);

  float caret = rectDistance(point, currentCaret);
  float outline = 1.0 - smoothstep(0.0, 1.2, caret);
  float caretGlow = 0.58 * exp(-max(caret, 0.0) / 4.5);
  float head = max(outline, caretGlow) * smoothstep(0.0, 0.35, remaining);
  float alpha = max(trail, head) * smoothstep(-0.7, 0.4, caret);
  vec3 orange = vec3(1.0, 0.36, 0.05);
  vec3 amber = vec3(1.0, 0.70, 0.17);
  float heat = max(core * smoothstep(0.58, 1.0, taper), outline);
  color = vec4(mix(orange, amber, heat) * alpha, alpha);
}`;

export interface CaretRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

export function createComposerCaretGlow(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SOURCE);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SOURCE);
  if (vertex && fragment) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  if (vertex) gl.deleteShader(vertex);
  if (fragment) gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  const resolutionUniform = gl.getUniformLocation(program, "resolution");
  const sizeUniform = gl.getUniformLocation(program, "size");
  const currentUniform = gl.getUniformLocation(program, "currentCaret");
  const flameTipUniform = gl.getUniformLocation(program, "flameTip");
  const remainingUniform = gl.getUniformLocation(program, "remaining");
  let left = 0;
  let top = 0;

  return {
    place(x: number, y: number, width: number, height: number) {
      left = x;
      top = y;
      canvas.style.left = `${x}px`;
      canvas.style.top = `${y}px`;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const density = Math.min(window.devicePixelRatio, 2);
      const pixelWidth = Math.round(width * density);
      const pixelHeight = Math.round(height * density);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(resolutionUniform, canvas.width, canvas.height);
      gl.uniform2f(sizeUniform, width, height);
    },
    draw(current: CaretRect, tip: Pick<CaretRect, "x" | "y">, remaining: number): boolean {
      if (gl.isContextLost()) return false;
      gl.uniform4f(
        currentUniform,
        current.x - left,
        current.y - top,
        current.width,
        current.height,
      );
      gl.uniform2f(flameTipUniform, tip.x - left, tip.y - top);
      gl.uniform1f(remainingUniform, remaining);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose: () => gl.deleteProgram(program),
  };
}
