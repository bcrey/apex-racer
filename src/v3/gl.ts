// Small WebGL2 helpers for the V3 renderer: programs, meshes, textures and
// render targets. No drawing decisions live here.

export type GL = WebGL2RenderingContext;

export class Program {
  private readonly handle: WebGLProgram;
  private readonly locations = new Map<string, WebGLUniformLocation | null>();
  private readonly shaders: WebGLShader[];
  private linked = false;

  /** Starts compiling. The driver may finish in the background; see `ready`. */
  constructor(readonly gl: GL, readonly name: string, vertex: string, fragment: string) {
    this.handle = gl.createProgram()!;
    this.shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const shader = gl.createShader(type as number)!;
      gl.shaderSource(shader, `#version 300 es\n${(source as string).trim()}\n`);
      gl.compileShader(shader);
      gl.attachShader(this.handle, shader);
      return shader;
    });
    gl.linkProgram(this.handle);
  }

  /** True once using the program will not stall the page. */
  get ready() {
    const parallel = this.gl.getExtension('KHR_parallel_shader_compile');
    return !parallel || Boolean(this.gl.getProgramParameter(this.handle, parallel.COMPLETION_STATUS_KHR));
  }

  use() {
    if (!this.linked) this.finish();
    this.gl.useProgram(this.handle);
    return this;
  }

  private finish() {
    const { gl } = this;
    if (!gl.getProgramParameter(this.handle, gl.LINK_STATUS)) {
      const log = this.shaders.map((shader) => gl.getShaderInfoLog(shader)).filter(Boolean).join('\n');
      throw new Error(`V3 shader "${this.name}" failed: ${log || gl.getProgramInfoLog(this.handle)}`);
    }
    this.shaders.forEach((shader) => gl.deleteShader(shader));
    this.linked = true;
  }

  location(name: string) {
    let location = this.locations.get(name);
    if (location === undefined) {
      location = this.gl.getUniformLocation(this.handle, name);
      this.locations.set(name, location);
    }
    return location;
  }

  f(name: string, x: number) { this.gl.uniform1f(this.location(name), x); return this; }
  f2(name: string, x: number, y: number) { this.gl.uniform2f(this.location(name), x, y); return this; }
  f3(name: string, v: ArrayLike<number>) { this.gl.uniform3f(this.location(name), v[0], v[1], v[2]); return this; }
  f4(name: string, v: ArrayLike<number>) { this.gl.uniform4f(this.location(name), v[0], v[1], v[2], v[3]); return this; }
  i(name: string, x: number) { this.gl.uniform1i(this.location(name), x); return this; }
  m3(name: string, m: Float32Array) { this.gl.uniformMatrix3fv(this.location(name), false, m); return this; }
  m4(name: string, m: Float32Array) { this.gl.uniformMatrix4fv(this.location(name), false, m); return this; }

  dispose() { this.gl.deleteProgram(this.handle); }
}

/** One vertex attribute: where it goes in the shader and how it is stored. */
export type Attribute = {
  location: number;
  size: number;
  type: number;
  normalized?: boolean;
  offset: number;
  /** 1 to advance once per instance instead of once per vertex. */
  divisor?: number;
};

export type VertexSource = { buffer: WebGLBuffer; stride: number; attributes: Attribute[] };

export function createBuffer(gl: GL, target: number, data: BufferSource | number, usage: number) {
  const buffer = gl.createBuffer()!;
  gl.bindBuffer(target, buffer);
  // The overloads for a size and for data are separate, hence the split call
  if (typeof data === 'number') gl.bufferData(target, data, usage);
  else gl.bufferData(target, data, usage);
  return buffer;
}

export function createVertexArray(gl: GL, sources: VertexSource[], index?: WebGLBuffer) {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  for (const { buffer, stride, attributes } of sources) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const a of attributes) {
      gl.enableVertexAttribArray(a.location);
      gl.vertexAttribPointer(a.location, a.size, a.type, a.normalized ?? false, stride, a.offset);
      if (a.divisor) gl.vertexAttribDivisor(a.location, a.divisor);
    }
  }
  if (index) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bindVertexArray(null);
  return vao;
}

export type TextureOptions = { filter?: 'linear' | 'nearest' | 'mipmap'; wrap?: 'repeat' | 'clamp' };

function applyTextureOptions(gl: GL, { filter = 'linear', wrap = 'clamp' }: TextureOptions) {
  const mode = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === 'nearest' ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    filter === 'mipmap' ? gl.LINEAR_MIPMAP_LINEAR : filter === 'nearest' ? gl.NEAREST : gl.LINEAR,
  );
}

/** A new texture, bound in a slot that nothing draws from: making one never takes the place of another. */
export function createTexture(gl: GL) {
  const texture = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE7);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  return texture;
}

/** A texture from a canvas (or image). Mipmapped ones also get anisotropic filtering. */
export function textureFromCanvas(gl: GL, source: TexImageSource, options: TextureOptions = {}) {
  const texture = createTexture(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
  applyTextureOptions(gl, options);
  if (options.filter === 'mipmap') {
    gl.generateMipmap(gl.TEXTURE_2D);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) {
      const most = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, most));
    }
  }
  return texture;
}

export function textureFromBytes(gl: GL, width: number, height: number, data: Uint8Array, options: TextureOptions = {}) {
  const texture = createTexture(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  applyTextureOptions(gl, options);
  if (options.filter === 'mipmap') gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

export type Target = { framebuffer: WebGLFramebuffer; texture: WebGLTexture; width: number; height: number };

/** An off-screen colour target. `half` asks for 16-bit floats where the GPU can draw to them. */
export function createColorTarget(gl: GL, width: number, height: number, half = false): Target {
  const texture = createTexture(gl);
  if (half && canRenderHalfFloat(gl)) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  applyTextureOptions(gl, {});
  const framebuffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { framebuffer, texture, width, height };
}

export function canRenderHalfFloat(gl: GL) {
  return Boolean(gl.getExtension('EXT_color_buffer_half_float') ?? gl.getExtension('EXT_color_buffer_float'));
}

/** A depth-only target read back with hardware shadow comparison. */
export function createShadowTarget(gl: GL, size: number): Target {
  const texture = createTexture(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  applyTextureOptions(gl, {});
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const framebuffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { framebuffer, texture, width: size, height: size };
}

export function disposeTarget(gl: GL, target: Target | null) {
  if (!target) return;
  gl.deleteFramebuffer(target.framebuffer);
  gl.deleteTexture(target.texture);
}
