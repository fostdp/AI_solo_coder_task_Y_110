class DendriteGame {
    constructor() {
        this.canvas = document.getElementById('simulationCanvas');
        this.simulation = new PhaseFieldSimulation(this.canvas.width, this.canvas.height);
        this.scoreSystem = new ScoreSystem();
        
        this.webglRenderer = null;
        this.useWebGL = false;
        this.initWebGL();
        
        this.isRunning = false;
        this.isPaused = false;
        this.animationId = null;
        this.simulationSpeed = 1;
        this.history = [];
        
        this.initElements();
        this.initEventListeners();
        this.loadHistory();
        this.render();
    }
    
    initWebGL() {
        try {
            this.webglRenderer = new WebGLPhaseFieldRenderer(this.canvas);
            this.useWebGL = this.webglRenderer.isWebGLAvailable();
            
            if (this.useWebGL) {
                console.log('WebGL加速已启用');
            } else {
                console.log('WebGL不可用，使用Canvas 2D渲染');
                this.ctx = this.canvas.getContext('2d');
            }
        } catch (e) {
            console.warn('WebGL初始化失败，使用Canvas 2D:', e);
            this.ctx = this.canvas.getContext('2d');
            this.useWebGL = false;
        }
    }
    
    initElements() {
        this.currentSlider = document.getElementById('currentSlider');
        this.currentValue = document.getElementById('currentValue');
        this.concentrationSlider = document.getElementById('concentrationSlider');
        this.concentrationValue = document.getElementById('concentrationValue');
        this.speedSlider = document.getElementById('speedSlider');
        this.speedValue = document.getElementById('speedValue');
        
        this.startBtn = document.getElementById('startBtn');
        this.pauseBtn = document.getElementById('pauseBtn');
        this.resetBtn = document.getElementById('resetBtn');
        this.saveRecordBtn = document.getElementById('saveRecordBtn');
        this.restartBtn = document.getElementById('restartBtn');
        
        this.chargeTimeEl = document.getElementById('chargeTime');
        this.chargeCapacityEl = document.getElementById('chargeCapacity');
        this.shortCircuitRiskEl = document.getElementById('shortCircuitRisk');
        this.currentScoreEl = document.getElementById('currentScore');
        
        this.growthRateEl = document.getElementById('growthRate');
        this.overpotentialEl = document.getElementById('overpotential');
        this.avgConcentrationEl = document.getElementById('avgConcentration');
        this.dendriteHeightEl = document.getElementById('dendriteHeight');
        
        this.gameOverModal = document.getElementById('gameOverModal');
        this.modalTitle = document.getElementById('modalTitle');
        this.modalMessage = document.getElementById('modalMessage');
        this.finalTimeEl = document.getElementById('finalTime');
        this.finalCapacityEl = document.getElementById('finalCapacity');
        this.finalScoreEl = document.getElementById('finalScore');
        
        this.historyList = document.getElementById('historyList');
    }
    
    initEventListeners() {
        this.currentSlider.addEventListener('input', (e) => {
            this.currentValue.textContent = e.target.value;
            this.simulation.chargeCurrent = parseFloat(e.target.value);
        });
        
        this.concentrationSlider.addEventListener('input', (e) => {
            this.concentrationValue.textContent = e.target.value;
            this.simulation.zincateConcentration = parseFloat(e.target.value);
        });
        
        this.speedSlider.addEventListener('input', (e) => {
            this.speedValue.textContent = e.target.value;
            this.simulationSpeed = parseFloat(e.target.value);
        });
        
        this.startBtn.addEventListener('click', () => this.start());
        this.pauseBtn.addEventListener('click', () => this.togglePause());
        this.resetBtn.addEventListener('click', () => this.reset());
        this.saveRecordBtn.addEventListener('click', () => this.saveRecord());
        this.restartBtn.addEventListener('click', () => {
            this.hideGameOverModal();
            this.reset();
        });
    }
    
    start() {
        if (this.isRunning && !this.isPaused) return;
        
        this.isRunning = true;
        this.isPaused = false;
        
        this.startBtn.disabled = true;
        this.pauseBtn.disabled = false;
        this.pauseBtn.textContent = '暂停';
        
        this.animate();
    }
    
    togglePause() {
        if (!this.isRunning) return;
        
        this.isPaused = !this.isPaused;
        
        if (this.isPaused) {
            this.pauseBtn.textContent = '继续';
            cancelAnimationFrame(this.animationId);
        } else {
            this.pauseBtn.textContent = '暂停';
            this.animate();
        }
    }
    
    reset() {
        this.isRunning = false;
        this.isPaused = false;
        
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }
        
        this.simulation.reset();
        this.scoreSystem.reset();
        
        this.startBtn.disabled = false;
        this.pauseBtn.disabled = true;
        this.pauseBtn.textContent = '暂停';
        
        this.updateUI();
        this.render();
    }
    
    animate() {
        if (!this.isRunning || this.isPaused) return;
        
        const steps = Math.ceil(this.simulationSpeed);
        for (let i = 0; i < steps; i++) {
            this.simulation.step();
            
            if (this.simulation.isShortCircuited()) {
                this.gameOver(true);
                return;
            }
        }
        
        this.updateUI();
        this.render();
        
        this.animationId = requestAnimationFrame(() => this.animate());
    }
    
    render() {
        if (this.useWebGL && this.webglRenderer) {
            this.webglRenderer.render(this.simulation);
        } else if (this.ctx) {
            this.simulation.render(this.ctx, this.canvas.width, this.canvas.height);
        }
    }
    
    updateUI() {
        const time = this.simulation.time;
        const capacity = this.simulation.getChargeCapacity();
        const risk = this.simulation.getShortCircuitRisk();
        const current = this.simulation.chargeCurrent;
        const concentration = this.simulation.zincateConcentration;
        
        const score = this.scoreSystem.calculate(time, capacity, risk, current, concentration);
        
        this.chargeTimeEl.textContent = time.toFixed(1) + ' s';
        this.chargeCapacityEl.textContent = capacity.toFixed(1) + ' mAh';
        this.currentScoreEl.textContent = score;
        
        this.shortCircuitRiskEl.textContent = Math.round(risk) + '%';
        this.shortCircuitRiskEl.className = 'status-value';
        if (risk < 30) {
            this.shortCircuitRiskEl.classList.add('risk-low');
        } else if (risk < 70) {
            this.shortCircuitRiskEl.classList.add('risk-medium');
        } else {
            this.shortCircuitRiskEl.classList.add('risk-high');
        }
        
        this.growthRateEl.textContent = this.simulation.getGrowthRate().toFixed(2) + ' μm/s';
        this.overpotentialEl.textContent = this.simulation.getOverpotential().toFixed(1) + ' mV';
        this.avgConcentrationEl.textContent = this.simulation.getAverageConcentration().toFixed(1) + ' mol/m³';
        this.dendriteHeightEl.textContent = Math.round(this.simulation.maxHeight) + ' μm';
    }
    
    gameOver(isShortCircuited) {
        this.isRunning = false;
        this.isPaused = false;
        
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }
        
        const finalScore = this.scoreSystem.getFinalScore(isShortCircuited);
        
        if (isShortCircuited) {
            this.modalTitle.textContent = '⚠️ 短路发生！';
            this.modalMessage.textContent = '锌枝晶触及空气阴极，电池短路！尝试降低电流或调整浓度来控制枝晶生长。';
        } else {
            this.modalTitle.textContent = '🎉 充电完成！';
            this.modalMessage.textContent = '恭喜！你成功完成了充电而没有发生短路。';
        }
        
        this.finalTimeEl.textContent = this.simulation.time.toFixed(1) + ' s';
        this.finalCapacityEl.textContent = this.simulation.getChargeCapacity().toFixed(1) + ' mAh';
        this.finalScoreEl.textContent = finalScore;
        
        this.showGameOverModal();
        
        this.autoSaveRecord(finalScore, isShortCircuited);
    }
    
    showGameOverModal() {
        this.gameOverModal.classList.remove('hidden');
    }
    
    hideGameOverModal() {
        this.gameOverModal.classList.add('hidden');
    }
    
    saveRecord() {
        const morphologyRecord = this.simulation.getCompleteMorphologyRecord();
        const record = {
            id: Date.now(),
            date: new Date().toLocaleString(),
            time: this.simulation.time.toFixed(1),
            capacity: this.simulation.getChargeCapacity().toFixed(1),
            score: this.scoreSystem.score,
            current: this.simulation.chargeCurrent,
            concentration: this.simulation.zincateConcentration,
            maxHeight: Math.round(this.simulation.maxHeight),
            risk: Math.round(this.simulation.getShortCircuitRisk()),
            isShortCircuited: false,
            morphology: morphologyRecord.phaseField,
            morphologyFeatures: morphologyRecord.features,
            timeSeries: morphologyRecord.timeSeries,
            gridInfo: morphologyRecord.gridInfo
        };
        
        this.history.unshift(record);
        if (this.history.length > 10) {
            this.history.pop();
        }
        
        this.saveHistoryToStorage();
        this.updateHistoryList();
        
        this.sendToBackend(record);
    }
    
    autoSaveRecord(score, isShortCircuited) {
        const morphologyRecord = this.simulation.getCompleteMorphologyRecord();
        const record = {
            id: Date.now(),
            date: new Date().toLocaleString(),
            time: this.simulation.time.toFixed(1),
            capacity: this.simulation.getChargeCapacity().toFixed(1),
            score: score,
            current: this.simulation.chargeCurrent,
            concentration: this.simulation.zincateConcentration,
            maxHeight: Math.round(this.simulation.maxHeight),
            risk: Math.round(this.simulation.getShortCircuitRisk()),
            isShortCircuited: isShortCircuited,
            morphology: morphologyRecord.phaseField,
            morphologyFeatures: morphologyRecord.features,
            timeSeries: morphologyRecord.timeSeries,
            gridInfo: morphologyRecord.gridInfo
        };
        
        this.history.unshift(record);
        if (this.history.length > 10) {
            this.history.pop();
        }
        
        this.saveHistoryToStorage();
        this.updateHistoryList();
        
        this.sendToBackend(record);
    }
    
    saveHistoryToStorage() {
        try {
            localStorage.setItem('dendriteGameHistory', JSON.stringify(this.history));
        } catch (e) {
            console.warn('无法保存到本地存储:', e);
        }
    }
    
    loadHistory() {
        try {
            const saved = localStorage.getItem('dendriteGameHistory');
            if (saved) {
                this.history = JSON.parse(saved);
                this.updateHistoryList();
            }
        } catch (e) {
            console.warn('无法从本地存储加载:', e);
        }
    }
    
    updateHistoryList() {
        if (this.history.length === 0) {
            this.historyList.innerHTML = '<p class="empty-history">暂无记录</p>';
            return;
        }
        
        this.historyList.innerHTML = this.history.map(record => `
            <div class="history-item">
                <div>
                    <span class="history-score">${record.score}分</span>
                    ${record.isShortCircuited ? '<span style="color:#e74c3c;">(短路)</span>' : ''}
                </div>
                <div style="font-size:11px;color:#666;margin-top:5px;">
                    ${record.time}s | ${record.capacity}mAh | ${record.current}mA/cm²
                </div>
                ${record.morphologyFeatures ? `
                <div style="font-size:10px;color:#3498db;margin-top:3px;">
                    分形维数: ${record.morphologyFeatures.fractalDimension} | 分支数: ${record.morphologyFeatures.branchCount}
                </div>
                ` : ''}
                <div class="history-date">${record.date}</div>
            </div>
        `).join('');
    }
    
    async sendToBackend(record) {
        try {
            const response = await fetch('/api/records', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(record)
            });
            
            if (!response.ok) {
                console.log('后端服务未运行，记录已保存在本地');
            }
        } catch (e) {
            console.log('后端服务未运行，记录已保存在本地');
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new DendriteGame();
});
