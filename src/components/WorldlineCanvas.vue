<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import type { Scenario } from "@shared/contract";

/**
 * 世界線的圖：左邊一個「現在」，往右分出三條線，每一條上有 1、3、5、10、20 年後五個光點。
 * 滑鼠靠近會亮，點光點告訴外面是哪一條線的第幾年。年份跟名字用 HTML 疊在 3D 上面（字才清楚）。
 */
const props = defineProps<{ scenario: Scenario; active: string | null }>();
const emit = defineEmits<{ node: [worldlineId: string, index: number] }>();

const host = ref<HTMLDivElement | null>(null);
const labelLayer = ref<HTMLDivElement | null>(null);

const YEAR_LABEL = ["1年後", "3年後", "5年後", "10年後", "20年後"];
const END_X = 11;
/**
 * 年份的字相對光點的位置。三條線在起點附近貼得很近：上面那條的字再往上推一點，才不會壓到中間那條；
 * 下面那條的字放左下方。
 */
function labelOffset(worldline: string, index: number): [number, number] {
  if (worldline === "c") return [-34, 24];
  if (worldline === "a" && index <= 1) return [12, -52 + index * 10];
  return [12, -28];
}

/** 三條線各自飛去的方向（上、中、下） */
const HEADINGS: Record<string, [number, number]> = { a: [1.9, -0.8], b: [0, 0.5], c: [-1.9, -0.8] };
/** 經過年數換成線上的位置：對數，1 年後不會擠在起點 */
const positionOf = (year: number): number => Math.log1p(year) / Math.log1p(20);

interface Node {
  mesh: THREE.Mesh;
  glow: THREE.Sprite;
  worldline: string;
  index: number;
  yearLabel: HTMLDivElement;
  hovered: boolean;
  /** 這一條線有沒有被選中：1 是亮著，0.22 是因為別條被選而變淡 */
  dim: number;
}
interface Line {
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>;
  glow: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>;
}

let renderer: THREE.WebGLRenderer | null = null;
const scene = new THREE.Scene();
/** 三條線跟光點都在這一組裡：直的畫面把這一組拉高，線才不會擠成一團 */
const bundle = new THREE.Group();
scene.add(bundle);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
/** 世界線什麼時候開始伸出來；0 表示已經伸完 */
let entranceStarted = 0;
const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/** 一開始就站在看得到整張圖的位置：每一幀只微調 x、y，z 不動 */
camera.position.set(END_X * 0.5 + 0.5, 0.2, 16);
const nodes: Node[] = [];
const lines: Record<string, Line> = {};
const nameLabels: Array<{ el: HTMLDivElement; at: THREE.Vector3 }> = [];
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2(-2, -2);
const parallax = new THREE.Vector2();
const lookAt = new THREE.Vector3(END_X * 0.5 + 0.5, -0.5, 0);
let frame = 0;
let downAt: { x: number; y: number } | null = null;
let nowLabel: HTMLDivElement | null = null;
const ORIGIN = new THREE.Vector3(0, 0, 0);

function glowTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.25, "rgba(255,255,255,0.55)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function label(text: string, className: string): HTMLDivElement {
  const el = document.createElement("div");
  el.textContent = text;
  el.className = className;
  labelLayer.value?.appendChild(el);
  return el;
}

