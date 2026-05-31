class PhaseFieldSimulation {
    constructor(width, height) {
        this.width = width;
        this.height = height;
        this.gridSize = 3;
        this.nx = Math.floor(width / this.gridSize);
        this.ny = Math.floor(height / this.gridSize);
        
        this.phase = [];
        this.concentration = [];
        this.interfaceEnergy = 0.08;
        this.mobility = 8.0;
        this.diffusionCoeff = 1.0;
        
        this.chargeCurrent = 50;
        this.zincateConcentration = 50;
        this.time = 0;
        this.dt = 0.05;
        this.maxHeight = 0;
        
        this.electrodeY = Math.floor(this.ny * 0.8);
        this.cathodeY = Math.floor(this.ny * 0.1);
        
        this.MIN_CONCENTRATION_THRESHOLD = 0.02;
        this.CRITICAL_CONCENTRATION = 0.15;
        this.MAX_BRANCH_SCALE = 4;
        this.SMOOTHING_ITERATIONS = 2;
        
        this.timeSeries = {
            times: [],
            heights: [],
            fractalDimensions: [],
            branchCounts: [],
            tipCounts: [],
            roughnesses: [],
            averageHeights: [],
            interfaceLengths: []
        };
        this.timeSeriesInterval = 10;
        this.stepCount = 0;
        
        this.initGrids();
        this.baseInterfaceY = this.findInitialInterface();
    }
    
    initGrids() {
        for (let i = 0; i < this.nx; i++) {
            this.phase[i] = [];
            this.concentration[i] = [];
            for (let j = 0; j < this.ny; j++) {
                if (j >= this.electrodeY) {
                    this.phase[i][j] = 1.0;
                } else {
                    this.phase[i][j] = 0.0;
                }
                this.concentration[i][j] = this.zincateConcentration / 100;
            }
        }
        
        for (let i = 0; i < this.nx; i++) {
            for (let j = this.electrodeY - 2; j <= this.electrodeY + 2; j++) {
                if (j >= 0 && j < this.ny) {
                    const dist = Math.abs(j - this.electrodeY);
                    this.phase[i][j] = 0.5 * (1 - Math.tanh(dist / 2));
                }
            }
        }
    }
    
    findInitialInterface() {
        let minY = this.ny;
        for (let i = 0; i < this.nx; i++) {
            for (let j = 0; j < this.ny; j++) {
                if (this.phase[i][j] > 0.5 && j < minY) {
                    minY = j;
                }
            }
        }
        return minY;
    }
    
    reset() {
        this.time = 0;
        this.maxHeight = 0;
        this.stepCount = 0;
        this.timeSeries = {
            times: [],
            heights: [],
            fractalDimensions: [],
            branchCounts: [],
            tipCounts: [],
            roughnesses: [],
            averageHeights: [],
            interfaceLengths: []
        };
        this.initGrids();
        this.baseInterfaceY = this.findInitialInterface();
    }
    
    laplacian(grid, i, j) {
        const ip = (i + 1) % this.nx;
        const im = (i - 1 + this.nx) % this.nx;
        const jp = Math.min(j + 1, this.ny - 1);
        const jm = Math.max(j - 1, 0);
        
        return (grid[ip][j] + grid[im][j] + grid[i][jp] + grid[i][jm] - 4 * grid[i][j]) / (this.gridSize * this.gridSize);
    }
    
    gradientSquared(grid, i, j) {
        const ip = (i + 1) % this.nx;
        const im = (i - 1 + this.nx) % this.nx;
        const jp = Math.min(j + 1, this.ny - 1);
        const jm = Math.max(j - 1, 0);
        
        const gx = (grid[ip][j] - grid[im][j]) / (2 * this.gridSize);
        const gy = (grid[i][jp] - grid[i][jm]) / (2 * this.gridSize);
        
        return gx * gx + gy * gy;
    }
    
    doubleWellPotential(phi) {
        return phi * phi * (1 - phi) * (1 - phi);
    }
    
    doubleWellDerivative(phi) {
        return 2 * phi * (1 - phi) * (1 - 2 * phi);
    }
    
    interpolationFunction(phi) {
        return phi * phi * (3 - 2 * phi);
    }
    
    smoothInterface(grid, iterations) {
        const smoothed = JSON.parse(JSON.stringify(grid));
        for (let iter = 0; iter < iterations; iter++) {
            const temp = JSON.parse(JSON.stringify(smoothed));
            for (let i = 0; i < this.nx; i++) {
                for (let j = 0; j < this.ny; j++) {
                    if (temp[i][j] > 0.05 && temp[i][j] < 0.95) {
                        const ip = (i + 1) % this.nx;
                        const im = (i - 1 + this.nx) % this.nx;
                        const jp = Math.min(j + 1, this.ny - 1);
                        const jm = Math.max(j - 1, 0);
                        
                        const avg = (temp[ip][j] + temp[im][j] + temp[i][jp] + temp[i][jm]) / 4;
                        smoothed[i][j] = temp[i][j] * 0.8 + avg * 0.2;
                    }
                }
            }
        }
        return smoothed;
    }
    
    calculateInterfaceNormal(i, j) {
        const ip = (i + 1) % this.nx;
        const im = (i - 1 + this.nx) % this.nx;
        const jp = Math.min(j + 1, this.ny - 1);
        const jm = Math.max(j - 1, 0);
        
        const gx = (this.phase[ip][j] - this.phase[im][j]) / 2;
        const gy = (this.phase[i][jp] - this.phase[i][jm]) / 2;
        const mag = Math.sqrt(gx * gx + gy * gy) + 1e-6;
        
        return { nx: gx / mag, ny: gy / mag, mag: mag };
    }
    
    calculateLocalCurvature(i, j) {
        const normal = this.calculateInterfaceNormal(i, j);
        return this.laplacian(this.phase, i, j) / (normal.mag + 1e-6);
    }
    
    step() {
        const currentFactor = this.chargeCurrent / 50;
        const concFactor = Math.max(0.01, this.zincateConcentration / 50);
        const effectiveMobility = this.mobility * currentFactor * concFactor;
        const effectiveDiffusion = this.diffusionCoeff * concFactor;
        
        const concentrationSuppression = Math.min(1, concFactor / this.CRITICAL_CONCENTRATION);
        const noiseSuppression = Math.exp(-3 * Math.max(0, this.CRITICAL_CONCENTRATION - concFactor));
        
        const maxCurrentFactor = Math.min(currentFactor, 2.5);
        const branchSuppression = 1 / (1 + Math.exp(-(currentFactor - 1.5) * 2));
        
        const newPhase = [];
        const newConc = [];
        
        const MAX_CHANGE = 0.05;
        
        for (let i = 0; i < this.nx; i++) {
            newPhase[i] = [];
            newConc[i] = [];
            
            for (let j = 0; j < this.ny; j++) {
                const phi = this.phase[i][j];
                const c = this.concentration[i][j];
                
                if (j >= this.electrodeY) {
                    newPhase[i][j] = 1.0;
                    newConc[i][j] = c;
                    continue;
                }
                
                if (j <= this.cathodeY) {
                    newPhase[i][j] = 0;
                    newConc[i][j] = Math.min(1.5, c + 0.005 * concFactor);
                    continue;
                }
                
                const lapPhi = this.laplacian(this.phase, i, j);
                const lapC = this.laplacian(this.concentration, i, j);
                
                const drivingForce = (c - 0.3) * 1.5 * concentrationSuppression;
                
                const noiseBase = (Math.random() - 0.5) * 0.015;
                const currentScaledNoise = noiseBase * Math.sqrt(maxCurrentFactor);
                const noise = currentScaledNoise * noiseSuppression * (1 - branchSuppression * 0.5);
                
                const interfaceTerm = this.interfaceEnergy * lapPhi - 
                                  (this.interfaceEnergy / Math.PI) * this.doubleWellDerivative(phi);
                
                const effectiveInterfaceTerm = interfaceTerm * concentrationSuppression;
                
                const growthThreshold = c > this.MIN_CONCENTRATION_THRESHOLD ? 1 : 0;
                
                let dphidt = effectiveMobility * (
                    effectiveInterfaceTerm +
                    drivingForce * this.interpolationFunction(phi) +
                    noise
                ) * growthThreshold;
                
                if (c < this.CRITICAL_CONCENTRATION && drivingForce < 0) {
                    dphidt = Math.min(dphidt, 0);
                }
                
                const dcdt = effectiveDiffusion * lapC - 
                    dphidt * this.interpolationFunction(phi) * 0.3;
                
                let deltaPhi = dphidt * this.dt;
                deltaPhi = Math.max(-MAX_CHANGE, Math.min(MAX_CHANGE, deltaPhi));
                
                let deltaC = dcdt * this.dt;
                deltaC = Math.max(-0.1, Math.min(0.1, deltaC));
                
                newPhase[i][j] = Math.max(0, Math.min(1, phi + deltaPhi));
                newConc[i][j] = Math.max(0.05, Math.min(1.5, c + deltaC));
            }
        }
        
        let tempPhase = newPhase;
        if (currentFactor > 1.0) {
            const smoothIters = Math.ceil(currentFactor * 0.5);
            tempPhase = this.smoothInterface(tempPhase, Math.min(smoothIters, 2));
        }
        
        this.phase = tempPhase;
        
        this.concentration = newConc;
        
        this.time += this.dt;
        this.stepCount++;
        
        this.updateMaxHeight();
        
        if (this.stepCount % this.timeSeriesInterval === 0) {
            this.recordTimeSeriesData();
        }
    }
    
    recordTimeSeriesData() {
        const features = this.getMorphologyFeatures();
        this.timeSeries.times.push(this.time.toFixed(2));
        this.timeSeries.heights.push(this.maxHeight);
        this.timeSeries.fractalDimensions.push(parseFloat(features.fractalDimension));
        this.timeSeries.branchCounts.push(features.branchCount);
        this.timeSeries.tipCounts.push(features.tipCount);
        this.timeSeries.roughnesses.push(parseFloat(features.roughness));
        this.timeSeries.averageHeights.push(features.averageHeight);
        this.timeSeries.interfaceLengths.push(features.interfaceLength);
    }
    
    getTimeSeriesData() {
        return { ...this.timeSeries };
    }
    
    suppressSmallBranches(grid, minScale) {
        const visited = new Set();
        
        for (let i = 0; i < this.nx; i++) {
            for (let j = 0; j < this.ny; j++) {
                if (grid[i][j] > 0.5 && j < this.electrodeY - 5) {
                    const size = this.countBranchSize(grid, i, j, visited);
                    if (size < minScale * minScale) {
                        this.eraseBranch(grid, i, j);
                    }
                }
            }
        }
    }
    
    countBranchSize(grid, startI, startJ, visited) {
        const stack = [[startI, startJ]];
        const localVisited = new Set();
        let count = 0;
        
        while (stack.length > 0) {
            const [i, j] = stack.pop();
            const key = `${i},${j}`;
            
            if (localVisited.has(key) || i < 0 || i >= this.nx || j < 0 || j >= this.ny) continue;
            if (grid[i][j] <= 0.35) continue;
            
            localVisited.add(key);
            visited.add(key);
            count++;
            
            if (j >= this.electrodeY - 3) {
                return Infinity;
            }
            
            stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
        }
        
        return count;
    }
    
    eraseBranch(grid, startI, startJ) {
        const stack = [[startI, startJ]];
        const visited = new Set();
        
        while (stack.length > 0) {
            const [i, j] = stack.pop();
            const key = `${i},${j}`;
            
            if (visited.has(key) || i < 0 || i >= this.nx || j < 0 || j >= this.ny) continue;
            if (grid[i][j] <= 0.1) continue;
            
            visited.add(key);
            grid[i][j] *= 0.5;
            
            stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
        }
    }
    
    updateMaxHeight() {
        let minY = this.ny;
        const growthThreshold = 0.5;
        for (let i = 0; i < this.nx; i++) {
            for (let j = 0; j < this.ny; j++) {
                if (this.phase[i][j] > growthThreshold && j < minY) {
                    minY = j;
                }
            }
        }
        const baseY = this.baseInterfaceY || this.electrodeY;
        this.maxHeight = Math.max(0, (baseY - minY) * this.gridSize);
    }
    
    getShortCircuitRisk() {
        const baseY = this.baseInterfaceY || this.electrodeY;
        const totalDistance = (baseY - this.cathodeY) * this.gridSize;
        const ratio = this.maxHeight / Math.max(totalDistance, 1);
        return Math.min(100, ratio * 100);
    }
    
    isShortCircuited() {
        return this.getShortCircuitRisk() >= 95;
    }
    
    getGrowthRate() {
        const currentFactor = this.chargeCurrent / 50;
        const concFactor = Math.max(0, this.zincateConcentration / 50);
        return 0.5 * currentFactor * concFactor;
    }
    
    getOverpotential() {
        const currentFactor = this.chargeCurrent / 50;
        return 20 + currentFactor * 50 + (Math.random() - 0.5) * 10;
    }
    
    getAverageConcentration() {
        let sum = 0;
        let count = 0;
        for (let i = 0; i < this.nx; i++) {
            for (let j = 0; j < this.electrodeY; j++) {
                sum += this.concentration[i][j];
                count++;
            }
        }
        return (sum / count) * 100;
    }
    
    getChargeCapacity() {
        return this.chargeCurrent * this.time / 3600 * 1000;
    }
    
    calculateBoxCountingDimension() {
        const maxBoxSize = 32;
        const minBoxSize = 2;
        const counts = [];
        const sizes = [];
        
        for (let boxSize = maxBoxSize; boxSize >= minBoxSize; boxSize = Math.floor(boxSize / 2)) {
            let filledBoxes = 0;
            const nxBox = Math.ceil(this.nx / boxSize);
            const nyBox = Math.ceil(this.ny / boxSize);
            
            for (let bi = 0; bi < nxBox; bi++) {
                for (let bj = 0; bj < nyBox; bj++) {
                    let hasDendrite = false;
                    for (let di = 0; di < boxSize && !hasDendrite; di++) {
                        for (let dj = 0; dj < boxSize && !hasDendrite; dj++) {
                            const i = bi * boxSize + di;
                            const j = bj * boxSize + dj;
                            if (i < this.nx && j < this.ny && this.phase[i][j] > 0.5) {
                                hasDendrite = true;
                            }
                        }
                    }
                    if (hasDendrite) filledBoxes++;
                }
            }
            
            if (filledBoxes > 0) {
                counts.push(Math.log(filledBoxes));
                sizes.push(Math.log(1 / boxSize));
            }
        }
        
        if (counts.length < 2) return 1.0;
        
        let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
        const n = counts.length;
        
        for (let i = 0; i < n; i++) {
            sumX += sizes[i];
            sumY += counts[i];
            sumXY += sizes[i] * counts[i];
            sumX2 += sizes[i] * sizes[i];
        }
        
        const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
        return Math.max(1.0, Math.min(2.0, slope));
    }
    
    calculateInterfaceLength() {
        let length = 0;
        for (let i = 0; i < this.nx; i++) {
            for (let j = 0; j < this.ny; j++) {
                if (this.phase[i][j] > 0.3 && this.phase[i][j] < 0.7) {
                    length += this.gridSize;
                }
            }
        }
        return length;
    }
    
    calculateSurfaceArea() {
        let area = 0;
        for (let i = 0; i < this.nx; i++) {
            for (let j = 0; j < this.ny; j++) {
                if (this.phase[i][j] > 0.3) {
                    const ip = (i + 1) % this.nx;
                    const jp = Math.min(j + 1, this.ny - 1);
                    const im = (i - 1 + this.nx) % this.nx;
                    const jm = Math.max(j - 1, 0);
                    
                    if (this.phase[ip][j] <= 0.3 || this.phase[im][j] <= 0.3 ||
                        this.phase[i][jp] <= 0.3 || this.phase[i][jm] <= 0.3) {
                        area += this.gridSize * this.gridSize;
                    }
                }
            }
        }
        return Math.max(1, area);
    }
    
    calculateBranchCount() {
        const visited = new Set();
        let branchCount = 0;
        
        for (let j = this.cathodeY; j < this.electrodeY; j++) {
            for (let i = 0; i < this.nx; i++) {
                const key = `${i},${j}`;
                if (!visited.has(key) && this.phase[i][j] > 0.4) {
                    const size = this.countBranchSize(this.phase, i, j, visited);
                    if (size > 4 && size !== Infinity) {
                        branchCount++;
                    }
                }
            }
        }
        
        return branchCount;
    }
    
    calculateTipCount() {
        let tipCount = 0;
        
        for (let i = 0; i < this.nx; i++) {
            for (let j = this.cathodeY; j < this.electrodeY; j++) {
                if (this.phase[i][j] > 0.5) {
                    const jm = Math.max(j - 1, 0);
                    if (this.phase[i][jm] < 0.3) {
                        let isTip = true;
                        const range = 3;
                        for (let di = -range; di <= range && isTip; di++) {
                            const ni = (i + di + this.nx) % this.nx;
                            if (ni !== i && this.phase[ni][j] > 0.4) {
                                isTip = false;
                            }
                        }
                        if (isTip) tipCount++;
                    }
                    break;
                }
            }
        }
        
        return tipCount;
    }
    
    calculateRoughness() {
        const heights = [];
        for (let i = 0; i < this.nx; i++) {
            let height = 0;
            for (let j = 0; j < this.ny; j++) {
                if (this.phase[i][j] > 0.5) {
                    height = this.electrodeY - j;
                    break;
                }
            }
            heights.push(height);
        }
        
        const avg = heights.reduce((a, b) => a + b, 0) / heights.length;
        const variance = heights.reduce((sum, h) => sum + Math.pow(h - avg, 2), 0) / heights.length;
        return Math.sqrt(variance);
    }
    
    getMorphologyFeatures() {
        return {
            fractalDimension: this.calculateBoxCountingDimension().toFixed(3),
            interfaceLength: Math.round(this.calculateInterfaceLength()),
            surfaceArea: Math.round(this.calculateSurfaceArea()),
            branchCount: this.calculateBranchCount(),
            tipCount: this.calculateTipCount(),
            roughness: this.calculateRoughness().toFixed(2),
            maxHeight: Math.round(this.maxHeight),
            averageHeight: this.calculateAverageHeight(),
            volumeFraction: this.calculateVolumeFraction().toFixed(3)
        };
    }
    
    calculateAverageHeight() {
        let totalHeight = 0;
        let count = 0;
        for (let i = 0; i < this.nx; i++) {
            for (let j = 0; j < this.ny; j++) {
                if (this.phase[i][j] > 0.5) {
                    totalHeight += this.electrodeY - j;
                    count++;
                }
            }
        }
        return count > 0 ? Math.round((totalHeight / count) * this.gridSize) : 0;
    }
    
    calculateVolumeFraction() {
        let total = 0;
        const totalCells = this.nx * (this.electrodeY - this.cathodeY);
        for (let i = 0; i < this.nx; i++) {
            for (let j = this.cathodeY; j < this.electrodeY; j++) {
                total += this.phase[i][j];
            }
        }
        return Math.max(0.001, Math.min(0.999, total / totalCells));
    }
    
    getMorphologyData() {
        const data = [];
        for (let i = 0; i < this.nx; i += 2) {
            const row = [];
            for (let j = 0; j < this.ny; j += 2) {
                row.push(parseFloat(this.phase[i][j].toFixed(2)));
            }
            data.push(row);
        }
        return data;
    }
    
    getCompleteMorphologyRecord() {
        return {
            features: this.getMorphologyFeatures(),
            phaseField: this.getMorphologyData(),
            timeSeries: this.getTimeSeriesData(),
            parameters: {
                current: this.chargeCurrent,
                concentration: this.zincateConcentration,
                time: this.time.toFixed(2),
                steps: this.stepCount
            },
            gridInfo: {
                nx: this.nx,
                ny: this.ny,
                gridSize: this.gridSize,
                electrodeY: this.electrodeY,
                cathodeY: this.cathodeY
            }
        };
    }
    
    render(ctx, canvasWidth, canvasHeight) {
        const imageData = ctx.createImageData(canvasWidth, canvasHeight);
        const data = imageData.data;
        
        for (let x = 0; x < canvasWidth; x++) {
            for (let y = 0; y < canvasHeight; y++) {
                const i = Math.floor(x / this.gridSize);
                const j = Math.floor(y / this.gridSize);
                
                const idx = (y * canvasWidth + x) * 4;
                
                if (i >= 0 && i < this.nx && j >= 0 && j < this.ny) {
                    const phi = this.phase[i][j];
                    const c = this.concentration[i][j];
                    
                    if (j >= this.electrodeY) {
                        data[idx] = 180;
                        data[idx + 1] = 180;
                        data[idx + 2] = 180;
                    } else if (j <= this.cathodeY) {
                        data[idx] = 255;
                        data[idx + 1] = 179;
                        data[idx + 2] = 71;
                    } else if (phi > 0.1) {
                        const intensity = phi;
                        data[idx] = Math.floor(74 * intensity + 100 * (1 - intensity));
                        data[idx + 1] = Math.floor(144 * intensity + 200 * (1 - intensity));
                        data[idx + 2] = Math.floor(217 * intensity + 220 * (1 - intensity));
                    } else {
                        const concIntensity = Math.min(1, c / 1.2);
                        data[idx] = Math.floor(168 - concIntensity * 50);
                        data[idx + 1] = Math.floor(230 - concIntensity * 30);
                        data[idx + 2] = Math.floor(207 - concIntensity * 40);
                    }
                    
                    if (phi > 0.3 && phi < 0.7) {
                        data[idx] = Math.floor(data[idx] * 0.8);
                        data[idx + 1] = Math.floor(data[idx + 1] * 0.9);
                        data[idx + 2] = Math.floor(data[idx + 2] * 1.1);
                    }
                }
                
                data[idx + 3] = 255;
            }
        }
        
        ctx.putImageData(imageData, 0, 0);
        
        ctx.strokeStyle = 'rgba(0, 100, 150, 0.5)';
        ctx.lineWidth = 1;
        for (let i = 0; i < this.nx; i += 4) {
            ctx.beginPath();
            let started = false;
            for (let j = 0; j < this.ny; j++) {
                if (this.phase[i][j] > 0.5) {
                    if (!started) {
                        ctx.moveTo(i * this.gridSize, j * this.gridSize);
                        started = true;
                    } else {
                        ctx.lineTo(i * this.gridSize, j * this.gridSize);
                    }
                }
            }
            ctx.stroke();
        }
        
        this.renderScaleBar(ctx, canvasWidth, canvasHeight);
    }
    
    renderScaleBar(ctx, canvasWidth, canvasHeight) {
        const barWidth = 100;
        const barHeight = 6;
        const x = canvasWidth - barWidth - 20;
        const y = canvasHeight - 30;
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(x, y, barWidth, barHeight);
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('100 μm', x + barWidth / 2, y - 5);
    }
}

class ScoreSystem {
    constructor() {
        this.score = 0;
        this.efficiencyScore = 0;
        this.safetyScore = 0;
        this.maxScore = 10000;
    }
    
    reset() {
        this.score = 0;
        this.efficiencyScore = 0;
        this.safetyScore = 0;
    }
    
    calculate(time, capacity, shortCircuitRisk, current, concentration) {
        const efficiencyWeight = 0.6;
        const safetyWeight = 0.4;
        
        const currentFactor = current / 100;
        const concFactor = concentration / 100;
        this.efficiencyScore = capacity * 10 * (1 + currentFactor * 0.5);
        
        const riskPenalty = Math.pow(shortCircuitRisk / 100, 2) * 5000;
        this.safetyScore = Math.max(0, 2000 - riskPenalty);
        
        const balanceBonus = (1 - Math.abs(currentFactor - concFactor)) * 500;
        
        this.score = Math.floor(
            this.efficiencyScore * efficiencyWeight +
            this.safetyScore * safetyWeight +
            balanceBonus
        );
        
        return this.score;
    }
    
    getFinalScore(isShortCircuited) {
        if (isShortCircuited) {
            return Math.floor(this.score * 0.3);
        }
        return this.score;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = PhaseFieldSimulation;
}
