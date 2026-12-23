import { useEffect, useRef } from "react";

interface AudioMeterProps {
  active: boolean;
  analyser: AnalyserNode | null;
}

export function AudioMeter({ active, analyser }: AudioMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const bars = 36;
    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      const gap = 3;
      const barWidth = Math.max(2, (width - gap * (bars - 1)) / bars);
      const midY = height / 2;

      if (active && analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        for (let i = 0; i < bars; i++) {
          const sampleIndex = Math.floor((i / bars) * Math.min(freqData.length, 48));
          const norm = freqData[sampleIndex] / 255;
          const barHeight = Math.max(3, norm * (height - 4));
          const x = i * (barWidth + gap);
          ctx.fillStyle = norm > 0.12 ? "#0f766e" : "#94a3b8";
          ctx.beginPath();
          ctx.roundRect(x, midY - barHeight / 2, barWidth, barHeight, 2);
          ctx.fill();
        }
        rafId = requestAnimationFrame(draw);
      } else {
        for (let i = 0; i < bars; i++) {
          const x = i * (barWidth + gap);
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath();
          ctx.roundRect(x, midY - 1.5, barWidth, 3, 1.5);
          ctx.fill();
        }
      }
    };

    draw();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [active, analyser]);

  return (
    <canvas
      ref={canvasRef}
      width={220}
      height={28}
      className="h-7 w-[180px] sm:w-[220px]"
      aria-label={active ? "Live microphone input level" : "Microphone idle"}
    />
  );
}
