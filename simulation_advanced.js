class AdaptiveGridCell {
    constructor(x, y, size, level = 0) {
        this.x = x;
        this.y = y;
        this.size = size;
        this.level = level;
        this.phase = 0;
        this.concentration = 0.5;
        this.potential = 0;
        this.children = null;
        this.needsRefinement = false;
    }
    
    refine() {
        if (this.children) return this.children;
        const halfSize = this.size / 2;
        const newLevel = this.level + 1;
        this.children = [
            new AdaptiveGridCell(this.x, this.y, halfSize, newLevel),
            new AdaptiveGridCell(this.x + halfSize, this.y, halfSize, newLevel),
            new AdaptiveGridCell(this.x, this.y + halfSize, halfSize, newLevel),
            new AdaptiveGridCell(this.x + halfSize, this.y + halfSize, halfSize, newLevel)
        ];
        return this.children;
    }
    
    coarsen() {
        this.children = null;
    }
    
    getLeafCells(result = []) {
        if (!this.children) {
            result.push(this);
        } else {
            for (const child of this.children) {
                child.getLeafCells(result);
            }
        }
        return result;
    }
    
    interpolatePhase(x, y) {
        if (!this.children) return this.phase;
        const halfSize = this.size / 2;
        const idx = (x >= this.x + halfSize ? 1 : 0) + (y >= this.y + halfSize ? 2 : 0);
        return this.children[idx].interpolatePhase(x, y);
    }
    
    interpolateConcentration(x, y) {
        if (!this.children) return this.concentration;
        const halfSize = this.size / 2;
        const idx = (x >= this.x + halfSize ? 1 : 0) + (y >= this.y + halfSize ? 2 : 0);
        return this.children[idx].interpolateConcentration(x, y);
    }
}

class ElectrochemicalKinetics {
    constructor() {
        this.exchangeCurrentDensity = 0.1;
        this.alphaA = 0.5;
        this.alphaC = 0.5;
        this.F = 96485;
        this.R = 8.314;
        this.T = 298;
        this.z = 2;
    }
    
    butlerVolmer(overpotential) {
        const factor = this.z * this.F / (this.R * this.T);
        const anodicTerm = Math.exp(this.alphaA * factor * overpotential);
        const cathodicTerm = Math.exp(-this.alphaC * factor * overpotential);
        return this.exchangeCurrentDensity * (anodicTerm - cathodicTerm);
    }
    
    calculateReactionRate(overpotential, concentration) {
        const bvRate = this.butlerVolmer(overpotential);
        const concFactor = concentration / (1 + concentration);
        return bvRate * concFactor;
    }
    
    calculateOverpotential(equilibriumPotential, appliedPotential, concentration) {
        const nernstTerm = (this.R * this.T / (this.z * this.F)) * Math.log(Math.max(0.01, concentration));
        return appliedPotential - equilibriumPotential - nernstTerm;
    }
}

class CoupledPhaseFieldSimulation {
    constructor(width, height) {
        this.width = width;
        this.height = height;
        this.baseGridSize = 6;
        this.maxRefinementLevel = 2;
        
        this.gridSize = 4;
        this.nx = Math.floor(width / this.gridSize);
        this.ny = Math.floor(height / this.gridSize);
        
        this.phase = [];
        this.concentration = [];
        this.potential = [];
        this.overpotential = [];
        this.reactionRate = [];
        
        this.interfaceEnergy = 0.15;
        this.gradientEnergy = 1.0;
        this.mobilityBase = 3.0;
        this.diffusionCoeff = 0.5;
        
        this.chargeCurrent = 50;
        this.zincateConcentration = 50;
        this.appliedPotential = 0.5;
        this.time = 0;
        this.dt = 0.02;
        this.maxHeight = 0;
        
        this.electrodeY = Math.floor(this.ny * 0.8);
        this.cathodeY = Math.floor(this.ny * 0.1);
        
        this.kinetics = new ElectrochemicalKinetics();
        this.equilibriumPotential = 0.1;
        
        this.refinementThreshold = 0.3;
        this.coarseningThreshold = 0.1;
        
        this.initGrids();
        this.baseInterfaceY = this.findInitialInterface();
    }
    
