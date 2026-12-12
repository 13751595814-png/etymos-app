@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================
echo   Etymos 本地预览与后端一键启动
echo   前端预览: http://127.0.0.1:8081
echo   伴随后端: http://127.0.0.1:8787
echo ==========================================
start "" http://127.0.0.1:8081
node -e "const http=require('http'),fs=require('fs'),path=require('path'),{spawn}=require('child_process');const root=process.cwd();const backend=spawn(process.execPath,[path.join(root,'backend/dist/backend/src/server.js')],{cwd:root,stdio:'inherit'});const distDir=path.join(root,'mobile/dist');const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml'};const server=http.createServer((req,res)=>{const u=(req.url||'/').split('?')[0];let f=path.join(distDir,u==='/'?'index.html':u);if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(distDir,'index.html');res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);});server.listen(8081,'127.0.0.1',()=>console.log('Preview running at http://127.0.0.1:8081'));process.on('SIGINT',()=>{backend.kill();server.close();process.exit(0);});"
