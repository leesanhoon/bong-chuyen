// Bóng Chuyền 3D — dựng cảnh bằng three.js (không dùng file mô hình ngoài).
(function (root) {
  'use strict';
  var THREE = root.THREE, VB = root.VB;
  var S = 1.2; // giãn sân khi vẽ (luật vẫn tính theo sân 9x18) -> sân rộng, cầu thủ có chỗ chạy
  var Q = new URLSearchParams(location.search), CHEAP = Q.get('render') === 'cheap', MOBILE = (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && Math.min(screen.width, screen.height) < 900;
  var renderer, scene, camera, W = 800, H = 600;
  var aimM = null, ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ndc = new THREE.Vector2(), players = [], ballM, ballShadow, ringL, ringA, ringB, marker, trail = [], trailM, confetti = null;
  var camPos = new THREE.Vector3(0, 7, 16), camLook = new THREE.Vector3(0, 1, -2), tmpV = new THREE.Vector3();
  var SKIN = [0xf6d2b0, 0xeec29c, 0xd9a57c, 0xf9dcc4, 0xc98f64];
  var HAIR = [0x2a1d16, 0x3b2a20, 0x111111, 0x6b3b1e, 0xd9b45a, 0x7a2d1a, 0x2b2b44, 0x4a2c1a];
  var TEAM = [
    { shirt: 0x2f6fe4, trim: 0xffffff, short: 0x1b2a55, libero: 0xffd23f },
    { shirt: 0xe23b3b, trim: 0xfff2d6, short: 0x3a1414, libero: 0x30c48d }
  ];

  function lam(c, o) { o = o || {}; o.color = c; return new THREE.MeshLambertMaterial(o); }
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c); t.anisotropy = 4; if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function init(canvas) {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !CHEAP && (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CHEAP ? 1 : 1.6));
    renderer.shadowMap.enabled = !CHEAP && !MOBILE; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e1424);
    scene.fog = new THREE.Fog(0x0e1424, 45, 95);
    camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200);
    scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x3a2a20, 1.35));
    var sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(-6, 18, 8); sun.castShadow = !CHEAP && !MOBILE;
    sun.shadow.mapSize.set(2048, 2048);
    var sc = sun.shadow.camera; sc.left = -14; sc.right = 14; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 50;
    sun.shadow.bias = -0.0008; scene.add(sun);
    buildArena(); buildNet();
    setTeams(4);
    buildBall(); buildRings();
  }

  // ---------- sân ----------
  function buildArena() {
    var floorTex = canvasTex(1024, 1024, function (g, w, h) {
      g.fillStyle = '#1aa89a'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 3000; i++) { g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.03) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    });
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 60), new THREE.MeshLambertMaterial({ map: floorTex }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    // mặt sân cam có vân gỗ nhẹ + đường kẻ
    var court = canvasTex(512, 1024, function (g, w, h) {
      g.fillStyle = '#f08a3c'; g.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 16) { g.fillStyle = y % 32 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)'; g.fillRect(0, y, w, 16); }
      // vùng tấn công đậm hơn
      g.fillStyle = 'rgba(200,70,30,0.22)'; g.fillRect(0, h / 2 - h / 6, w, h / 3);
      g.strokeStyle = '#fff'; g.lineWidth = 10;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2);
      g.moveTo(0, h / 2 - h / 6); g.lineTo(w, h / 2 - h / 6); g.moveTo(0, h / 2 + h / 6); g.lineTo(w, h / 2 + h / 6); g.stroke();
    });
    var cm = new THREE.Mesh(new THREE.PlaneGeometry(9 * S, 18 * S), new THREE.MeshLambertMaterial({ map: court }));
    cm.rotation.x = -Math.PI / 2; cm.position.y = 0.005; cm.receiveShadow = true; scene.add(cm);
    // khán đài 3 phía + khán giả
    var standMat = lam(0x1d2740), stepMat = lam(0x27324f);
    var crowdGeo = new THREE.SphereGeometry(0.28, 8, 6), bodyGeo = new THREE.BoxGeometry(0.5, 0.5, 0.35);
    var nCrowd = CHEAP || MOBILE ? 420 : 900, heads = new THREE.InstancedMesh(crowdGeo, lam(0xffffff), nCrowd), bodies = new THREE.InstancedMesh(bodyGeo, lam(0xffffff), nCrowd);
    var m = new THREE.Matrix4(), col = new THREE.Color(), k = 0;
    var sides = [{ x: -15.5, rot: Math.PI / 2, len: 38 }, { x: 15.5, rot: -Math.PI / 2, len: 38 }, { z: -23.5, rot: 0, len: 30 }];
    sides.forEach(function (s, si) {
      for (var row = 0; row < 6; row++) {
        var step = new THREE.Mesh(new THREE.BoxGeometry(s.len, 0.6 + row * 0.6, 1.2), row % 2 ? stepMat : standMat);
        var off = row * 1.2 + 0.6;
        if (s.z !== undefined) step.position.set(0, (0.6 + row * 0.6) / 2, s.z - off);
        else { step.position.set(s.x + Math.sign(s.x) * off, (0.6 + row * 0.6) / 2, 0); step.rotation.y = Math.PI / 2; }
        step.receiveShadow = true; scene.add(step);
        var per = Math.floor(nCrowd / 18);
        for (var j = 0; j < per && k < nCrowd; j++) {
          if (Math.random() < 0.25) continue;
          var a = (j / per - 0.5) * (s.len - 1) + (Math.random() - 0.5) * 0.3, y = 0.6 + row * 0.6;
          var px = s.z !== undefined ? a : s.x + Math.sign(s.x) * off, pz = s.z !== undefined ? s.z - off : a;
          m.makeTranslation(px, y + 0.3, pz); bodies.setMatrixAt(k, m);
          m.makeTranslation(px, y + 0.8, pz); heads.setMatrixAt(k, m);
          col.setHSL(Math.random(), 0.6, 0.45 + Math.random() * 0.2); bodies.setColorAt(k, col);
          col.setHex(SKIN[(Math.random() * SKIN.length) | 0]); heads.setColorAt(k, col);
          k++;
        }
      }
    });
    heads.count = bodies.count = k; heads.userData.base = []; scene.add(heads); scene.add(bodies);
    crowd = { heads: heads, bodies: bodies, n: k, m: m };
    // bảng LED quanh sân
    var led = canvasTex(1024, 64, function (g, w, h) {
      var cols = ['#ff4d6d', '#ffd23f', '#3ad1ff', '#9cff57'];
      for (var i = 0; i < 4; i++) { g.fillStyle = '#0b1020'; g.fillRect(i * 256, 0, 256, h); g.fillStyle = cols[i]; g.font = '800 30px "Be Vietnam Pro",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(['BÓNG CHUYỀN', 'TÂN NINH CUP', 'ĐẬP THẬT MẠNH', 'CỐ LÊN!'][i], i * 256 + 128, h / 2 + 2); }
    });
    led.wrapS = THREE.RepeatWrapping; ledTex = led;
    var ledMat = new THREE.MeshBasicMaterial({ map: led, toneMapped: false });
    [[-13.4, 0, Math.PI / 2, 38], [13.4, 0, -Math.PI / 2, 38], [0, -21.4, 0, 28]].forEach(function (b) {
      var t = led.clone(); t.needsUpdate = true; t.repeat.set(b[3] / 8, 1); t.wrapS = THREE.RepeatWrapping;
      var mm = new THREE.Mesh(new THREE.BoxGeometry(b[3], 0.8, 0.15), [lam(0x111522), lam(0x111522), lam(0x111522), lam(0x111522), new THREE.MeshBasicMaterial({ map: t }), lam(0x111522)]);
      mm.position.set(b[0], 0.4, b[1]); mm.rotation.y = b[2]; scene.add(mm); ledBoards.push(t);
    });
    // đèn trần
    var lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6dd });
    for (var i = -2; i <= 2; i++) for (var j = -1; j <= 1; j += 2) { var l = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 0.6), lampMat); l.position.set(j * 8, 16, i * 8.5); scene.add(l); }
    // bảng điểm treo
    scoreTex = canvasTex(512, 160, function () {});
    var sb = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2, 0.3), [lam(0x0b0f1a), lam(0x0b0f1a), lam(0x0b0f1a), lam(0x0b0f1a), new THREE.MeshBasicMaterial({ map: scoreTex }), new THREE.MeshBasicMaterial({ map: scoreTex })]);
    sb.position.set(0, 11.5, -16); scene.add(sb); scoreBoard = sb;
    var wire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4), lam(0x333333)); wire.position.set(0, 14.5, -16); scene.add(wire);
  }
  var scoreBoard = null, crowd = null, ledTex = null, ledBoards = [], scoreTex = null, lastScoreKey = '';
  function drawScoreboard(sim) {
    var key = sim.score.join() + sim.sets.join() + sim.serveTeam;
    if (key === lastScoreKey) return; lastScoreKey = key;
    var c = scoreTex.image, g = c.getContext('2d'), w = c.width, h = c.height;
    g.fillStyle = '#0b0f1a'; g.fillRect(0, 0, w, h);
    g.font = '800 26px "Be Vietnam Pro",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#7fb0ff'; g.fillText('XANH', 110, 32); g.fillStyle = '#ff8a8a'; g.fillText('ĐỎ', 402, 32);
    g.font = '900 86px "Be Vietnam Pro",sans-serif';
    g.fillStyle = '#ffd23f'; g.fillText(sim.score[0], 110, 104); g.fillText(sim.score[1], 402, 104);
    g.fillStyle = '#fff'; g.font = '800 30px "Be Vietnam Pro",sans-serif'; g.fillText('SET ' + sim.sets[0] + ' - ' + sim.sets[1], 256, 80);
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(sim.serveTeam === 0 ? 30 : 482, 104, 10, 0, 7); g.fill();
    scoreTex.needsUpdate = true;
  }
  function buildNet() {
    var postMat = lam(0xdfe3ea), netTex = canvasTex(256, 64, function (g, w, h) {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(20,20,26,0.9)'; g.lineWidth = 2;
      for (var x = 0; x <= w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (var y = 0; y <= h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    });
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.repeat.set(12, 1.2);
    var nh = VB ? (root.TUNE.netH.value) : 2.3;
    var net = new THREE.Mesh(new THREE.PlaneGeometry(9.8 * S, 1), new THREE.MeshLambertMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 }));
    net.position.set(0, nh - 0.5, 0); scene.add(net);
    var band = new THREE.Mesh(new THREE.BoxGeometry(9.8 * S, 0.08, 0.04), lam(0xffffff)); band.position.set(0, nh - 0.04, 0); scene.add(band);
    var band2 = band.clone(); band2.position.y = nh - 1; scene.add(band2);
    [-5.1 * S, 5.1 * S].forEach(function (x) {
      var p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, nh + 0.2, 10), postMat); p.position.set(x, (nh + 0.2) / 2, 0); p.castShadow = true; scene.add(p);
      var pad = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.6, 10), lam(0x2f6fe4)); pad.position.set(x, 0.8, 0); scene.add(pad);
      var ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.6, 6), new THREE.MeshLambertMaterial({ color: 0xffffff })); ant.position.set(Math.sign(x) * 4.5 * S, nh + 0.3, 0); scene.add(ant);
      var antR = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.2, 6), lam(0xe23b3b));
      for (var i = 0; i < 4; i++) { var a = antR.clone(); a.position.set(Math.sign(x) * 4.5 * S, nh - 0.3 + i * 0.4, 0); scene.add(a); }
    });
  }

  // ---------- cầu thủ chibi ----------
  var GEO = {
    head: new THREE.SphereGeometry(0.42, 18, 14), hair: new THREE.SphereGeometry(0.44, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    torso: new THREE.CapsuleGeometry(0.3, 0.42, 4, 12), limb: new THREE.CapsuleGeometry(0.09, 0.42, 4, 8), leg: new THREE.CapsuleGeometry(0.11, 0.5, 4, 8),
    eye: new THREE.SphereGeometry(0.06, 8, 6), shoe: new THREE.BoxGeometry(0.2, 0.12, 0.32), shadow: new THREE.CircleGeometry(0.45, 20), hand: new THREE.SphereGeometry(0.1, 8, 6)
  };
  function numberTex(n, col) {
    return canvasTex(64, 64, function (g) { g.fillStyle = col; g.font = '900 46px "Be Vietnam Pro",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, 32, 36); });
  }
  // gộp nhiều khối hình (mỗi khối một màu) thành MỘT mesh màu theo đỉnh -> ít lệnh vẽ
  var VMAT = new THREE.MeshLambertMaterial({ vertexColors: true }), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  function part(geo, col, x, y, z, sx, sy, sz, rx) {
    _e.set(rx || 0, 0, 0); _q.setFromEuler(_e);
    _m4.compose(new THREE.Vector3(x || 0, y || 0, z || 0), _q, new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
    var g = (geo.index ? geo.toNonIndexed() : geo.clone()); g.applyMatrix4(_m4);
    var n = g.attributes.position.count, c = new Float32Array(n * 3), cc = new THREE.Color(col);
    for (var i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    var keep = { position: 1, normal: 1, color: 1 }; for (var k in g.attributes) if (!keep[k]) g.deleteAttribute(k);
    return g;
  }
  function merged(parts) {
    var tot = 0, i; for (i = 0; i < parts.length; i++) tot += parts[i].attributes.position.count;
    var P = new Float32Array(tot * 3), N = new Float32Array(tot * 3), C = new Float32Array(tot * 3), o = 0;
    for (i = 0; i < parts.length; i++) { var g = parts[i]; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
    var out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
    out.computeBoundingSphere();
    var m = new THREE.Mesh(out, VMAT); m.castShadow = true; return m;
  }
  function buildPlayer(team, idx) {
    var T = TEAM[team], seedR = (team * 7 + idx * 13) % 17, grp = new THREE.Group();
    var shirtC = T.shirt, skinC = SKIN[seedR % SKIN.length], hairC = HAIR[(seedR * 3 + idx) % HAIR.length];
    var body = new THREE.Group(); grp.add(body);
    // thân + quần + đầu (một khối)
    var core = [part(GEO.torso, shirtC, 0, 1.02, 0), part(new THREE.CylinderGeometry(0.3, 0.27, 0.26, 12), T.short, 0, 0.72, 0)];
    body.add(merged(core));
    var num = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ map: numberTex([1, 7, 11, 5, 9, 3][idx], '#' + new THREE.Color(T.trim).getHexString()), transparent: true }));
    num.position.set(0, 1.06, 0.305); body.add(num);
    var headG = new THREE.Group(); headG.position.y = 1.72; body.add(headG);
    var hp = [part(GEO.head, skinC, 0, 0, 0, 1, 0.95, 0.95), part(GEO.hair, hairC, 0, 0.04, 0, 1, 1, 1, 0.25)];
    if (seedR % 3 === 0) hp.push(part(new THREE.SphereGeometry(0.16, 10, 8), hairC, 0, 0.25, 0.32));
    if (seedR % 4 === 1) hp.push(part(new THREE.CapsuleGeometry(0.08, 0.3, 4, 6), hairC, 0, -0.05, 0.42, 1, 1, 1, 0.5));
    [-0.15, 0.15].forEach(function (x) { hp.push(part(GEO.eye, 0x161616, x, 0.02, -0.38, 1, 1.35, 0.6)); });
    [-0.26, 0.26].forEach(function (x) { hp.push(part(GEO.eye, 0xff9a9a, x, -0.1, -0.33, 1.1, 0.6, 0.4)); });
    headG.add(merged(hp));
    function limb(x, y, parts) { var piv = new THREE.Group(); piv.position.set(x, y, 0); body.add(piv); piv.add(merged(parts)); return piv; }
    function arm(x) { return limb(x, 1.3, [part(GEO.limb, skinC, 0, -0.275, 0), part(new THREE.SphereGeometry(0.13, 10, 8), shirtC, 0, 0, 0), part(GEO.hand, skinC, 0, -0.62, 0)]); }
    function leg(x) { return limb(x, 0.66, [part(GEO.leg, skinC, 0, -0.31, 0), part(GEO.shoe, 0xffffff, 0, -0.7, -0.06), part(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8), 0xffffff, 0, -0.58, 0)]); }
    var armL = arm(-0.38), armR = arm(0.38), legL = leg(-0.15), legR = leg(0.15);
    var sh = new THREE.Mesh(GEO.shadow, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; scene.add(sh);
    scene.add(grp);
    grp.scale.setScalar(1.05);
    return { g: grp, body: body, head: headG, armL: armL, armR: armR, legL: legL, legR: legR, sh: sh, ph: Math.random() * 6, face: team === 0 ? 0 : Math.PI };
  }

  // ---------- bóng & vòng ----------
  function buildBall() {
    var tex = canvasTex(256, 128, function (g, w, h) {
      g.fillStyle = '#ffd23f'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2f6fe4'; for (var i = 0; i < 3; i++) { g.beginPath(); g.moveTo(i * 86, 0); g.bezierCurveTo(i * 86 + 40, h * 0.3, i * 86 - 10, h * 0.7, i * 86 + 30, h); g.lineTo(i * 86 + 60, h); g.bezierCurveTo(i * 86 + 20, h * 0.7, i * 86 + 70, h * 0.3, i * 86 + 30, 0); g.fill(); }
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; for (i = 0; i < 6; i++) { g.beginPath(); g.moveTo(i * 43, 0); g.bezierCurveTo(i * 43 + 30, h * 0.4, i * 43 - 20, h * 0.6, i * 43 + 10, h); g.stroke(); }
    });
    ballM = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), new THREE.MeshLambertMaterial({ map: tex }));
    ballM.castShadow = true; scene.add(ballM);
    ballShadow = new THREE.Mesh(GEO.shadow, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    ballShadow.rotation.x = -Math.PI / 2; ballShadow.position.y = 0.014; scene.add(ballShadow);
    var tg = new THREE.BufferGeometry(), N = 14; tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    trailM = new THREE.Points(tg, new THREE.PointsMaterial({ color: 0xffe9a0, size: 0.26, transparent: true, opacity: 0.6, depthWrite: false }));
    trailM.frustumCulled = false; scene.add(trailM);
  }
  function ring(col, r1, r2) {
    var m = new THREE.Mesh(new THREE.RingGeometry(r1, r2, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.visible = false; scene.add(m); return m;
  }
  function buildRings() {
    ringL = ring(0xffffff, 0.55, 0.7);
    ringB = ring(0xffffff, 0.12, 0.2);
    ringA = ring(0xffd23f, 0.6, 0.78);
    aimM = new THREE.Group();
    var ar = ring(0xff3b3b, 0.42, 0.56); ar.visible = true; ar.position.set(0, 0, 0); scene.remove(ar); aimM.add(ar);
    var ad = ring(0xff3b3b, 0, 0.12); ad.visible = true; scene.remove(ad); aimM.add(ad);
    [0, 1, 2, 3].forEach(function (k) { var t = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.3), new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, depthWrite: false, side: THREE.DoubleSide })); t.rotation.x = -Math.PI / 2; t.rotation.z = k * Math.PI / 2; t.position.set(Math.sin(k * Math.PI / 2) * 0.72, 0.02, Math.cos(k * Math.PI / 2) * 0.72); aimM.add(t); });
    aimM.position.y = 0.025; aimM.visible = false; scene.add(aimM);
    marker = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.32, 4), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    marker.rotation.x = Math.PI; scene.add(marker);
  }

  // ---------- tư thế ----------
  function lerp(a, b, k) { return a + (b - a) * k; }
  // dựng lại cầu thủ khi đổi số người mỗi đội
  var teamN = 0;
  function setTeams(n) {
    if (n === teamN) return; teamN = n;
    players.forEach(function (v) { scene.remove(v.g); scene.remove(v.sh); });
    players = [];
    for (var i = 0; i < 2 * n; i++) players.push(buildPlayer(i < n ? 0 : 1, i % n));
  }
  function pose(v, p, sim, dt, t) {
    var k = Math.min(1, dt * 14), act = p.act, a = p.actT;
    var aL = 0, aR = 0, aLz = 0, aRz = 0, lL = 0, lR = 0, lean = 0, bodyY = 0;
    if (p.run > 0.5 && !p.air) {
      v.ph += dt * (6 + p.run * 1.6);
      var s = Math.sin(v.ph); lL = s * 0.8; lR = -s * 0.8; aL = -s * 0.7; aR = s * 0.7; lean = 0.18; bodyY = Math.abs(Math.cos(v.ph)) * 0.06;
    } else { var br = Math.sin(t * 2.4 + v.ph) * 0.03; aL = aR = 0.1 + br; lean = 0.1; bodyY = -0.06; lL = 0.25; lR = 0.25; aLz = 0.1; aRz = -0.1; }
    if (act === 'dig' && a < 0.5) { aL = aR = 1.15; aLz = -0.25; aRz = 0.25; lean = 0.45; bodyY = -0.22; lL = lR = 0.6; }
    else if (act === 'set' && a < 0.5) { aL = aR = 2.9; aLz = 0.25; aRz = -0.25; lean = -0.05; }
    else if (act === 'free' && a < 0.5) { aL = aR = 1.3; aLz = -0.2; aRz = 0.2; lean = 0.3; }
    else if (act === 'spikeUp' || ((act === 'spike' || act === 'tip') && p.air)) {
      var back = act === 'spikeUp'; aR = back ? 3.4 : 0.6; aL = back ? 2.6 : 0.9; lean = back ? -0.3 : 0.4; lL = lR = 0.5;
      if (act === 'tip') aR = 2.6;
    }
    else if (act === 'block') { aL = aR = 3.05; aLz = 0.12; aRz = -0.12; lean = 0; lL = lR = 0.1; }
    else if (act === 'dive' && a < 0.7) { aL = aR = 2.4; lean = 1.25 * Math.min(1, a * 6); bodyY = -0.5 * Math.min(1, a * 6); lL = lR = -0.4; }
    else if (act === 'cheer') { aL = aR = 2.9 + Math.sin(t * 12 + v.ph) * 0.25; aLz = 0.5; aRz = -0.5; }
    else if (act === 'hold' || act === 'toss') { aR = act === 'toss' ? 3.0 : 0.9; aL = 1.0; lean = 0.05; }
    else if (act === 'serve' && a < 0.4) { aR = 2.5 - a * 4; aL = 0.6; lean = 0.25; }
    if (p.air && act !== 'block' && act !== 'spikeUp' && act !== 'spike' && act !== 'tip') { lL = lR = 0.4; }
    v.armL.rotation.x = lerp(v.armL.rotation.x, -aL, k); v.armR.rotation.x = lerp(v.armR.rotation.x, -aR, k);
    v.armL.rotation.z = lerp(v.armL.rotation.z, -aLz, k); v.armR.rotation.z = lerp(v.armR.rotation.z, -aRz, k);
    v.legL.rotation.x = lerp(v.legL.rotation.x, lL, k); v.legR.rotation.x = lerp(v.legR.rotation.x, lR, k);
    v.body.rotation.x = lerp(v.body.rotation.x, -lean, k);
    v.body.position.y = lerp(v.body.position.y, bodyY, k);
  }

  // ---------- khung hình ----------
  var trailBuf = [];
  function draw(sim, st, dt, t) {
    var i, p, v;
    setTeams(sim.n);
    if (ledBoards.length) for (i = 0; i < ledBoards.length; i++) ledBoards[i].offset.x = (t * 0.05) % 1;
    for (i = 0; i < players.length; i++) {
      p = sim.players[i]; v = players[i];
      v.g.position.set(p.x * S, p.y, p.z * S);
      var df = p.face - v.face; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
      v.face += df * Math.min(1, dt * 12); v.g.rotation.y = v.face;
      pose(v, p, sim, dt, t);
      v.sh.position.set(p.x * S, 0.012, p.z * S); var ss = 1 - Math.min(0.5, p.y * 0.4); v.sh.scale.setScalar(ss);
    }
    // khán giả nhún khi ghi điểm
    if (crowd && (st.hype > 0 || !CHEAP)) {
      var hm = crowd.heads, m = crowd.m, amp = 0.04 + st.hype * 0.35;
      if ((t * 30 | 0) % 2 === 0) {
        for (i = 0; i < crowd.n; i++) {
          hm.getMatrixAt(i, m); var y = m.elements[13], base = y - (hm.userData.base[i] || 0);
          var off = Math.max(0, Math.sin(t * 9 + i * 1.7)) * amp; hm.userData.base[i] = off; m.elements[13] = base + off; hm.setMatrixAt(i, m);
        }
        hm.instanceMatrix.needsUpdate = true;
      }
    }
    var b = sim.ball;
    ballM.position.set(b.x * S, b.y, b.z * S); ballM.rotation.x = b.spin; ballM.rotation.z = b.spin * 0.4;
    ballShadow.position.set(b.x * S, 0.014, b.z * S); var bs = Math.max(0.15, 0.45 - b.y * 0.04); ballShadow.scale.setScalar(bs); ballShadow.material.opacity = 0.35 - Math.min(0.2, b.y * 0.02);
    // vệt bóng
    trailBuf.unshift(b.x * S, b.y, b.z * S); trailBuf.length = 42;
    var pos = trailM.geometry.attributes.position, spd = Math.hypot(b.vx, b.vy, b.vz);
    for (i = 0; i < 14; i++) { pos.setXYZ(i, trailBuf[i * 3] || b.x * S, trailBuf[i * 3 + 1] || b.y, trailBuf[i * 3 + 2] || b.z * S); }
    pos.needsUpdate = true; trailM.visible = b.spike && spd > 9 && sim.phase === 'rally';
    // st.me = ô mình điều khiển (-1 = đang xem). Vòng tròn chỉ hiện cho việc của chính mình.
    var me = st.me >= 0 ? sim.players[st.me] : null, myT = me ? me.team : 0, F = myT === 1 ? -1 : 1;
    var pl = sim.plan, mine = me && pl && sim.phase === 'rally' && pl.team === myT;
    var showL = mine && pl.idx === me.idx && pl.kind !== 'spike' && !sim.isAttacker(me);
    ringL.visible = !!showL;
    if (showL) {
      var tl = Math.max(0, pl.tc - sim.t), sc = 1 + Math.min(1.4, tl * 0.9);
      ringL.position.set(pl.x * S, 0.02, pl.z * S); ringL.scale.setScalar(sc);
      var near = Math.hypot(me.x - pl.x, me.z - pl.z) < sim.D.reach * 0.9;
      ringL.material.color.setHex(pl.out ? 0xff5a5a : near ? 0x6dff8a : 0xffffff);
      ringB.visible = true; ringB.position.set(pl.lx * S, 0.021, pl.lz * S);
    } else ringB.visible = false;
    ringA.visible = !!(mine && pl.kind === 'spike' && pl.idx === me.idx);
    if (ringA.visible) { ringA.position.set(pl.x * S, 0.022, (pl.z + 0.3 * F) * S); ringA.scale.setScalar(1 + 0.12 * Math.sin(t * 10)); }
    // mũi tên trên đầu mình
    marker.visible = !!me && sim.phase !== 'over';
    if (me) { marker.position.set(me.x * S, me.y + 2.55 + Math.sin(t * 6) * 0.08, me.z * S); marker.rotation.y = t * 2; }
    drawScoreboard(sim); if (scoreBoard) scoreBoard.visible = false;
    var aim = st.aim; aimM.visible = !!aim;
    if (aim) { aimM.position.set(aim.x * S, 0.025, aim.z * S); aimM.rotation.y = t * 1.5; aimM.scale.setScalar(aim.on ? 1.7 + 0.15 * Math.sin(t * 12) : 1.3); aimM.children.forEach(function (m) { m.material.opacity = aim.on ? 0.95 : 0.45; }); }
    // máy quay góc nhìn thứ ba sau lưng nhân vật mình (đội Đỏ nhìn từ đầu sân bên kia).
    // Tính trong hệ "phía mình" (z>0 là sân mình) rồi lật lại bằng F.
    var c = me || { x: b.x * 0.5, z: 4 };
    var fx = c.x * F * S, fz = c.z * F * S;
    if (mine) { fx = fx * 0.6 + pl.x * F * S * 0.4; fz = Math.max(fz, pl.z * F * S); }
    if (!me) { fx = b.x * S * 0.3; fz = 4 * S; }
    var dist = 10, up = 6.6 + Math.max(0, b.y - 4) * 0.2;
    var cz = Math.max(fz + dist, 10.5), cx = fx * 0.85;
    var lz = Math.min(fz - 3.5, -3.5), ly = 0 + Math.min(1.4, Math.max(0, b.y - 3) * 0.3);
    camPos.lerp(tmpV.set(cx * F, up, cz * F), Math.min(1, dt * 6));
    camLook.lerp(tmpV.set(fx * 0.75 * F, ly, lz * F), Math.min(1, dt * 6));
    if (st.snap) { camPos.set(cx * F, up, cz * F); camLook.set(fx * 0.75 * F, ly, lz * F); }
    camera.position.copy(camPos);
    if (st.shake > 0) camera.position.add(tmpV.set((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake, 0));
    camera.lookAt(camLook);
    renderer.render(scene, camera);
  }
  // tự chỉnh độ nét theo tốc độ thật của máy (pace.js)
  var pace = null;
  function tickPace(dt) { if (!pace) pace = PACE({ get: function () { return renderer.getPixelRatio(); }, set: function (k) { renderer.setPixelRatio(k); } }); pace.tick(document.hidden ? 1 : dt); }
  function resize(w, h) {
    W = w; H = h; renderer.setSize(w, h, false);
    camera.aspect = w / h;
    var hf = 70 * Math.PI / 180, vf = 2 * Math.atan(Math.tan(hf / 2) / camera.aspect) * 180 / Math.PI;
    camera.fov = Math.max(44, Math.min(80, vf)); camera.updateProjectionMatrix();
  }
  function project(x, y, z) {
    tmpV.set(x * S, y, z * S).project(camera);
    return { x: (tmpV.x + 1) / 2 * W, y: (1 - tmpV.y) / 2 * H, vis: tmpV.z < 1 };
  }
  // toạ độ màn hình -> điểm trên mặt sân (toạ độ luật, đã chia S)
  function unproject(sx, sy) {
    ndc.set(sx / W * 2 - 1, -(sy / H) * 2 + 1); ray.setFromCamera(ndc, camera);
    var hit = ray.ray.intersectPlane(ground, tmpV); if (!hit) return null;
    return { x: hit.x / S, z: hit.z / S };
  }
  function info() { return renderer.info.render; }
  root.GFX3 = { init: init, pace: tickPace, draw: draw, resize: resize, project: project, unproject: unproject, info: info };
})(window);
