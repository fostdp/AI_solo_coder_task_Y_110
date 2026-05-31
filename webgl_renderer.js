class WebGLPhaseFieldRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        
        if (!this.gl) {
            console.warn('WebGL not supported, falling back to Canvas 2D');
            this.fallback = true;
            this.ctx2d = canvas.getContext('2d');
            return;
        }
        
        this.fallback = false;
        this.programs = {};
        this.buffers = {};
        this.textures = {};
        
        this.width = canvas.width;
        this.height = canvas.height;
        
        this.gridNx = 150;
        this.gridNy = 125;
        
        this.initShaders();
        this.initBuffers();
        this.initTextures();
    }
    
    initShaders() {
        const gl = this.gl;
        
        const vertexShaderSource = `
            attribute vec2 a_position;
            attribute vec2 a_texCoord;
            varying vec2 v_texCoord;
            
            void main() {
                gl_Position = vec4(a_position, 0.0, 1.0);
                v_texCoord = a_texCoord;
            }
        `;
        
        const phaseFieldFragSource = `
            precision mediump float;
            varying vec2 v_texCoord;
            uniform sampler2D u_phaseTexture;
            uniform sampler2D u_concTexture;
            uniform vec2 u_gridSize;
            uniform float u_time;
            uniform int u_electrodeY;
            uniform int u_cathodeY;
            
            vec3 hsv2rgb(vec3 c) {
                vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
                vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
                return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
            }
            
            void main() {
                float phase = texture2D(u_phaseTexture, v_texCoord).r;
                float conc = texture2D(u_concTexture, v_texCoord).r;
                
                float ny = float(u_cathodeY) / float(u_gridSize.y);
                float ey = float(u_electrodeY) / float(u_gridSize.y);
                
                vec3 color;
                
                if (v_texCoord.y > ey) {
                    color = vec3(0.63, 0.63, 0.67);
                } else if (v_texCoord.y < ny) {
                    color = vec3(1.0, 0.70, 0.28);
                } else if (phase > 0.05) {
                    float intensity = min(1.0, phase * 1.2);
                    vec3 dendriteColor = vec3(0.39, 0.47, 0.78);
                    vec3 electrolyteColor = vec3(0.62, 0.86, 0.87);
                    color = mix(electrolyteColor, dendriteColor, intensity);
                    
                    if (phase > 0.2 && phase < 0.8) {
                        color = color * 0.9 + vec3(0.0, 0.3, 0.5) * 0.1;
                    }
                } else {
                    float concIntensity = min(1.0, conc / 1.2);
                    color = vec3(0.62 - concIntensity * 0.2, 
                                 0.86 - concIntensity * 0.08, 
                                 0.78 - concIntensity * 0.16);
                }
                
                gl_FragColor = vec4(color, 1.0);
            }
        `;
        
        const contourFragSource = `
            precision mediump float;
            varying vec2 v_texCoord;
            uniform sampler2D u_phaseTexture;
            uniform vec2 u_canvasSize;
            
            void main() {
                float phase = texture2D(u_phaseTexture, v_texCoord).r;
                
                vec2 texel = 1.0 / u_canvasSize;
                float pL = texture2D(u_phaseTexture, v_texCoord - vec2(texel.x, 0.0)).r;
                float pR = texture2D(u_phaseTexture, v_texCoord + vec2(texel.x, 0.0)).r;
                float pT = texture2D(u_phaseTexture, v_texCoord - vec2(0.0, texel.y)).r;
                float pB = texture2D(u_phaseTexture, v_texCoord + vec2(0.0, texel.y)).r;
                
                float edge = abs(pL - pR) + abs(pT - pB);
                edge = smoothstep(0.1, 0.5, edge);
                
                vec3 lineColor = vec3(0.0, 0.3, 0.5);
                float alpha = edge * 0.6;
                
                gl_FragColor = vec4(lineColor, alpha);
            }
        `;
        
        this.programs.phaseField = this.createProgram(vertexShaderSource, phaseFieldFragSource);
        this.programs.contour = this.createProgram(vertexShaderSource, contourFragSource);
    }
    
    createProgram(vertSource, fragSource) {
        const gl = this.gl;
        const vertShader = this.compileShader(gl.VERTEX_SHADER, vertSource);
        const fragShader = this.compileShader(gl.FRAGMENT_SHADER, fragSource);
        
        const program = gl.createProgram();
        gl.attachShader(program, vertShader);
        gl.attachShader(program, fragShader);
        gl.linkProgram(program);
        
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error('Program link error:', gl.getProgramInfoLog(program));
            return null;
        }
        
        return program;
    }
    
    compileShader(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error('Shader compile error:', gl.getShaderInfoLog(shader));
            return null;
        }
        
        return shader;
    }
    
    initBuffers() {
        const gl = this.gl;
        
        const positions = new Float32Array([
            -1, -1,  1, -1,  -1, 1,
            -1,  1,  1, -1,   1, 1
        ]);
        
        const texCoords = new Float32Array([
            0, 1,  1, 1,  0, 0,
            0, 0,  1, 1,  1, 0
        ]);
        
        this.buffers.position = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.position);
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
        
        this.buffers.texCoord = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.texCoord);
        gl.bufferData(gl.ARRAY_BUFFER, texCoords, gl.STATIC_DRAW);
    }
    
    initTextures() {
        const gl = this.gl;
        
        this.textures.phase = this.createTexture(null, this.gridNx, this.gridNy);
        this.textures.conc = this.createTexture(null, this.gridNx, this.gridNy);
    }
    
    createTexture(data, width, height) {
        const gl = this.gl;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        
        const pixels = data || new Uint8Array(width * height * 4);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        
        return texture;
    }
    
    updateTexture(texture, data, width, height) {
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
    
    simulationToTexture(simulation) {
        const phaseData = new Uint8Array(this.gridNx * this.gridNy * 4);
        const concData = new Uint8Array(this.gridNx * this.gridNy * 4);
        
        for (let j = 0; j < this.gridNy; j++) {
            for (let i = 0; i < this.gridNx; i++) {
                const idx = (j * this.gridNx + i) * 4;
                
                const si = Math.min(i, simulation.nx - 1);
                const sj = Math.min(j, simulation.ny - 1);
                
                const phase = simulation.phase[si][sj] || 0;
                const conc = simulation.concentration[si][sj] || 0;
                
                const phaseByte = Math.min(255, Math.max(0, phase * 255));
                const concByte = Math.min(255, Math.max(0, conc * 255));
                
                phaseData[idx] = phaseByte;
                phaseData[idx + 1] = phaseByte;
                phaseData[idx + 2] = phaseByte;
                phaseData[idx + 3] = 255;
                
                concData[idx] = concByte;
                concData[idx + 1] = concByte;
                concData[idx + 2] = concByte;
                concData[idx + 3] = 255;
            }
        }
        
        this.updateTexture(this.textures.phase, phaseData, this.gridNx, this.gridNy);
        this.updateTexture(this.textures.conc, concData, this.gridNx, this.gridNy);
    }
    
    render(simulation) {
        if (this.fallback) {
            this.renderFallback(simulation);
            return;
        }
        
        const gl = this.gl;
        
        this.simulationToTexture(simulation);
        
        gl.viewport(0, 0, this.width, this.height);
        gl.clearColor(0.9, 0.95, 1.0, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        
        const program = this.programs.phaseField;
        gl.useProgram(program);
        
        this.bindAttributes(program);
        
        gl.uniform1i(gl.getUniformLocation(program, 'u_phaseTexture'), 0);
        gl.uniform1i(gl.getUniformLocation(program, 'u_concTexture'), 1);
        gl.uniform2f(gl.getUniformLocation(program, 'u_gridSize'), this.gridNx, this.gridNy);
        gl.uniform1f(gl.getUniformLocation(program, 'u_time'), simulation.time);
        gl.uniform1i(gl.getUniformLocation(program, 'u_electrodeY'), simulation.electrodeY);
        gl.uniform1i(gl.getUniformLocation(program, 'u_cathodeY'), simulation.cathodeY);
        
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.phase);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.conc);
        
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        
        const contourProgram = this.programs.contour;
        gl.useProgram(contourProgram);
        this.bindAttributes(contourProgram);
        
        gl.uniform1i(gl.getUniformLocation(contourProgram, 'u_phaseTexture'), 0);
        gl.uniform2f(gl.getUniformLocation(contourProgram, 'u_canvasSize'), this.width, this.height);
        
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        
        gl.disable(gl.BLEND);
        
        this.renderScaleBar();
    }
    
    bindAttributes(program) {
        const gl = this.gl;
        
        const posLoc = gl.getAttribLocation(program, 'a_position');
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.position);
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
        
        const texLoc = gl.getAttribLocation(program, 'a_texCoord');
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.texCoord);
        gl.enableVertexAttribArray(texLoc);
        gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 0, 0);
    }
    
    renderFallback(simulation) {
        const ctx = this.ctx2d;
        const imageData = ctx.createImageData(this.width, this.height);
        const data = imageData.data;
        
        const gridSize = simulation.gridSize;
        
        for (let x = 0; x < this.width; x++) {
            for (let y = 0; y < this.height; y++) {
                const i = Math.floor(x / gridSize);
                const j = Math.floor(y / gridSize);
                const idx = (y * this.width + x) * 4;
                
                if (i >= 0 && i < simulation.nx && j >= 0 && j < simulation.ny) {
                    const phi = simulation.phase[i][j];
                    const c = simulation.concentration[i][j];
                    
                    if (j >= simulation.electrodeY) {
                        data[idx] = 160;
                        data[idx + 1] = 160;
                        data[idx + 2] = 170;
                    } else if (j <= simulation.cathodeY) {
                        data[idx] = 255;
                        data[idx + 1] = 179;
                        data[idx + 2] = 71;
                    } else if (phi > 0.05) {
                        const intensity = Math.min(1, phi * 1.2);
                        data[idx] = Math.floor(100 * intensity + 160 * (1 - intensity));
                        data[idx + 1] = Math.floor(120 * intensity + 220 * (1 - intensity));
                        data[idx + 2] = Math.floor(200 * intensity + 220 * (1 - intensity));
                        
                        if (phi > 0.2 && phi < 0.8) {
                            data[idx] = Math.floor(data[idx] * 0.85);
                            data[idx + 1] = Math.floor(data[idx + 1] * 0.95);
                            data[idx + 2] = Math.min(255, Math.floor(data[idx + 2] * 1.15));
                        }
                    } else {
                        const concIntensity = Math.min(1, c / 1.2);
                        data[idx] = Math.floor(158 - concIntensity * 50);
                        data[idx + 1] = Math.floor(220 - concIntensity * 20);
                        data[idx + 2] = Math.floor(198 - concIntensity * 40);
                    }
                }
                
                data[idx + 3] = 255;
            }
        }
        
        ctx.putImageData(imageData, 0, 0);
        this.renderScaleBar2D();
    }
    
    renderScaleBar() {
        const ctx = this.canvas.getContext('2d');
        this.renderScaleBar2D();
    }
    
    renderScaleBar2D() {
        const ctx = this.canvas.getContext('2d');
        const barWidth = 100;
        const barHeight = 6;
        const x = this.width - barWidth - 20;
        const y = this.height - 30;
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(x, y, barWidth, barHeight);
        
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('100 μm', x + barWidth / 2, y - 5);
    }
    
    resize(width, height) {
        this.width = width;
        this.height = height;
        this.canvas.width = width;
        this.canvas.height = height;
    }
    
    isWebGLAvailable() {
        return !this.fallback;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = WebGLPhaseFieldRenderer;
}
