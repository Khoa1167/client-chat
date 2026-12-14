// Isolated UI acceptance checks: real React pages, in-memory API fixtures, no database/storage writes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

const USER = { _id: '100000000000000000000001', username: 'qa-user', nickname: 'Người kiểm thử', avatar: '', role: 'admin' };
const FRIEND = { _id: '100000000000000000000002', username: 'qa-friend', nickname: 'Bạn kiểm thử', avatar: '' };
let sequence = 50;
const nextId = () => (sequence++).toString(16).padStart(24, '0');
const makePost = (author, content, audience = 'friends') => ({ _id: nextId(), author, content, audience, createdAt: new Date().toISOString(), media: [], reactions: {}, reaction: null, commentCount: 0, shareCount: 0, version: 0, saved: false, hidden: false, originalId: null, original: null });
const posts = [makePost(FRIEND, 'Một buổi chiều bình yên. Chia sẻ những khoảnh khắc cùng bạn bè.', 'public'), makePost(USER, 'Bài viết kiểm thử của tôi: chữ, bình luận và quyền xem.')];
const comments = [], reports = [], media = new Map();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+afoQAAAAASUVORK5CYII=', 'base64');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const folder = await mkdtemp(path.join(os.tmpdir(), 'posts-ui-'));
await mkdir(path.join(folder, 'screenshots'));
const html = '<!doctype html><html lang="vi"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__posts_qa.jsx"></script></body></html>';
const entry = `import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter, Routes, Route} from 'react-router-dom';
import {ThemeProvider} from '/src/context/ThemeContext.jsx';
import PostsPage from '/src/pages/PostsPage.jsx';
import AdminPage from '/src/pages/AdminPage.jsx';
import ToastContainer from '/src/components/common/ToastContainer.jsx';
import '/src/index.css';
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider,null,React.createElement(ToastContainer),React.createElement(BrowserRouter,null,React.createElement(Routes,null,...['/posts','/posts/:id','/posts/user/:author'].map(p=>React.createElement(Route,{key:p,path:p,element:React.createElement(PostsPage)})),React.createElement(Route,{path:'/admin',element:React.createElement(AdminPage)})))));
`;

