const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(__dirname));

const DATA_DIR = path.join(__dirname, 'data');
const RECORDS_FILE = path.join(DATA_DIR, 'records.json');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

if (!fs.existsSync(RECORDS_FILE)) {
    fs.writeFileSync(RECORDS_FILE, JSON.stringify([]));
}

function readRecords() {
    try {
        const data = fs.readFileSync(RECORDS_FILE, 'utf8');
        return JSON.parse(data);
    } catch (e) {
        console.error('读取记录失败:', e);
        return [];
    }
}

function writeRecords(records) {
    try {
        fs.writeFileSync(RECORDS_FILE, JSON.stringify(records, null, 2));
        return true;
    } catch (e) {
        console.error('写入记录失败:', e);
        return false;
    }
}

app.get('/api/records', (req, res) => {
    const records = readRecords();
    const limit = parseInt(req.query.limit) || 50;
    const page = parseInt(req.query.page) || 1;
    const start = (page - 1) * limit;
    const end = start + limit;
    
    res.json({
        success: true,
        total: records.length,
        page: page,
        limit: limit,
        data: records.slice(start, end)
    });
});

app.post('/api/records', (req, res) => {
    try {
        const record = {
            ...req.body,
            id: Date.now(),
            createdAt: new Date().toISOString(),
            serverTime: new Date().toLocaleString('zh-CN')
        };
        
        const records = readRecords();
        records.unshift(record);
        
        if (records.length > 1000) {
            records.splice(1000);
        }
        
        writeRecords(records);
        
        res.json({
            success: true,
            message: '记录保存成功',
            id: record.id
        });
    } catch (e) {
        console.error('保存记录失败:', e);
        res.status(500).json({
            success: false,
            message: '保存记录失败: ' + e.message
        });
    }
});

app.get('/api/records/stats', (req, res) => {
    const records = readRecords();
    
    const totalGames = records.length;
    const shortCircuitedGames = records.filter(r => r.isShortCircuited).length;
    const safeGames = totalGames - shortCircuitedGames;
    const avgScore = totalGames > 0 
        ? records.reduce((sum, r) => sum + (r.score || 0), 0) / totalGames 
        : 0;
    const maxScore = totalGames > 0 
        ? Math.max(...records.map(r => r.score || 0)) 
        : 0;
    const avgTime = totalGames > 0
        ? records.reduce((sum, r) => sum + parseFloat(r.time || 0), 0) / totalGames
        : 0;
    
    let bestParams = null;
    if (safeGames > 0) {
        const safeRecords = records.filter(r => !r.isShortCircuited);
        const sorted = safeRecords.sort((a, b) => (b.score || 0) - (a.score || 0));
        if (sorted.length > 0) {
            bestParams = {
                current: sorted[0].current,
                concentration: sorted[0].concentration,
                score: sorted[0].score
            };
        }
    }
    
    res.json({
        success: true,
        stats: {
            totalGames,
            shortCircuitedGames,
            safeGames,
            shortCircuitRate: totalGames > 0 ? (shortCircuitedGames / totalGames * 100).toFixed(1) + '%' : '0%',
            avgScore: avgScore.toFixed(1),
            maxScore,
            avgTime: avgTime.toFixed(1) + 's',
            bestParams
        }
    });
});

app.get('/api/records/:id', (req, res) => {
    const records = readRecords();
    const record = records.find(r => r.id == req.params.id);
    
    if (record) {
        res.json({
            success: true,
            data: record
        });
    } else {
        res.status(404).json({
            success: false,
            message: '记录不存在'
        });
    }
});

app.delete('/api/records/:id', (req, res) => {
    let records = readRecords();
    const initialLength = records.length;
    records = records.filter(r => r.id != req.params.id);
    
    if (records.length < initialLength) {
        writeRecords(records);
        res.json({
            success: true,
            message: '记录已删除'
        });
    } else {
        res.status(404).json({
            success: false,
            message: '记录不存在'
        });
    }
});

app.delete('/api/records', (req, res) => {
    writeRecords([]);
    res.json({
        success: true,
        message: '所有记录已清空'
    });
});

app.get('/api/export', (req, res) => {
    const records = readRecords();
    const format = req.query.format || 'json';
    
    if (format === 'csv') {
        const headers = ['id', 'date', 'time', 'capacity', 'score', 'current', 'concentration', 'maxHeight', 'risk', 'isShortCircuited', 'createdAt'];
        const csvContent = [
            headers.join(','),
            ...records.map(r => headers.map(h => `"${r[h] || ''}"`).join(','))
        ].join('\n');
        
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="dendrite_records.csv"');
        res.send('\uFEFF' + csvContent);
    } else {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', 'attachment; filename="dendrite_records.json"');
        res.json(records);
    }
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   🔋 锌空气电池锌枝晶模拟 - 后端服务已启动               ║
║                                                           ║
║   服务地址: http://localhost:${PORT}                       ║
║                                                           ║
║   API接口:                                                ║
║     GET    /api/records          - 获取记录列表           ║
║     POST   /api/records          - 保存新记录             ║
║     GET    /api/records/stats    - 获取统计数据           ║
║     GET    /api/records/:id      - 获取单条记录           ║
║     DELETE /api/records/:id      - 删除单条记录           ║
║     GET    /api/export           - 导出数据               ║
║                                                           ║
║   数据文件: ${RECORDS_FILE}
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
    `);
});