function build(texture: THREE.Texture): void {
  // 星空：遠處慢慢飄的點
  const count = 800;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = -14 + Math.random() * 30;
    positions[i * 3 + 1] = -9 + Math.random() * 18;
    positions[i * 3 + 2] = -12 + Math.random() * 9;
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ size: 0.045, color: 0xbfc8ff, transparent: true, opacity: 0.65 })));

  // 「現在」之前的那一段：一條淡白線
  const past = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-5, 0, 0), new THREE.Vector3(0, 0, 0)]),
    new THREE.LineBasicMaterial({ color: 0xdfe4ff, transparent: true, opacity: 0.5 }),
  );
  scene.add(past);
  const now = new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  scene.add(now);
  const nowGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  nowGlow.scale.setScalar(1.5);
  scene.add(nowGlow);
  nowLabel = label("いま", "worldline-label worldline-label-now");

  for (const worldline of props.scenario.worldlines) {
    const color = new THREE.Color(worldline.color);
    const [y, z] = HEADINGS[worldline.id] ?? [0, 0];
    const curve = new THREE.CubicBezierCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(END_X * 0.3, y * 0.04, z * 0.04),
      new THREE.Vector3(END_X * 0.72, y, z),
      new THREE.Vector3(END_X, y, z),
    );
    lines[worldline.id] = {
      tube: new THREE.Mesh(
        new THREE.TubeGeometry(curve, 160, 0.026, 8, false),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }),
      ),
      glow: new THREE.Mesh(
        new THREE.TubeGeometry(curve, 160, 0.12, 8, false),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false }),
      ),
    };
    bundle.add(lines[worldline.id]!.tube, lines[worldline.id]!.glow);

    worldline.scenes.forEach((scene_, index) => {
      const at = curve.getPoint(positionOf(scene_.year));
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      mesh.position.copy(at);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.position.copy(at);
      glow.scale.setScalar(0.85);
      glow.userData = { worldline: worldline.id, index };
      bundle.add(mesh, glow);
      nodes.push({ mesh, glow, worldline: worldline.id, index, yearLabel: label(YEAR_LABEL[index] ?? "", "worldline-label"), hovered: false, dim: 1 });
    });
    nameLabels.push({ el: label(worldline.name, "worldline-label worldline-label-name"), at: curve.getPoint(1) });
  }
}

function setPointer(event: PointerEvent): void {
  const rect = host.value?.getBoundingClientRect();
  if (!rect) return;
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  parallax.set(pointer.x * 0.5, pointer.y * 0.25);
}

function pickNode(): Node | null {
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(nodes.map((node) => node.glow), false);
  const first = hits[0]?.object.userData as { worldline?: string; index?: number } | undefined;
  return nodes.find((node) => node.worldline === first?.worldline && node.index === first?.index) ?? null;
}

function render(): void {
  // 開場：三條線從「いま」往右伸出來，光點一個一個亮，字最後才出現
  if (entranceStarted) {
    const elapsed = performance.now() - entranceStarted;
    bundle.scale.x = easeOut(Math.min(1, elapsed / 1700));
    for (const node of nodes) node.glow.material.opacity = node.dim * THREE.MathUtils.clamp((elapsed - 350 - node.index * 230) / 450, 0, 1);
    if (elapsed > 2400) {
      entranceStarted = 0;
      bundle.scale.x = 1;
      labelLayer.value?.classList.remove("is-entering");
      applyActive();
    }
  }
  const found = pickNode();
  for (const node of nodes) {
    node.hovered = node === found;
    const scale = THREE.MathUtils.lerp(node.glow.scale.x, node.hovered ? 1.7 : 0.85, 0.18);
    node.glow.scale.setScalar(scale);
  }
  if (host.value) host.value.style.cursor = found ? "pointer" : "grab";
  camera.position.x += (lookAt.x + parallax.x - camera.position.x) * 0.05;
  camera.position.y += (0.2 + parallax.y - camera.position.y) * 0.05;
  camera.lookAt(lookAt);
  renderer?.render(scene, camera);
  const rect = host.value?.getBoundingClientRect();
  if (rect) {
    const put = (el: HTMLElement, at: THREE.Vector3, dx: number, dy: number): void => {
      const screen = at.clone().project(camera);
      el.style.transform = `translate(${((screen.x + 1) / 2) * rect.width + dx}px, ${((1 - screen.y) / 2) * rect.height + dy}px)`;
    };
    for (const node of nodes) {
      const [dx, dy] = labelOffset(node.worldline, node.index);
      put(node.yearLabel, node.glow.position, dx, dy);
    }
    // 名字放在最後一個光點的左上方：放在右邊會被面板的邊切掉
    // 名字放在線的最前面（最後一個光點的右邊）：放上下面都會壓到自己的年份
    for (const entry of nameLabels) put(entry.el, entry.at, 26, -13);
    if (nowLabel) put(nowLabel, ORIGIN, -14, 22);
  }
  frame = requestAnimationFrame(render);
}

