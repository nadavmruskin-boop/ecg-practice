// Service worker: the app shell is cached (versioned); the data feed (data/, including Sketchy quiz JSON,
// standalone quiz pages such as data/quizzes/assuta-surgery-er/index.html, and their assets) is network-first
// so new days and quizzes show up on the next open, with the last copy served when offline. Day images under
// data/img/ are content-hashed, so cache-first.
var SHELL = "shell-7ee3399a", DATA = "data-v1";
// The standalone Assuta quiz (page, data and images) is warmed into the data cache on install so it also opens offline on the first visit.
var ASSUTA = "data/quizzes/assuta-surgery-er/", PREFETCH = [ASSUTA + "index.html", ASSUTA + "quiz.json", ASSUTA + "assets/sbo.jpg", ASSUTA + "assets/free-air.jpg", ASSUTA + "assets/stemi-ecg.jpg", ASSUTA + "assets/pe-ct.jpg"];
var FILES = ["./","index.html","style.css","app.js","manifest.json","icons/apple-touch-icon.png","icons/favicon-32.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png"];
self.addEventListener("install", function (e) { e.waitUntil(Promise.all([caches.open(SHELL).then(function (c) { return c.addAll(FILES); }), caches.open(DATA).then(function (c) { return Promise.all(PREFETCH.map(function (u) { return c.add(u).catch(function () {}); })); })]).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== SHELL && k !== DATA; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
function networkFirst(req, ms) {
  return new Promise(function (resolve) {
    var done = false;
    function fallback() { caches.open(DATA).then(function (c) { return c.match(req); }).then(function (r) { if (r) { done = true; resolve(r); } }); }
    var timer = setTimeout(fallback, ms);
    fetch(req).then(function (resp) {
      clearTimeout(timer);
      if (resp && resp.ok) { var copy = resp.clone(); caches.open(DATA).then(function (c) { c.put(req, copy); }); }
      if (!done) { done = true; resolve(resp); }
    }).catch(function () { clearTimeout(timer); caches.open(DATA).then(function (c) { return c.match(req); }).then(function (r) { if (!done) { done = true; resolve(r || new Response("offline", { status: 503 })); } }); });
  });
}
self.addEventListener("fetch", function (e) {
  var req = e.request; if (req.method !== "GET") return;
  var url = new URL(req.url); if (url.origin !== location.origin) return;
  if (url.pathname.indexOf("/data/img/") >= 0) {
    e.respondWith(caches.open(DATA).then(function (c) { return c.match(req).then(function (r) { return r || fetch(req).then(function (resp) { if (resp.ok) c.put(req, resp.clone()); return resp; }); }); }));
  } else if (url.pathname.indexOf("/data/") >= 0) {
    e.respondWith(networkFirst(req, 6000));
  } else {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (r) { return r || fetch(req).catch(function () { return caches.match("index.html"); }); }));
  }
});
