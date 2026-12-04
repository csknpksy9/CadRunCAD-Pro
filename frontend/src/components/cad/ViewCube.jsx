import { forwardRef, useImperativeHandle, useRef } from "react";
import * as THREE from "three";

const FACES = [
  ["right", "SAĞ", 0], ["left", "SOL", 1], ["back", "ARKA", 2], ["front", "ÖN", 3], ["top", "ÜST", 4], ["bottom", "ALT", 5],
];

// CSS 3D cube that mirrors the main camera orientation; clicking a face sets that standard view.
export const ViewCube = forwardRef(({ onPick }, ref) => {
  const cube = useRef(null);
  const m = new THREE.Matrix4();
  const W = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0));
  const F = new THREE.Matrix4().makeScale(1, -1, 1);
  const M = new THREE.Matrix4();
  useImperativeHandle(ref, () => ({
    sync(camera) {
      if (!cube.current) return;
      m.extractRotation(camera.matrixWorldInverse);
      M.multiplyMatrices(F, m).multiply(W);
      cube.current.style.transform = `translateZ(-40px) matrix3d(${M.elements.map((v) => v.toFixed(5)).join(",")})`;
    },
  }));
  const S = 30;
  const tf = {
    right: `rotateY(90deg) translateZ(${S}px)`, left: `rotateY(-90deg) translateZ(${S}px)`,
    back: `rotateY(180deg) translateZ(${S}px)`, front: `translateZ(${S}px)`,
    top: `rotateX(90deg) translateZ(${S}px)`, bottom: `rotateX(-90deg) translateZ(${S}px)`,
  };
  return (
    <div className="absolute right-4 top-4 z-10 flex flex-col items-center gap-1" data-testid="viewcube">
      <div className="h-[84px] w-[84px]" style={{ perspective: 400 }}>
        <div className="pointer-events-none relative h-full w-full" style={{ transformStyle: "preserve-3d" }}>
          <div ref={cube} className="pointer-events-none absolute left-[12px] top-[12px] h-[60px] w-[60px]" style={{ transformStyle: "preserve-3d" }}>
            <div className="pointer-events-none absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
              {FACES.map(([k, label]) => (
                <button
                  key={k}
                  data-testid={`viewcube-${k}`}
                  onClick={() => onPick(k)}
                  className="pointer-events-auto absolute inset-0 flex items-center justify-center border border-[#3E4A5E] bg-[#252B38]/90 font-mono text-[10px] font-bold text-[#C9D1D9] transition-colors hover:bg-[#00E5FF]/30 hover:text-white"
                  style={{ transform: tf[k], backfaceVisibility: "hidden" }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <button data-testid="viewcube-iso" onClick={() => onPick("iso")} className="rounded border border-[#3E4A5E] bg-[#1E222B] px-2 py-0.5 font-mono text-[10px] text-[#9DA7B3] hover:text-[#00E5FF]">
        İZO
      </button>
    </div>
  );
});