    initGrids() {
        for (let i = 0; i < this.nx; i++) {
            this.phase[i] = new Float64Array(this.ny);
            this.concentration[i] = new Float64Array(this.ny);
            this.potential[i] = new Float64Array(this.ny);
            this.overpotential[i] = new Float64Array(this.ny);
            this.reactionRate[i] = new Float64Array(this.ny);
            
            for (let j = 0; j < this.ny; j++) {
                if (j >= this.electrodeY) {
                    this.phase[i][j] = 1.0;
                } else {
                    this.phase[i][j] = 0.0;
                }
                this.concentration[i][j] = this.zincateConcentration / 100;
                this.potential[i][j] = 0;
            }
        }
        
        for (let i = 0; i < this.nx; i++) {
            for (let j = this.electrodeY - 3; j <= this.electrodeY + 3; j++) {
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
    
    gradient(grid, i, j) {
        const ip = (i + 1) % this.nx;
        const im = (i - 1 + this.nx) % this.nx;
        const jp = Math.min(j + 1, this.ny - 1);
        const jm = Math.max(j - 1, 0);
        
        const gx = (grid[ip][j] - grid[im][j]) / (2 * this.gridSize);
        const gy = (grid[i][jp] - grid[i][jm]) / (2 * this.gridSize);
        
        return { x: gx, y: gy, mag: Math.sqrt(gx * gx + gy * gy) };
    }
    
    doubleWellDerivative(phi) {
        return 2 * phi * (1 - phi) * (1 - 2 * phi);
    }
    
    interpolationFunction(phi) {
        return phi * phi * (3 - 2 * phi);
    }
    
    isInterfaceCell(i, j) {
        const phi = this.phase[i][j];
        return phi > 0.05 && phi < 0.95;
    }
    
    isTipRegion(i, j) {
        if (!this.isInterfaceCell(i, j)) return false;
        
        let maxPhaseUp = 0;
        const searchRange = 3;
        for (let dj = 1; dj <= searchRange; dj++) {
            const jSearch = j - dj;
            if (jSearch < 0) break;
            maxPhaseUp = Math.max(maxPhaseUp, this.phase[i][jSearch]);
        }
        
        let phaseBelow = 0;
        const jp = Math.min(j + 1, this.ny - 1);
        phaseBelow = this.phase[i][jp];
        
        if (phaseBelow > 0.4 && maxPhaseUp < 0.3) {
            return true;
        }
        
        const ip = (i + 1) % this.nx;
        const im = (i - 1 + this.nx) % this.nx;
        const avgSide = (this.phase[ip][j] + this.phase[im][j]) / 2;
        const isProtruding = this.phase[i][j] > avgSide + 0.1;
        
        return isProtruding;
    }
    
    calculateLocalOverpotential(i, j) {
        const conc = this.concentration[i][j];
        const currentDensity = this.chargeCurrent / 100;
        const activationOverpotential = (this.kinetics.R * this.kinetics.T / 
            (this.kinetics.alphaC * this.kinetics.z * this.kinetics.F)) * 
            Math.log(currentDensity / this.kinetics.exchangeCurrentDensity + 1);
        
        const concGrad = this.gradient(this.concentration, i, j);
        const concentrationOverpotential = -0.05 * concGrad.mag;
        
        return activationOverpotential + concentrationOverpotential;
    }
    
    calculateLocalGrowthRate(i, j) {
        if (!this.isInterfaceCell(i, j)) return 0;
        
        const conc = this.concentration[i][j];
        const concGrad = this.gradient(this.concentration, i, j);
        
        const overpotential = this.calculateLocalOverpotential(i, j);
        this.overpotential[i][j] = overpotential;
        
        const kFactor = this.kinetics.calculateReactionRate(overpotential, conc);
        const gradFactor = 1 + 2 * concGrad.mag;
        
        const phaseGrad = this.gradient(this.phase, i, j);
        const curvature = this.laplacian(this.phase, i, j) / (phaseGrad.mag + 1e-6);
        const capillarityEffect = this.interfaceEnergy * curvature;
        
        const drivingForce = (conc - 0.3) * 3 - capillarityEffect * 0.1;
        
        this.reactionRate[i][j] = kFactor * gradFactor;
        
        return drivingForce * this.interpolationFunction(this.phase[i][j]);
    }
    
    step() {
        const currentFactor = Math.min(this.chargeCurrent / 50, 3);
        const concFactor = Math.max(0.01, this.zincateConcentration / 50);
        
        const newPhase = [];
        const newConc = [];
        
        const MAX_PHASE_CHANGE = 0.03;
        const MAX_CONC_CHANGE = 0.05;
        
        for (let i = 0; i < this.nx; i++) {
            newPhase[i] = new Float64Array(this.ny);
            newConc[i] = new Float64Array(this.ny);
            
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
                    newConc[i][j] = Math.min(1.5, c + 0.003 * concFactor);
                    continue;
                }
                
                const lapPhi = this.laplacian(this.phase, i, j);
                const lapC = this.laplacian(this.concentration, i, j);
                
                const localGrowth = this.calculateLocalGrowthRate(i, j);
                
                const interfaceTerm = this.interfaceEnergy * lapPhi - 
                    (this.interfaceEnergy / Math.PI) * this.doubleWellDerivative(phi);
                
                const effectiveMobility = this.mobilityBase * currentFactor * concFactor;
                
                const noise = (Math.random() - 0.5) * 0.01 * Math.sqrt(currentFactor) * 
                    Math.exp(-2 * Math.max(0, 0.2 - concFactor));
                
                let dphidt = effectiveMobility * (interfaceTerm + localGrowth + noise);
                
                const effectiveDiffusion = this.diffusionCoeff * Math.sqrt(concFactor);
                const dcdt = effectiveDiffusion * lapC - 
                    dphidt * this.interpolationFunction(phi) * 0.4;
                
                let deltaPhi = dphidt * this.dt;
                deltaPhi = Math.max(-MAX_PHASE_CHANGE, Math.min(MAX_PHASE_CHANGE, deltaPhi));
                
                let deltaC = dcdt * this.dt;
                deltaC = Math.max(-MAX_CONC_CHANGE, Math.min(MAX_CONC_CHANGE, deltaC));
                
                newPhase[i][j] = Math.max(0, Math.min(1, phi + deltaPhi));
                newConc[i][j] = Math.max(0.02, Math.min(1.5, c + deltaC));
            }
        }
        
        if (currentFactor > 1.5) {
            this.applySmoothing(newPhase, 1);
        }
        
        this.phase = newPhase;
        this.concentration = newConc;
        
        this.time += this.dt;
        this.updateMaxHeight();
    }
    
    applySmoothing(grid, iterations) {
        for (let iter = 0; iter < iterations; iter++) {
            const temp = JSON.parse(JSON.stringify(grid));
            for (let i = 0; i < this.nx; i++) {
                for (let j = 0; j < this.ny; j++) {
                    if (temp[i][j] > 0.05 && temp[i][j] < 0.95) {
                        const ip = (i + 1) % this.nx;
                        const im = (i - 1 + this.nx) % this.nx;
                        const jp = Math.min(j + 1, this.ny - 1);
                        const jm = Math.max(j - 1, 0);
                        
                        const avg = (temp[ip][j] + temp[im][j] + temp[i][jp] + temp[i][jm]) / 4;
                        grid[i][j] = temp[i][j] * 0.85 + avg * 0.15;
                    }
                }
            }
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
        const currentHeight = Math.max(0, (baseY - minY) * this.gridSize);
        this.maxHeight = Math.max(this.maxHeight, currentHeight);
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
        return 0.4 * currentFactor * concFactor;
    }
    
    getAverageOverpotential() {
        let sum = 0;
        let count = 0;
        for (let i = 0; i < this.nx; i++) {
            for (let j = 0; j < this.ny; j++) {
                if (this.isInterfaceCell(i, j)) {
                    sum += this.overpotential[i][j];
                    count++;
                }
            }
        }
        return count > 0 ? (sum / count) * 1000 : 50;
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
                            if (i < this.nx && j < this.ny && this.phase[i][j] > 0.4) {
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
                if (this.phase[i][j] > 0.2 && this.phase[i][j] < 0.8) {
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
                if (!visited.has(key) && this.phase[i][j] > 0.35) {
                    const size = this.countBranchSize(i, j, visited);
                    if (size > 4 && size !== Infinity) {
                        branchCount++;
                    }
                }
            }
        }
        
        return branchCount;
    }
    
    countBranchSize(startI, startJ, visited) {
        const stack = [[startI, startJ]];
        const localVisited = new Set();
        let count = 0;
        
        while (stack.length > 0) {
            const [i, j] = stack.pop();
            const key = `${i},${j}`;
            
            if (localVisited.has(key) || i < 0 || i >= this.nx || j < 0 || j >= this.ny) continue;
            if (this.phase[i][j] <= 0.3) continue;
            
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
    
    calculateTipCount() {
        let tipCount = 0;
        for (let i = 0; i < this.nx; i++) {
            for (let j = this.cathodeY; j < this.electrodeY; j++) {
                if (this.phase[i][j] > 0.4) {
                    const jm = Math.max(j - 1, 0);
                    if (this.phase[i][jm] < 0.2) {
                        let isTip = true;
                        const range = 3;
                        for (let di = -range; di <= range && isTip; di++) {
                            const ni = (i + di + this.nx) % this.nx;
                            if (ni !== i && this.phase[ni][j] > 0.3) {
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
            parameters: {
                current: this.chargeCurrent,
                concentration: this.zincateConcentration,
                potential: this.appliedPotential,
                time: this.time.toFixed(2)
            },
            gridInfo: {
                nx: this.nx,
                ny: this.ny,
                gridSize: this.gridSize,
                electrodeY: this.electrodeY,
                cathodeY: this.cathodeY
            },
            kinetics: {
                exchangeCurrentDensity: this.kinetics.exchangeCurrentDensity,
                alphaA: this.kinetics.alphaA,
                alphaC: this.kinetics.alphaC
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
                    const rate = Math.abs(this.reactionRate[i][j]) * 10;
                    
                    if (j >= this.electrodeY) {
                        data[idx] = 160;
                        data[idx + 1] = 160;
                        data[idx + 2] = 170;
                    } else if (j <= this.cathodeY) {
                        data[idx] = 255;
                        data[idx + 1] = 179;
                        data[idx + 2] = 71;
                    } else if (phi > 0.05) {
                        const intensity = Math.min(1, phi * 1.2);
                        const r = Math.floor(50 * intensity + 100 * (1 - intensity));
                        const g = Math.floor(120 * intensity + 200 * (1 - intensity));
                        const b = Math.floor(200 * intensity + 220 * (1 - intensity));
                        
                        data[idx] = Math.min(255, r + Math.floor(rate * 30));
                        data[idx + 1] = g;
                        data[idx + 2] = b;
                    } else {
                        const concIntensity = Math.min(1, c / 1.2);
                        data[idx] = Math.floor(158 - concIntensity * 50);
                        data[idx + 1] = Math.floor(220 - concIntensity * 20);
                        data[idx + 2] = Math.floor(198 - concIntensity * 40);
                    }
                    
                    if (phi > 0.2 && phi < 0.8) {
                        data[idx] = Math.floor(data[idx] * 0.85);
                        data[idx + 1] = Math.floor(data[idx + 1] * 0.95);
                        data[idx + 2] = Math.min(255, Math.floor(data[idx + 2] * 1.15));
                    }
                }
                
                data[idx + 3] = 255;
            }
        }
        
        ctx.putImageData(imageData, 0, 0);
        
        ctx.strokeStyle = 'rgba(0, 80, 120, 0.6)';
        ctx.lineWidth = 1.5;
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

if (typeof module !== 'undefined' && module.exports) {
    module.exports = CoupledPhaseFieldSimulation;
}