const fixturePlugin = {
  name: 'posts-ui-fixtures', enforce: 'pre',
  resolveId(id) { if (id === '/__posts_qa.jsx') return id; },
  load(id) { if (id === '/__posts_qa.jsx') return entry; },
  transform(_code, id) {
    if (id.replaceAll('\\', '/').endsWith('/src/context/AuthContext.jsx')) return `export const useAuth=()=>({user:${JSON.stringify(USER)},logout:async()=>{}});`;
    if (id.replaceAll('\\', '/').endsWith('/src/context/SocketContext.jsx')) return `const socket={connected:true,on(){},off(){},emit(){},timeout(){return {emit(event,data,callback){callback(null,{success:true});}}}}; const context={socket,isConnected:true,reconnectFailed:false,userId:'${USER._id}',mailboxEmitter:new EventTarget()}; export const useSocketContext=()=>context;`;
  },
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url, 'http://localhost'), route = url.pathname;
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
      if (route.startsWith('/posts') || route === '/admin') { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml(route, html)); return; }
      if (!route.startsWith('/api/') && !route.startsWith('/qa-upload/')) return next();
      let body = {};
      if (!['GET', 'HEAD'].includes(req.method)) {
        const buffers = []; for await (const chunk of req) buffers.push(chunk);
        if (route.startsWith('/qa-upload/')) { media.get(route.split('/').at(-1)).bytes = Buffer.concat(buffers); return send({}); }
        try { body = JSON.parse(Buffer.concat(buffers).toString() || '{}'); } catch { return send({ message: 'Invalid JSON' }, 400); }
      }
      if (route === '/api/friends') return send([{ _id: nextId(), sender: USER, receiver: FRIEND, status: 'accepted' }]);
      if (route === '/api/notifications' || route === '/api/reports') return send([]);
      if (route === '/api/notifications/read') return send({});
      if (route === '/api/rooms') return send([{ _id: '500000000000000000000001', isDM: true, members: [USER, FRIEND], senderKeyEpoch: 0 }]);
      if (route.startsWith('/api/posts/profiles/')) return send(route.endsWith(USER._id) ? USER : FRIEND);
      if (route === '/api/posts/reports') return send({ items: reports.filter(r => !url.searchParams.get('status') || r.status === url.searchParams.get('status')), nextCursor: null });
      if (route.startsWith('/api/posts/reports/') && req.method === 'PATCH') { const report = reports.find(r => r._id === route.split('/').at(-1)); report.status = body.status; if (body.status === 'removed') { const index = posts.findIndex(p => p._id === report.post._id); if (index >= 0) posts.splice(index, 1); } return send({ status: body.status }); }
      if (route === '/api/posts/resolve') return send(posts.filter(p => url.searchParams.get('ids').split(',').includes(p._id)));
      if (route === '/api/posts/media' && req.method === 'POST') { const id = nextId(); media.set(id, { _id: id, id, mime: body.mime, size: body.size, type: body.mime.startsWith('video/') ? 'video' : 'image' }); return send({ ...media.get(id), uploadUrl: `http://127.0.0.1:${server.httpServer.address().port}/qa-upload/${id}` }); }
      if (route.startsWith('/api/posts/media/')) {
        const id = route.split('/')[4], item = media.get(id);
        if (route.endsWith('/complete')) return send(item);
        if (req.method === 'DELETE') { media.delete(id); return send({}); }
        res.setHeader('Content-Type', item?.mime || 'image/png'); res.end(item?.bytes || png); return;
      }
      if (route === '/api/posts' && req.method === 'GET') {
        let rows = [...posts].reverse();
        if (url.searchParams.get('view') === 'saved') rows = rows.filter(p => p.saved);
        else if (url.searchParams.get('view') === 'hidden') rows = rows.filter(p => p.hidden);
        else rows = rows.filter(p => !p.hidden);
        if (url.searchParams.get('author')) rows = rows.filter(p => p.author._id === url.searchParams.get('author'));
        if (url.searchParams.get('q')) rows = rows.filter(p => p.content.includes(url.searchParams.get('q')));
        return send({ items: rows, nextCursor: null });
      }
      if (route === '/api/posts' && req.method === 'POST') { const post = makePost(USER, body.content, body.audience); post.media = body.media.map(id => media.get(id)); post.originalId = body.original; post.original = posts.find(p => p._id === body.original) || null; posts.push(post); return send(post); }
      const segments = route.split('/').filter(Boolean), id = segments[2];
      const post = posts.find(p => p._id === id);
      if (!post) return send({ message: 'Bài viết không còn khả dụng' }, 404);
      if (segments[3] === 'state') { Object.assign(post, body); return send({ saved: post.saved, hidden: post.hidden }); }
      if (segments[3] === 'reports') { reports.push({ _id: nextId(), reporter: USER, post: { ...post, status: 'active' }, reason: body.reason, comment: null, status: 'pending', createdAt: new Date().toISOString(), media: [] }); return send({}); }
      if (segments[3] === 'reactions') return send({ items: post.reaction ? [{ _id: nextId(), user: USER, kind: post.reaction }] : [], nextCursor: null });
      if (segments[3] === 'reaction') { post.reaction = body.kind; post.reactions = body.kind ? { [body.kind]: 1 } : {}; return send(post); }
      if (segments[3] === 'comments') {
        const comment = comments.find(c => c._id === segments[4]);
        if (segments[5] === 'reaction') { comment.reaction = body.kind; comment.reactions = body.kind ? { [body.kind]: 1 } : {}; return send(comment); }
        if (req.method === 'GET') return comment ? send(comment) : send({ items: comments.filter(c => c.post === id && c.parent === (url.searchParams.get('parent') || null)), nextCursor: null });
        if (req.method === 'POST') { const row = { _id: nextId(), post: id, parent: body.parent || null, author: USER, content: body.content, createdAt: new Date().toISOString(), reaction: null, reactions: {}, replyCount: 0 }; comments.push(row); post.commentCount++; if (row.parent) comments.find(c => c._id === row.parent).replyCount++; return send(row); }
        if (req.method === 'PATCH') { comment.content = body.content; return send(comment); }
        if (req.method === 'DELETE') { comment.deleted = true; comment.content = ''; return send({}); }
      }
      if (req.method === 'PATCH') { Object.assign(post, body, { media: body.media.map(id => media.get(id)), version: post.version + 1 }); return send(post); }
      if (req.method === 'DELETE') { posts.splice(posts.indexOf(post), 1); return send({}); }
      return send(post);
    });
  },
};

