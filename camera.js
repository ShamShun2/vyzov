/* «Вызов»: подсчёт повторов камерой телефона прямо в браузере.
   Используется MediaPipe Pose: на каждом кадре ищутся плечи, локти, колени,
   и по углу в суставе понятно, опустился человек или поднялся.
   Отжимания: угол в локте меньше 95° = низ, больше 150° = верх.
   Приседания: угол в колене меньше 100° = низ, больше 160° = верх.
   Повтор засчитывается, когда человек прошёл низ и вернулся наверх. */
const VER = '0.10.14';
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const RULES = {
  pushups: { joints: [[11, 13, 15], [12, 14, 16]], down: 95, up: 150, hint: 'Поставьте телефон сбоку, чтобы были видны плечо, локоть и кисть.' },
  squats: { joints: [[23, 25, 27], [24, 26, 28]], down: 100, up: 160, hint: 'Поставьте телефон сбоку, чтобы было видно бедро, колено и стопу.' }
};
export const canCount = ex => !!RULES[ex];
export const hintFor = ex => RULES[ex]?.hint || '';

function angle(a, b, c) {
  const ab = Math.atan2(a.y - b.y, a.x - b.x), cb = Math.atan2(c.y - b.y, c.x - b.x);
  let d = Math.abs((ab - cb) * 180 / Math.PI); if (d > 180) d = 360 - d; return d;
}

// Запускает камеру и счёт. onRep() вызывается на каждый повтор, onStatus(text) — подсказки.
export async function startCounter(video, ex, onRep, onStatus) {
  const rule = RULES[ex]; if (!rule) throw new Error('Для этого упражнения камера не умеет считать');
  onStatus('Загружаю распознавание…');
  const vision = await import(`${BASE}/vision_bundle.mjs`);
  const files = await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
  let lm;
  try {
    lm = await vision.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1 });
  } catch {
    lm = await vision.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 });
  }
  onStatus('Разрешите доступ к камере…');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false });
  video.srcObject = stream; video.muted = true; video.playsInline = true; await video.play();
  onStatus(rule.hint);
  let running = true, state = 'up', last = -1, seen = 0;
  function loop() {
    if (!running) return;
    const t = performance.now();
    if (video.readyState >= 2 && t !== last) {
      last = t;
      const res = lm.detectForVideo(video, t);
      const p = res.landmarks && res.landmarks[0];
      if (p) {
        // Берём сторону, которую камера видит лучше.
        const sides = rule.joints.map(j => ({ j, vis: Math.min(...j.map(i => p[i]?.visibility ?? 0)) })).sort((a, b) => b.vis - a.vis);
        const best = sides[0];
        if (best.vis > 0.5) {
          const [a, b, c] = best.j.map(i => p[i]);
          const deg = angle(a, b, c);
          if (state === 'up' && deg < rule.down) { state = 'down'; onStatus('Вниз ✓'); }
          else if (state === 'down' && deg > rule.up) { state = 'up'; onRep(); onStatus('Вверх ✓'); }
          if (++seen === 1) onStatus('Вижу вас, начинайте!');
        } else if (seen === 0) onStatus(rule.hint);
      }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  return { stop() { running = false; stream.getTracks().forEach(tr => tr.stop()); try { lm.close(); } catch {} } };
}