function applyActive(): void {
  for (const [id, line] of Object.entries(lines)) {
    const on = props.active === null || props.active === id;
    line.tube.material.opacity = on ? 0.85 : 0.16;
    line.glow.material.opacity = on ? 0.14 : 0.03;
  }
  for (const node of nodes) {
    const on = props.active === null || props.active === node.worldline;
    node.dim = on ? 1 : 0.22;
    node.glow.material.opacity = node.dim;
    node.yearLabel.style.opacity = on ? "1" : "0.25";
  }
  for (const entry of nameLabels) {
    const worldline = props.scenario.worldlines.find((item) => item.name === entry.el.textContent);
    entry.el.style.opacity = props.active === null || props.active === worldline?.id ? "1" : "0.25";
  }
}

function resize(): void {
  const rect = host.value?.getBoundingClientRect();
  if (!rect || !renderer) return;
  renderer.setSize(rect.width, rect.height, false);
  camera.aspect = rect.width / rect.height;
  camera.updateProjectionMatrix();
  // 直的畫面（手機）要站遠一點才裝得下整張圖：橫的畫面基準是 16，照比例往後退
  camera.position.z = THREE.MathUtils.clamp((16 * 1.37) / camera.aspect, 16, 34);
  bundle.scale.y = camera.aspect < 0.8 ? 2.6 : camera.aspect < 1 ? 2.2 : camera.aspect < 1.3 ? 1.22 : 1;
}

let observer: ResizeObserver | null = null;

onMounted(() => {
  if (!host.value) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.value.appendChild(renderer.domElement);
  build(glowTexture());
  resize();
  observer = new ResizeObserver(resize);
  observer.observe(host.value);
  applyActive();
  // 系統設了「減少動態效果」就直接畫完，不播開場
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm) bundle.scale.x = 1;
  else {
    bundle.scale.x = 0.0001;
    labelLayer.value?.classList.add("is-entering");
    entranceStarted = performance.now();
  }
  host.value.addEventListener("pointermove", setPointer);
  host.value.addEventListener("pointerdown", (event) => {
    downAt = { x: event.clientX, y: event.clientY };
  });
  host.value.addEventListener("pointerup", (event) => {
    // 手指點的時候 pointermove 不一定來過：用放開的位置再找一次
    setPointer(event);
    if (!downAt || Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 8) return;
    const node = pickNode();
    if (node) emit("node", node.worldline, node.index);
  });
  host.value.addEventListener("pointerleave", () => pointer.set(-2, -2));
  frame = requestAnimationFrame(render);
});

watch(() => props.active, applyActive);

onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  observer?.disconnect();
  renderer?.dispose();
  renderer?.domElement.remove();
  for (const node of nodes) node.yearLabel.remove();
  for (const entry of nameLabels) entry.el.remove();
  nowLabel?.remove();
  scene.clear();
  bundle.clear();
});
</script>

<template>
  <div class="worldline-canvas-root relative h-full w-full touch-pan-y">
    <div ref="host" class="absolute inset-0" data-testid="worldline-canvas"></div>
    <div ref="labelLayer" class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true"></div>
  </div>
</template>

<style>
/* 這一段不寫 scoped：疊在上面的字是 JS 建的元素，沒有 scoped 的那個屬性，寫了對不上。類名都掛在根節點下面，不會漏到別頁 */
/* 畫布填滿外面那一層：大小由 JS 量外面這一層來定 */
.worldline-canvas-root canvas {
  display: block;
  width: 100%;
  height: 100%;
}
/* 疊在 3D 上面的字：translate 是 JS 每一幀設的，這裡只管字跟位移的基準點 */
.worldline-canvas-root .worldline-label {
  position: absolute;
  left: 0;
  top: 0;
  width: max-content;
  white-space: nowrap;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--color-ink);
  text-shadow: 0 0 12px rgba(7, 7, 15, 0.95);
  transition: opacity 500ms ease;
  will-change: transform;
}
/* 開場的那一段時間字先藏著：線伸完才浮出來 */
.worldline-canvas-root .is-entering .worldline-label {
  opacity: 0 !important;
}
.worldline-canvas-root .worldline-label-now {
  font-size: 0.82rem;
}
.worldline-canvas-root .worldline-label-name {
  font-family: var(--font-display);
  font-size: 1rem;
  letter-spacing: 0.1em;
}
@media (prefers-reduced-motion: reduce) {
  .worldline-canvas-root .worldline-label {
    transition: none;
  }
}
</style>