const server = await createServer({ plugins: [fixturePlugin], server: { host: '127.0.0.1', port: 0, proxy: {}, open: false } });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const chrome = process.env.POSTS_TEST_BROWSER || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${path.join(folder, 'profile')}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let diagnostics = '';
child.stderr.on('data', bytes => { diagnostics = (diagnostics + bytes.toString()).slice(-2000); });
let childError;
child.once('error', error => { childError = error; });
let socket;
try {
  let port;
  for (let index = 0; index < 120; index++) { if (childError) throw childError; try { port = (await readFile(path.join(folder, 'profile', 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; } catch { await wait(100); } }
  assert.ok(port, 'Chrome did not start');
  let targets;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()); if (targets.some(t => t.type === 'page')) break; }
    catch (error) { if (attempt === 29) throw error; }
    await wait(100);
  }
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = event => reject(new Error(event.message || 'Browser debugging connection failed', { cause: event.error })); });
  let commandId = 0;
  const pending = new Map(), runtimeErrors = [];
  socket.onmessage = event => { const message = JSON.parse(event.data); if (message.method === 'Runtime.exceptionThrown') runtimeErrors.push(message.params.exceptionDetails); if (message.id) { const request = pending.get(message.id); pending.delete(message.id); message.error ? request.reject(new Error(message.error.message)) : request.resolve(message.result); } };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++commandId; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result?.value; };
  const until = async (expression, label) => { for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await wait(100); } throw new Error(`Timed out: ${label}\n${await evaluate('document.body.innerText')}`); };
  const clickText = async text => { await until(`[...document.querySelectorAll('button,summary')].some(e=>e.textContent.trim()===${JSON.stringify(text)})`, text); await evaluate(`[...document.querySelectorAll('button,summary')].find(e=>e.textContent.trim()===${JSON.stringify(text)}).click()`); };
  const fill = (selector, text) => evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const screenshot = async name => { const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(path.join(folder, 'screenshots', `${name}.png`), Buffer.from(result.data, 'base64')); };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${origin}/posts` });
  await until("document.body.innerText.includes('Một buổi chiều bình yên')", 'desktop feed');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'desktop horizontal overflow');
  await screenshot('desktop-feed');
  await clickText('Tạo bài viết'); await until("!!document.querySelector('#post-content')", 'composer');
  await fill('#post-content', 'Bài kiểm thử UI hoàn chỉnh');
  await screenshot('desktop-composer');
  await clickText('Đăng bài');
  await until("document.body.innerText.includes('Bài kiểm thử UI hoàn chỉnh') && !document.querySelector('[role=dialog]')", 'create post');
  await evaluate("document.querySelector('article button[aria-label^=\"Cảm xúc bài viết\"]').click()");
  await until("!!document.querySelector('article [role=menu] button[aria-label=\"Yêu thích\"]')", 'reaction menu');
  await evaluate("document.querySelector('article [role=menu] button[aria-label=\"Yêu thích\"]').click()");
  await until("document.querySelector('article button[aria-label^=\"Cảm xúc bài viết\"]').getAttribute('aria-label').endsWith('Yêu thích')", 'reaction');
  await clickText('Bình luận');
  await fill('textarea[aria-label="Viết bình luận"]', 'Bình luận kiểm thử'); await clickText('Gửi');
  await until("document.body.innerText.includes('Bình luận kiểm thử')", 'comment create');
  await clickText('Trả lời'); await fill('textarea[aria-label="Viết câu trả lời"]', 'Trả lời kiểm thử');
  await evaluate("document.querySelector('textarea[aria-label=\"Viết câu trả lời\"]').closest('form').requestSubmit()");
  await until("document.body.innerText.includes('Trả lời kiểm thử')", 'reply create');
  await evaluate("document.querySelector('article summary').click()"); await clickText('Lưu bài viết');
  await until("[...document.querySelectorAll('article button')].some(e=>e.textContent==='Bỏ lưu bài viết')", 'save post');
  await evaluate("document.querySelector('article details').open=false");
  await clickText('Chia sẻ'); await clickText('Chia sẻ lên bảng tin');
  await until("!!document.querySelector('#post-content')", 'share composer'); await fill('#post-content', 'Chia sẻ kiểm thử'); await clickText('Đăng bài');
  await until("document.body.innerText.includes('Chia sẻ kiểm thử') && !document.querySelector('[role=dialog]')", 'share to feed');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await screenshot('mobile-feed');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'mobile horizontal overflow');
  await clickText('Tạo bài viết'); await fill('#post-content', 'Bài viết mobile'); await screenshot('mobile-composer'); await clickText('Đăng bài');
  await until("document.body.innerText.includes('Bài viết mobile') && !document.querySelector('[role=dialog]')", 'mobile create');
  await send('Page.navigate', { url: `${origin}/posts?view=saved` });
  await until("document.body.innerText.includes('Bài kiểm thử UI hoàn chỉnh')", 'saved list');
  await screenshot('mobile-saved');
  await send('Page.navigate', { url: `${origin}/posts/${posts[0]._id}` });
  await until("document.body.innerText.includes('Một buổi chiều bình yên')", 'detail page');
  await evaluate("document.querySelector('article summary').click()"); await clickText('Báo cáo bài viết'); await clickText('Gửi báo cáo');
  await until("document.body.innerText.includes('Đã gửi báo cáo')", 'report submission');
  await send('Page.navigate', { url: `${origin}/admin` });
  await until("document.body.innerText.includes('Báo cáo bài viết')", 'admin'); await clickText('Báo cáo bài viết');
  await until("document.body.innerText.includes('Người báo cáo:')", 'admin moderation');
  await clickText('Gỡ bài viết'); await clickText('Xác nhận');
  await until("document.body.innerText.includes('Đã xử lý báo cáo')", 'moderation removal');
  assert.equal(runtimeErrors.length, 0, JSON.stringify(runtimeErrors));
  console.log(JSON.stringify({ passed: ['desktop/mobile layout', 'create post', 'reaction', 'comment', 'reply', 'save', 'share to feed', 'detail', 'report', 'moderation'], screenshots: path.join(folder, 'screenshots') }));
} catch (error) {
  console.error(diagnostics);
  throw error;
} finally {
  socket?.close(); child.kill(); await server.close();
}
