"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type SampleId = "full-band" | "dry-rhythm" | "sala-a-mix";

interface SampleSpec {
  id: SampleId;
  title: string;
  spec: string;
  bpm: number;
  detail: string;
}

const SAMPLES: SampleSpec[] = [
  {
    id: "full-band",
    title: "Ensayo Full Band",
    spec: "118 BPM · Marshall JCM800 + Ampeg + Bateria",
    bpm: 118,
    detail: "Banda completa a volumen de tarima en Sala A.",
  },
  {
    id: "dry-rhythm",
    title: "Batería + Bajo Dry",
    spec: "96 BPM · Toma seca de sala · Sin reverb",
    bpm: 96,
    detail: "Respuesta directa de paneles rojos y piso de caucho.",
  },
  {
    id: "sala-a-mix",
    title: "Mezcla Sala A",
    spec: "108 BPM · UA Apollo + Focal Alpha 65",
    bpm: 108,
    detail: "Balance de mezcla con pegada y espacio controlado.",
  },
];

const BAR_COUNT = 16;

function createNoiseBuffer(ctx: AudioContext, seconds = 0.25): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function triggerKick(ctx: AudioContext, dest: AudioNode, time: number, punch = 1) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(140 * punch, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
  gain.gain.setValueAtTime(0.95, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.25);
}

function triggerSnare(ctx: AudioContext, dest: AudioNode, noiseBuf: AudioBuffer, time: number, bright = 1) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(1750 * bright, time);
  filter.Q.setValueAtTime(1.1, time);
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.6, time);
  nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(dest);
  noise.start(time);
  noise.stop(time + 0.17);

  const body = ctx.createOscillator();
  const bGain = ctx.createGain();
  body.type = "triangle";
  body.frequency.setValueAtTime(195, time);
  body.frequency.exponentialRampToValueAtTime(110, time + 0.09);
  bGain.gain.setValueAtTime(0.45, time);
  bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
  body.connect(bGain);
  bGain.connect(dest);
  body.start(time);
  body.stop(time + 0.12);
}

function triggerHat(ctx: AudioContext, dest: AudioNode, noiseBuf: AudioBuffer, time: number, accent = false) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.setValueAtTime(6800, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(accent ? 0.24 : 0.12, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + (accent ? 0.09 : 0.045));
  noise.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + 0.1);
}

