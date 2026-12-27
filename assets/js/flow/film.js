// The scenes add light to the page behind them: colour without coverage. A
// browser may drop such pixels, and Chrome does on HDR screens. So the picture
// is drawn off screen first, and gets the coverage its brightness needs on the
// way to the canvas.

import { makeProgram } from './gl.js';
import { filmFragment, screenVertex } from './shaders.js';

const SAMPLES = 4; // smooth edges, every WebGL2 device has at least this many

export class Film {
  constructor(gl) {
    this.gl = gl;
    this.show = makeProgram(gl, screenVertex, filmFragment);
    this.emptyArray = gl.createVertexArray();
    [this.color, this.depth] = [gl.createRenderbuffer(), gl.createRenderbuffer()];
    this.texture = gl.createTexture();
    [this.drawn, this.resolved] = [gl.createFramebuffer(), gl.createFramebuffer()];
  }

  resize(width, height) {
    const { gl } = this;
    Object.assign(this, { width, height });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.drawn);
    for (const [buffer, format, place] of [
      [this.color, gl.RGBA8, gl.COLOR_ATTACHMENT0], [this.depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
    ]) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.resolved);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
  }

  // Everything drawn from here on lands on the film.
  begin() {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.drawn);
  }

  // Shows the film on the canvas. behind: colour of the page there, 0 to 1.
  end(behind) {
    const { gl, width, height } = this;
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolved);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.useProgram(this.show.program);
    gl.uniform3fv(this.show.uniforms.uBehind, behind);
    gl.bindVertexArray(this.emptyArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
  }
}
