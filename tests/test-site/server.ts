import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Deterministic local website for automated tests of the real desktop app (never packaged).
 * Synthetic users only. Every page shows which user the *current account session* is signed in
 * as, through three independent storage mechanisms: a persistent cookie, localStorage and
 * IndexedDB. Pages that need an account marker take it from the `acct` query parameter.
 */
export interface TestSite {
  origin: string
  url(path: string): string
  close(): Promise<void>
  requests: { path: string; user: string | null }[]
}

const page = (title: string, body: string, head = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title><link rel="icon" href="/favicon.png">${head}
<style>body{font:14px system-ui;margin:24px}button,input,a{font:inherit;margin:4px}</style></head>
<body>${body}</body></html>`

const STORAGE_SCRIPT = `<script>
function cookieUser(){const m=document.cookie.match(/(?:^|; )user=([^;]+)/);return m?decodeURIComponent(m[1]):''}
function openDb(){return new Promise((ok,fail)=>{const r=indexedDB.open('ze-test',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})}
async function idbGet(){const db=await openDb();return new Promise(ok=>{const q=db.transaction('kv').objectStore('kv').get('user');q.onsuccess=()=>ok(q.result||'');q.onerror=()=>ok('')})}
async function idbSet(v){const db=await openDb();return new Promise(ok=>{const t=db.transaction('kv','readwrite');v?t.objectStore('kv').put(v,'user'):t.objectStore('kv').delete('user');t.oncomplete=()=>ok()})}
async function show(){
  const user=cookieUser();
  if(user){localStorage.setItem('user',user);await idbSet(user)}
  document.getElementById('cookie-user').textContent=user||'-';
  document.getElementById('storage-user').textContent=localStorage.getItem('user')||'-';
  document.getElementById('idb-user').textContent=(await idbGet())||'-';
  document.getElementById('status').textContent=user?'Signed in as '+user:'Not signed in';
  document.body.dataset.ready='1';
}
async function signOut(){localStorage.removeItem('user');await idbSet('');location.href='/logout'+location.search}
window.addEventListener('load',show);
</script>`

function accountPage(query: string): string {
  return page(
    'Test account page',
    `<h1 id="status">…</h1>
<p>Cookie: <b id="cookie-user"></b> · localStorage: <b id="storage-user"></b> · IndexedDB: <b id="idb-user"></b></p>
<form method="post" action="/login${query}"><input id="user" name="user" placeholder="Synthetic user name"><button id="login">Sign in</button></form>
<button id="logout" onclick="signOut()">Sign out</button>
<p><a id="links" href="/links${query}">Links and popups</a></p>
${STORAGE_SCRIPT}`,
  )
}

/**
 * Home pages of websites as the sign-in check meets them. Signed out they show only a link to sign
 * in (`/home`), send the browser away (`/members`), show the form late (`/late`), or answer with an
 * error (`/private`); signed in, the menu with "Sign out" is hidden until it is opened.
 */
const SIGNED_IN_HOME = page(
  'Home',
  `<h1>Welcome back to the synthetic feed</h1><p>Post: how to log in to a router</p>
<div hidden><a href="/logout">Sign out</a></div>`,
)
const signedOutHome = (link: string) =>
  page('Home', `<h1>A website for synthetic people</h1><p>Join the synthetic community today.</p>${link}`)
const LATE_SIGNIN = page(
  'Late',
  `<h1>Synthetic website is starting</h1><div id="app"></div>
<script>setTimeout(() => { app.innerHTML = '<input type="password" name="password">' }, 2500)</script>`,
)
/** Tries everything a hidden page must not do. */
const PUSHY = page(
  'Pushy',
  `<h1>A website that asks for everything</h1><p id="log"></p>
<script>
alert('Synthetic alert')
Notification.requestPermission()
navigator.geolocation.getCurrentPosition(() => {}, () => {})
window.open('/popup', 'x', 'width=300,height=300')
fetch('/seen?passkeys=' + ('PublicKeyCredential' in window))
location.href = 'ze-test-app://open'
</script>`,
)

/** Sign-in form with a password (synthetic credentials only); posts to /login like a real website. */
const SIGNIN_PAGE = (query: string) =>
  page(
    'Sign in',
    `<h1>Sign in</h1>
<form id="signin" method="post" action="/login${query}">
<label>User <input id="username" name="user" autocomplete="username"></label>
<label>Password <input id="password" name="password" type="password" autocomplete="current-password"></label>
<button id="submit" type="submit">Sign in</button>
</form>
<p>Typed: <b id="typed"></b></p>
<script>
// Like React: the page keeps its own copy of the values and only learns about changes from input events.
const typed = { user: '', password: '' }
username.addEventListener('input', () => { typed.user = username.value; show() })
password.addEventListener('input', () => { typed.password = password.value; show() })
function show() { document.getElementById('typed').textContent = typed.user + '/' + typed.password.length }
</script>`,
  )

/** Sign-in without a <form> element, sent by script (as some single-page websites do). */
const SIGNIN_SCRIPT_PAGE = (query: string) =>
  page(
    'Sign in (script)',
    `<h1>Sign in</h1>
<div><input id="username" placeholder="Email or phone"> <input id="password" type="password"> <button id="submit" type="button">Log in</button></div>
<script>
submit.addEventListener('click', async () => {
  await fetch('/login${query}', { method: 'POST', body: new URLSearchParams({ user: username.value }), redirect: 'manual' })
  location.href = '/account${query}'
})
</script>`,
  )

const LINKS_PAGE = (query: string) =>
  page(
    'Links',
    `<h1>Links</h1>
<a id="blank" target="_blank" href="/account${query}${query ? '&' : '?'}from=blank">target=_blank link</a><br>
<button id="open-tab" onclick="window.open('/account${query}${query ? '&' : '?'}from=open')">window.open (new tab)</button><br>
<button id="open-popup" onclick="window.open('/popup${query}','signin','width=480,height=560')">Sign-in popup</button><br>
<button id="hostile-popup" onclick="window.open('/popup${query}','hostile','frame=false,kiosk=true,fullscreen=true,alwaysOnTop=true,closable=false,skipTaskbar=true,transparent=true,opacity=0.1,modal=true,width=50000,height=50000,left=-9000,top=-9000')">Hostile popup</button><br>
<a id="mailto" href="mailto:someone@example.invalid">mailto link</a><br>
<a id="plain" href="/account${query}${query ? '&' : '?'}from=ctrl">plain link (Ctrl+click opens a background tab)</a><br>
<a id="custom-protocol" href="ze-test-app://open">custom app link</a><br>
<p>Popup result: <b id="popup-result">-</b></p>
<script>window.addEventListener('message',e=>{if(e.origin===location.origin)document.getElementById('popup-result').textContent=e.data})</script>`,
  )

const POPUP_PAGE = page(
  'Sign-in popup',
  `<h1 id="status">…</h1>
<button id="finish" onclick="window.opener&&window.opener.postMessage('popup user: '+(cookieUser()||'none'),location.origin);window.close()">Finish sign-in</button>
<p>Has opener: <b id="has-opener"></b></p>
<p>Cookie: <b id="cookie-user"></b> · localStorage: <b id="storage-user"></b> · IndexedDB: <b id="idb-user"></b></p>
${STORAGE_SCRIPT}
<script>document.getElementById('has-opener').textContent=String(window.opener!==null)</script>`,
)

/** One second of a 440 Hz tone (8 kHz, 16-bit mono WAV). */
function toneWav(): Buffer {
  const rate = 8000
  const samples = rate
  const data = Buffer.alloc(samples * 2)
  for (let index = 0; index < samples; index += 1)
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * index) / rate) * 8000), index * 2)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

/** 16×16 solid green PNG. */
/** A 4×4 PNG (synthetic). */
const PICTURE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAGklEQVR4nGO4o6EBRBoBd4CIAYUDoSBCKBwACFIUAdi/BqoAAAAASUVORK5CYII=',
  'base64',
)

/** Only the header of a PNG that declares 5000×5000 pixels. */
const HUGE_PICTURE_HEADER = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x13, 0x88, 0, 0, 0x13, 0x88]),
  Buffer.alloc(16),
])

const FAVICON = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGPQn+dCEmIY1TCqYfhqAAAOjhEQZMSaiQAAAABJRU5ErkJggg==',
  'base64',
)

/** Adblock test list: blocks one script on this site (used via ZE_ADBLOCK_LISTS in tests). */
const FILTER_LIST = '! ZE Browser test filters\n/blocked-by-test-filter.js\n'

function readBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })
}

function send(response: ServerResponse, status: number, body: string | Buffer, headers: Record<string, string | string[]> = {}) {
  response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  response.end(body)
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const acct = url.searchParams.get('acct')
  const query = acct ? `?acct=${encodeURIComponent(acct)}` : ''
  const signedIn = /(?:^|; )user=[^;]/u.test(request.headers.cookie ?? '')
  switch (url.pathname) {
    case '/':
    case '/account':
      return send(response, 200, accountPage(query))
    case '/login': {
      const body = new URLSearchParams((await readBody(request)).toString())
      const user = (body.get('user') ?? '').replace(/[^a-z0-9 _-]/giu, '').slice(0, 40) || 'anonymous'
      return send(response, 303, '', {
        // Persistent cookie: must survive an app restart.
        'Set-Cookie': `user=${encodeURIComponent(user)}; Path=/; Max-Age=2592000; SameSite=Lax`,
        Location: `/account${query}`,
      })
    }
    case '/signin':
      return send(response, 200, SIGNIN_PAGE(query))
    case '/home':
      return send(response, 200, signedIn ? SIGNED_IN_HOME : signedOutHome('<a href="/start">Log in</a>'))
    case '/members':
      return signedIn ? send(response, 200, SIGNED_IN_HOME) : send(response, 302, '', { Location: '/signin' })
    case '/late':
      return send(response, 200, LATE_SIGNIN)
    case '/private':
      return send(response, 403, signedOutHome('<button>Sign in</button>'))
    case '/broken':
      return send(response, 500, page('Broken', '<h1>Something went wrong on this synthetic server</h1>'))
    case '/pushy':
      return send(response, 200, PUSHY)
    case '/seen':
      return send(response, 204, '')
    case '/signin-script':
      return send(response, 200, SIGNIN_SCRIPT_PAGE(query))
    case '/signin-frame':
      return send(
        response,
        200,
        page('Framed sign-in', `<h1>Framed</h1><iframe id="frame" src="/signin${query}" width="600" height="300"></iframe>`),
      )
    case '/logout':
      return send(response, 303, '', { 'Set-Cookie': 'user=; Path=/; Max-Age=0', Location: `/account${query}` })
    case '/links':
      return send(response, 200, LINKS_PAGE(query))
    case '/popup':
      return send(response, 200, POPUP_PAGE)
    case '/title':
      return send(response, 200, page(`(${url.searchParams.get('count') ?? '0'}) Inbox`, '<h1>Unread test</h1>'))
    case '/slow':
      await new Promise((resolve) => setTimeout(resolve, Number(url.searchParams.get('ms') ?? 3000)))
      return send(response, 200, page('Slow page', '<h1>Finally loaded</h1>'))
    case '/download':
      return send(response, 200, 'Synthetic report for ZE Browser tests.\n', {
        'Content-Type': 'text/plain',
        'Content-Disposition': 'attachment; filename="ze-test-report.txt"',
      })
    case '/upload':
      if (request.method === 'POST') {
        const body = await readBody(request)
        return send(response, 200, page('Uploaded', `<h1 id="result">Received ${body.length} bytes</h1>`))
      }
      return send(
        response,
        200,
        page(
          'Upload',
          '<form method="post" enctype="multipart/form-data"><input id="file" type="file" name="file"><button id="send">Upload</button></form>',
        ),
      )
    case '/audio':
      return send(
        response,
        200,
        page(
          'Audio',
          '<h1>Audio</h1><audio id="player" src="/tone.wav" loop controls></audio><button id="play" onclick="player.play()">Play</button>',
        ),
      )
    case '/tone.wav':
      return send(response, 200, toneWav(), { 'Content-Type': 'audio/wav' })
    case '/notify':
      return send(
        response,
        200,
        page(
          'Notifications',
          '<h1>Notifications</h1><button id="ask" onclick="Notification.requestPermission().then(r=>result.textContent=r)">Ask</button><p>Result: <b id="result">-</b></p>',
        ),
      )
    case '/media':
      return send(
        response,
        200,
        page(
          'Camera and microphone',
          `<h1>Devices</h1><button id="mic">Microphone</button><button id="cam">Camera</button><p>Result: <b id="result">-</b></p>
<script>
async function ask(constraints) {
  try { const stream = await navigator.mediaDevices.getUserMedia(constraints); result.textContent = 'granted:' + stream.getTracks().map((t) => t.kind).join('+'); stream.getTracks().forEach((t) => t.stop()) }
  catch (error) { result.textContent = error.name }
}
document.getElementById('mic').onclick = () => ask({ audio: true })
document.getElementById('cam').onclick = () => ask({ video: true })
</script>`,
        ),
      )
    case '/screen':
      return send(
        response,
        200,
        page(
          'Screen sharing',
          `<h1>Screen sharing</h1><button id="share">Share screen</button><button id="legacy">Legacy desktop capture</button><p>Result: <b id="result">-</b></p>
<script>
async function capture(request) {
  try { const stream = await request(); result.textContent = 'shared:' + stream.getVideoTracks().length; stream.getTracks().forEach((t) => t.stop()) }
  catch (error) { result.textContent = error.name }
}
document.getElementById('share').onclick = () => capture(() => navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }))
document.getElementById('legacy').onclick = () => capture(() => navigator.mediaDevices.getUserMedia({
  audio: { mandatory: { chromeMediaSource: 'desktop' } },
  video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: 'screen:-1:0' } },
}))
</script>`,
        ),
      )
    case '/unsaved':
      return send(
        response,
        200,
        page(
          'Unsaved form',
          '<h1>Unsaved</h1><textarea id="text"></textarea><script>addEventListener("beforeunload",e=>{if(text.value){e.preventDefault()}})</script>',
        ),
      )
    case '/heavy':
      // Simulates a busy social page: many DOM nodes, some memory and a live title counter.
      return send(
        response,
        200,
        page(
          'Feed',
          `<h1 id="status">Heavy page</h1><ul id="feed"></ul><script>