function triggerBass(ctx: AudioContext, dest: AudioNode, time: number, freq: number, dur: number, drive = false) {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = drive ? "sawtooth" : "triangle";
  osc.frequency.setValueAtTime(freq, time);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(drive ? 520 : 340, time);
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(0.42, time + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}

function triggerChord(ctx: AudioContext, dest: AudioNode, time: number, freqs: number[], dur: number, crunch = true) {
  const filter = ctx.createBiquadFilter();
  filter.type = crunch ? "bandpass" : "lowpass";
  filter.frequency.setValueAtTime(crunch ? 1250 : 2100, time);
  filter.Q.setValueAtTime(crunch ? 0.9 : 0.7, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(crunch ? 0.22 : 0.16, time + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
  filter.connect(gain);
  gain.connect(dest);

  for (const f of freqs) {
    const osc = ctx.createOscillator();
    osc.type = crunch ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(f, time);
    osc.connect(filter);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }
}

export function MuestraSala() {
  const [selected, setSelected] = useState<SampleId>("full-band");
  const [playing, setPlaying] = useState(false);
  const [bars, setBars] = useState<number[]>(() => Array(BAR_COUNT).fill(0.08));
  const [dbText, setDbText] = useState("-inf dB");

  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const stepRef = useRef(0);

  const emitLevel = useCallback((level: number, active: boolean) => {
    window.dispatchEvent(
      new CustomEvent("dmente:audio-level", {
        detail: { level, active },
      })
    );
  }, []);

  const stopAudio = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (ctxRef.current) {
      ctxRef.current.close().catch(() => undefined);
      ctxRef.current = null;
    }
    analyserRef.current = null;
    setPlaying(false);
    setBars(Array(BAR_COUNT).fill(0.08));
    setDbText("-inf dB");
    emitLevel(0, false);
  }, [emitLevel]);

  const startSample = useCallback(
    (id: SampleId) => {
      stopAudio();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.62, ctx.currentTime);

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, ctx.currentTime);
      comp.ratio.setValueAtTime(6, ctx.currentTime);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;

      master.connect(comp);
      comp.connect(analyser);
      analyser.connect(ctx.destination);

      ctxRef.current = ctx;
      analyserRef.current = analyser;
      stepRef.current = 0;

      const noiseBuf = createNoiseBuffer(ctx, 0.25);
      const spec = SAMPLES.find((s) => s.id === id) || SAMPLES[0];
      const stepSec = 60 / spec.bpm / 4; // 16th note

      const scheduleStep = () => {
        if (!ctxRef.current) return;
        const t = ctx.currentTime + 0.03;
        const step = stepRef.current % 16;
        stepRef.current += 1;

        if (id === "full-band") {
          const bassNotes = [82.41, 82.41, 98.0, 110.0];
          const root = bassNotes[Math.floor((stepRef.current / 16) % bassNotes.length)];
          if (step === 0 || step === 6 || step === 8 || step === 14) triggerKick(ctx, master, t, 1.1);
          if (step === 4 || step === 12) triggerSnare(ctx, master, noiseBuf, t, 1.05);
          if (step % 2 === 0) triggerHat(ctx, master, noiseBuf, t, step === 2 || step === 10);
          if (step % 2 === 0) triggerBass(ctx, master, t, root, stepSec * 1.8, true);
          if (step === 0 || step === 8 || step === 12) {
            triggerChord(ctx, master, t, [root * 2, root * 3, root * 4], stepSec * 3.5, true);
          }
        } else if (id === "dry-rhythm") {
          const bassLine = [73.42, 73.42, 87.31, 98.0];
          const note = bassLine[Math.floor(step / 4) % bassLine.length];
          if (step === 0 || step === 3 || step === 8 || step === 11) triggerKick(ctx, master, t, 0.95);
          if (step === 4 || step === 12) triggerSnare(ctx, master, noiseBuf, t, 0.85);
          if (step % 2 === 0) triggerHat(ctx, master, noiseBuf, t, step % 4 === 0);
          if (step === 0 || step === 3 || step === 6 || step === 8 || step === 12 || step === 14) {
            triggerBass(ctx, master, t, note, stepSec * 1.7, false);
          }
        } else {
          // sala-a-mix
          const roots = [65.41, 73.42, 82.41, 98.0];
          const root = roots[Math.floor((stepRef.current / 16) % roots.length)];
          if (step === 0 || step === 7 || step === 8 || step === 10) triggerKick(ctx, master, t, 1.0);
          if (step === 4 || step === 12) triggerSnare(ctx, master, noiseBuf, t, 1.25);
          triggerHat(ctx, master, noiseBuf, t, step % 4 === 2);
          if (step % 4 === 0) triggerBass(ctx, master, t, root, stepSec * 3.6, false);
          if (step === 0 || step === 6 || step === 12) {
            triggerChord(ctx, master, t, [root * 3, root * 4, root * 5], stepSec * 4.5, false);
          }
        }
      };

      scheduleStep();
      timerRef.current = window.setInterval(scheduleStep, stepSec * 1000);
      setPlaying(true);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.fftSize);

      const meterLoop = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(freqData);
        analyserRef.current.getByteTimeDomainData(timeData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const v = (timeData[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        const level = Math.min(1, rms * 2.8);
        const db = rms > 0.0005 ? Math.max(-48, Math.round(20 * Math.log10(rms))) : -48;

        const nextBars: number[] = [];
        const stride = Math.max(1, Math.floor(freqData.length / BAR_COUNT));
        for (let i = 0; i < BAR_COUNT; i++) {
          const v = freqData[Math.min(freqData.length - 1, i * stride)] / 255;
          nextBars.push(Math.max(0.08, v));
        }

        setBars(nextBars);
        setDbText(db <= -48 ? "-48 dB" : `${db} dB`);
        emitLevel(level, true);
        rafRef.current = window.requestAnimationFrame(meterLoop);
      };
      rafRef.current = window.requestAnimationFrame(meterLoop);
    },
    [emitLevel, stopAudio]
  );

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const activeSpec = SAMPLES.find((s) => s.id === selected) || SAMPLES[0];

  return (
    <div className="d-audio" aria-label="Muestras sonoras de la Sala A">
      <div className="d-audio__head">
        <div>
          <p className="d-audio__kick">Previa sonora · Web Audio + WebGL</p>
          <h3 className="d-audio__title">Escucha el pulso de la Sala A</h3>
          <p className="d-audio__sub">
            Sintesis de referencia en vivo: al reproducir, el vumetro de la escena reacciona al nivel real.
          </p>
        </div>
        <div className="d-audio__meter" aria-hidden="true">
          <div className="d-audio__bars">
            {bars.map((v, i) => (
              <span
                key={i}
                className="d-audio__bar"
                style={{
                  transform: `scaleY(${v.toFixed(3)})`,
                  background: v > 0.72 ? "var(--ink)" : "var(--mag)",
                }}
              />
            ))}
          </div>
          <span className="d-audio__db">{playing ? dbText : "STANDBY"}</span>
        </div>
      </div>

      <div className="d-audio__grid" role="group" aria-label="Selector de muestra sonora">
        {SAMPLES.map((sample) => {
          const isCurrent = selected === sample.id;
          const isRunning = playing && isCurrent;
          return (
            <button
              key={sample.id}
              type="button"
              className={`d-audio__card${isCurrent ? " is-selected" : ""}${isRunning ? " is-playing" : ""}`}
              aria-pressed={isRunning}
              onClick={() => {
                setSelected(sample.id);
                if (isRunning) {
                  stopAudio();
                } else {
                  startSample(sample.id);
                }
              }}
            >
              <span className="d-audio__icon" aria-hidden="true">
                {isRunning ? (
                  <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor">
                    <rect x="4" y="4" width="12" height="12" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor">
                    <polygon points="5,3 17,10 5,17" />
                  </svg>
                )}
              </span>
              <span className="d-audio__meta">
                <strong>{sample.title}</strong>
                <small>{sample.spec}</small>
              </span>
              <span className="d-audio__state">{isRunning ? "Detener" : "Escuchar"}</span>
            </button>
          );
        })}
      </div>
      <p className="d-audio__foot" role="status" aria-live="polite">
        {playing
          ? `Reproduciendo: ${activeSpec.title} (${activeSpec.detail})`
          : `Seleccionada: ${activeSpec.title}. Pulsa una pista para activar el vumetro en vivo.`}
      </p>
    </div>
  );
}
