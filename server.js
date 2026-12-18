const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = 3000;
const WS_PORT = 3001;

// 1. Khởi tạo WebSocket Server để giao tiếp thời gian thực với trình duyệt
const wss = new WebSocketServer({ port: WS_PORT });
let clients = [];

wss.on('connection', (ws) => {
    clients.push(ws);
    ws.on('close', () => clients = clients.filter(c => c !== ws));
});

// Đoạn mã JS chèn vào HTML để tự động kết nối và reload trang khi nhận tín hiệu
const RELOAD_SCRIPT = `
<script>
    const ws = new WebSocket('ws://localhost:${WS_PORT}');
    ws.onmessage = (event) => {
        if (event.data === 'reload') {
            console.log('🔄 File thay đổi! Đang reload...');
            window.location.reload();
        }
    };
</script>
`;

// 2. Khởi tạo HTTP Server để phục vụ file (HTML, CSS, JS)
const server = http.createServer((req, res) => {
    let filePath = path.join(process.cwd(), req.url === '/' ? 'index.html' : req.url);
    const ext = path.extname(filePath);
    
    // Bản đồ Content-Type cơ bản
    const contentTypes = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
    
    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('404 Not Found');
            return;
        }

        res.writeHead(200, { 'Content-Type': contentTypes[ext] || 'text/plain' });

        // Nếu là file HTML, tự động chèn script lắng nghe sự kiện reload vào trước </body>
        if (ext === '.html' || req.url === '/') {
            let html = data.toString();
            html = html.includes('</body>') ? html.replace('</body>', `${RELOAD_SCRIPT}</body>`) : html + RELOAD_SCRIPT;
            res.end(html);
        } else {
            res.end(data);
        }
    });
});

// 3. Lắng nghe thay đổi file trong thư mục hiện tại (Hot Reload)
fs.watch(__dirname, { recursive: true }, (eventType, filename) => {
    // Bỏ qua nếu thay đổi chính file server hoặc node_modules
    if (filename === 'server.js' || filename.includes('node_modules')) return;
    
    console.log(`🔄 Phát hiện thay đổi tại: ${filename}. Đang báo reload...`);
    // Gửi tín hiệu reload tới tất cả các tab trình duyệt đang mở dự án này
    clients.forEach(client => client.send('reload'));
});

server.listen(PORT, () => {
    console.log(`🚀 Live Server đang chạy cực mượt tại: http://localhost:${PORT}`);
});