const feed = document.getElementById('feed'); const cache = []
for (let i = 0; i < 3000; i++) { const li = document.createElement('li'); li.textContent = 'Synthetic post ' + i + ' ' + 'lorem ipsum '.repeat(4); feed.append(li); cache.push(new Array(64).fill(i)) }
let n = 0; setInterval(() => { n = (n + 1) % 9; document.title = '(' + n + ') Feed' }, 1000)
document.body.dataset.ready = '1'
</script>`,
        ),
      )
    case '/fullscreen':
      return send(
        response,
        200,
        page(
          'Fullscreen',
          '<h1>Video</h1><div id="player" style="width:320px;height:180px;background:#123">player</div><button id="enter" onclick="player.requestFullscreen()">Full screen</button><p id="state">normal</p><script>document.addEventListener("fullscreenchange",()=>state.textContent=document.fullscreenElement?"fullscreen":"normal")</script>',
        ),
      )
    case '/ads':
      return send(
        response,
        200,
        page('Ads', '<h1>Ads</h1><p>Script: <b id="script-state">blocked</b></p><script src="/blocked-by-test-filter.js"></script>'),
      )
    case '/blocked-by-test-filter.js':
      return send(response, 200, 'document.getElementById("script-state").textContent="loaded"', { 'Content-Type': 'text/javascript' })
    case '/filters.txt':
      return send(response, 200, FILTER_LIST, { 'Content-Type': 'text/plain' })
    case '/favicon.png':
      return send(response, 200, FAVICON, { 'Content-Type': 'image/png' })
    // Images for "image from link" (account pictures, bookmark icons).
    case '/picture.png':
      return send(response, 200, PICTURE, { 'Content-Type': 'image/png' })
    case '/huge-picture.png':
      return send(response, 200, HUGE_PICTURE_HEADER, { 'Content-Type': 'image/png' })
    case '/not-an-image.png':
      return send(response, 200, page('Not an image', '<h1>Not an image</h1>'), { 'Content-Type': 'image/png' })
    case '/image-redirect':
      return send(response, 302, '', { Location: url.searchParams.get('to') ?? '/picture.png' })
    default:
      return send(response, 404, page('Not found', '<h1>Not found</h1>'))
  }
}

export async function startTestSite(port = 0): Promise<TestSite> {
  const requests: TestSite['requests'] = []
  const server = createServer((request, response) => {
    const user = /(?:^|;\s*)user=([^;]*)/u.exec(request.headers.cookie ?? '')
    requests.push({ path: request.url ?? '/', user: user ? decodeURIComponent(user[1]) : null })
    handle(request, response).catch((error: unknown) => send(response, 500, String(error)))
  })
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  const { port: actual } = server.address() as AddressInfo
  const origin = `http://127.0.0.1:${actual}`
  return {
    origin,
    requests,
    url: (path) => `${origin}${path}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}

// `node tests/test-site/server.ts [port]` runs it standalone for manual checks.
if (process.argv[1]?.replace(/\\/gu, '/').endsWith('tests/test-site/server.ts')) {
  void startTestSite(Number(process.argv[2] ?? 8765)).then((site) => console.log(`ZE Browser test site: ${site.origin}`))
}
