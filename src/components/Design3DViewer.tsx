import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { AcousticDesign } from "../model/types";
import { materialAccentById } from "../model/materialColor";

interface Props {
  design: AcousticDesign;
  selectedSegmentId: string;
  onSelectSegment: (segmentId: string) => void;
}

export function Design3DViewer({ design, selectedSegmentId, onSelectSegment }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const rotation = useRef({ x: -0.18, y: -0.32 });
  const renderFrameRef = useRef<(() => void) | null>(null);
  const dragState = useRef<{ startX: number; startY: number; lastX: number; lastY: number; moved: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    if (typeof WebGLRenderingContext === "undefined") {
      setUnavailable(true);
      return undefined;
    }
    const renderCanvas = canvas;
    let disposed = false;
    let renderer: import("three").WebGLRenderer | null = null;
    let resizeObserver: ResizeObserver | null = null;

    async function renderScene() {
      const THREE = await import("three");
      if (disposed) return;
      renderer = new THREE.WebGLRenderer({ canvas: renderCanvas, antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x131019, 1);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, 720 / 420, 0.1, 100);
      camera.position.set(0, 0.35, 7.25);
      camera.lookAt(0, 0, 0);

      scene.add(new THREE.AmbientLight(0xffffff, 0.85));
      const light = new THREE.DirectionalLight(0xffffff, 1.1);
      light.position.set(3, 4, 5);
      scene.add(light);
      const backLight = new THREE.DirectionalLight(0xffffff, 0.5);
      backLight.position.set(-3, -2, -4);
      scene.add(backLight);

      const grid = new THREE.GridHelper(6, 12, 0x3a3153, 0x241d36);
      grid.position.y = -1.15;
      scene.add(grid);

      const modelGroup = new THREE.Group();
      scene.add(modelGroup);

      for (const segment of design.segments) {
        const from = design.nodes.find((node) => node.id === segment.fromNodeId);
        const to = design.nodes.find((node) => node.id === segment.toNodeId);
        if (!from || !to) continue;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = Math.max(0.15, Math.hypot(dx, dy) / 120);
        const inletRadius = Math.max(0.035, segment.inletRadiusMeters * 8);
        const outletRadius = Math.max(0.035, segment.outletRadiusMeters * 8);
        const geometry = new THREE.CylinderGeometry(
          outletRadius,
          inletRadius,
          length,
          Math.max(16, segment.surface.radialSegments),
          Math.max(1, segment.surface.axialSegments),
          true // open-ended so the semi-transparent tube reveals its bore
        );
        const isSelected = segment.id === selectedSegmentId;
        const material = new THREE.MeshStandardMaterial({
          color: isSelected ? 0xff6ea6 : materialAccentById(design.materials, segment.materialId).hex,
          metalness: 0.3,
          roughness: 0.5,
          transparent: true,
          opacity: isSelected ? 0.72 : 0.5,
          side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(geometry, material);
        const midpointX = (from.x + to.x) / 2;
        const midpointY = (from.y + to.y) / 2;
        mesh.position.set((midpointX - 320) / 120, (160 - midpointY) / 120, segment.surface.extrusionDepthMeters * 2);
        mesh.rotation.z = Math.PI / 2 - Math.atan2(dy, dx);
        modelGroup.add(mesh);
      }

      function renderFrame() {
        if (!renderer) return;
        const width = Math.max(renderCanvas.clientWidth || renderCanvas.width || 720, 320);
        const height = Math.max(renderCanvas.clientHeight || renderCanvas.height || 420, 280);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.position.z = camera.aspect < 1 ? 8.6 : 7.25;
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        modelGroup.rotation.x = rotation.current.x;
        modelGroup.rotation.y = rotation.current.y;
        renderer.render(scene, camera);
      }

      renderFrameRef.current = renderFrame;
      resizeObserver = new ResizeObserver(renderFrame);
      resizeObserver.observe(renderCanvas);
      requestAnimationFrame(renderFrame);
      setUnavailable(false);
    }

    renderScene().catch(() => setUnavailable(true));

    return () => {
      disposed = true;
      renderFrameRef.current = null;
      resizeObserver?.disconnect();
      renderer?.dispose();
    };
  }, [design, selectedSegmentId]);

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragState.current = { startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: 0 };
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const drag = dragState.current;
    if (!drag) return;
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    rotation.current.y += dx * 0.01;
    rotation.current.x = Math.max(-1.4, Math.min(1.4, rotation.current.x + dy * 0.01));
    renderFrameRef.current?.();
  }

  function onPointerUp(event: PointerEvent<HTMLCanvasElement>) {
    const drag = dragState.current;
    dragState.current = null;
    if (!drag || drag.moved > 6) return; // a drag rotated the model; not a click
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 640;
    const nearest = design.segments
      .map((segment) => {
        const from = design.nodes.find((node) => node.id === segment.fromNodeId);
        const to = design.nodes.find((node) => node.id === segment.toNodeId);
        const midpoint = from && to ? (from.x + to.x) / 2 : 0;
        return { segment, distance: Math.abs(midpoint - x) };
      })
      .sort((left, right) => left.distance - right.distance)[0]?.segment;
    if (nearest) onSelectSegment(nearest.id);
  }

  return (
    <section className="design-3d-viewer" aria-label="3D design viewer">
      <canvas
        aria-label="3D model canvas"
        className="design-3d-canvas"
        height={420}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        ref={canvasRef}
        width={720}
      />
      <p>Drag to rotate · walls are semi-transparent so you can see the bore. Click a part to select it.</p>
      {unavailable && <p>3D preview unavailable in this browser context.</p>}
    </section>
  );
}
