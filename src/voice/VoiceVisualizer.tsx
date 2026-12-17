import React, { useEffect, useRef } from 'react';
import type { LiveAudioEngine } from './audioEngine.ts';
import type { VoiceStatus } from './useDrDawaLive.ts';

interface VoiceVisualizerProps {
  status: VoiceStatus;
  engineRef: React.MutableRefObject<LiveAudioEngine | null>;
}

const COLORS: Record<string, [string, string]> = {
  listening: ['#5eead4', '#99f6e4'],
  speaking: ['#7dd3fc', '#bae6fd'],
  thinking: ['#f6c76b', '#fde68a'],
  connecting: ['#94a3b8', '#cbd5e1'],
  reconnecting: ['#f6c76b', '#fde68a'],
  error: ['#fb7185', '#fecdd3'],
  idle: ['#5eead4', '#99f6e4'],
  ended: ['#64748b', '#94a3b8'],
  'needs-pairing': ['#f6c76b', '#fde68a'],
  boot: ['#64748b', '#94a3b8']
};

export const VoiceVisualizer: React.FC<VoiceVisualizerProps> = ({ status, engineRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    let phase = 0;
    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const currentStatus = statusRef.current;
      const colors = COLORS[currentStatus] || COLORS.idle;
      const active = currentStatus === 'listening' || currentStatus === 'speaking';
      const levels = engineRef.current?.getLevels() || { input: 0, output: 0 };
      const level = currentStatus === 'speaking' ? levels.output : active ? levels.input : 0;

      const cx = width / 2;
      const cy = height / 2;
      const baseRadius = Math.min(width, height) * 0.31;
      const bars = 72;

      // Soft rotating dashed orbit.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * 0.12);
      ctx.beginPath();
      ctx.setLineDash([2, 8]);
      ctx.strokeStyle = `${colors[0]}33`;
      ctx.lineWidth = 1;
      ctx.arc(0, 0, baseRadius + 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Radial audio spectrum.
      for (let i = 0; i < bars; i += 1) {
        const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
        const wave =
          Math.sin(phase * 2.2 + i * 0.62) * 0.12 +
          Math.sin(phase * 1.1 - i * 0.27) * 0.08;
        const energy = active ? level * (0.65 + 0.35 * Math.sin(i * 1.7 + phase)) : 0;
        const idle = currentStatus === 'idle' ? 0.07 + 0.03 * Math.sin(i * 0.5 + phase) : 0.035;
        const length = Math.max(2, (idle + wave + energy) * (baseRadius * 0.42));
        const inner = baseRadius + 8;
        const outer = inner + length;
        const x1 = cx + Math.cos(angle) * inner;
        const y1 = cy + Math.sin(angle) * inner;
        const x2 = cx + Math.cos(angle) * outer;
        const y2 = cy + Math.sin(angle) * outer;

        ctx.strokeStyle = i % 5 === 0 ? `${colors[0]}${active ? 'c8' : '77'}` : `${colors[1]}${active ? '66' : '33'}`;
        ctx.lineWidth = i % 6 === 0 ? 2.4 : 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Inner breathing glow, stronger when the model speaks.
      const glowRadius = baseRadius - 10 + (active ? level * 12 : Math.sin(phase) * 2);
      const glow = ctx.createRadialGradient(cx, cy, glowRadius * 0.35, cx, cy, glowRadius);
      glow.addColorStop(0, `${colors[0]}22`);
      glow.addColorStop(0.65, `${colors[0]}12`);
      glow.addColorStop(1, `${colors[0]}00`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      if (active) {
        const ringRadius = baseRadius + 2 + Math.sin(phase * 2) * 2;
        ctx.beginPath();
        ctx.strokeStyle = `${colors[0]}55`;
        ctx.lineWidth = 1;
        ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
        ctx.stroke();
      }

      phase += 0.016;
      frameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      observer.disconnect();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [engineRef]);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
};
