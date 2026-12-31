import { describe, expect, it } from "vitest";
import {
  type F0Frame,
  f0Track,
  fixOctaveJumps,
  ipaTone,
  pitchProblem,
  readPcm,
} from "../tools/audio-build/acoustics.ts";

/** 16-bit mono WAV of a sine glide from `fromHz` to `toHz`. */
function glide(fromHz: number, toHz: number, seconds = 0.5, rate = 24000): Buffer {
  const n = Math.round(seconds * rate);
  const data = Buffer.alloc(n * 2);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += (2 * Math.PI * (fromHz + ((toHz - fromHz) * i) / n)) / rate;
    data.writeInt16LE(Math.round(Math.sin(phase) * 12000), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const track = (hz: number[]): F0Frame[] => hz.map((f0, i) => ({ t: i / 100, f0 }));

describe("tone contour check", () => {
  it("reads tone from IPA diacritics", () => {
    expect([
      ipaTone("kʰâːw"),
      ipaTone("kʰǎːw"),
      ipaTone("kʰàːw"),
      ipaTone("náːm"),
      ipaTone("maː"),
    ]).toEqual(["falling", "rising", "low", "high", "mid"]);
  });

  it("detects a falling glide with the real pitch tracker", () => {
    const frames = f0Track(readPcm(glide(220, 120)));
    expect(pitchProblem(frames, { tone: "falling" })).toBeNull();
    expect(pitchProblem(frames, { tone: "rising" })).toMatch(/does not rise/);
  });

  it("accepts a rise-fall for falling and a dip-rise for rising; rejects flat", () => {
    const riseFall = track([150, 170, 190, 200, 195, 180, 160, 140, 125, 115, 110, 108]);
    const dipRise = track([130, 120, 112, 110, 112, 120, 135, 150, 165, 180, 190, 195]);
    const flat = track(Array.from({ length: 12 }, () => 180));
    expect(pitchProblem(riseFall, { tone: "falling" })).toBeNull();
    expect(pitchProblem(dipRise, { tone: "rising" })).toBeNull();
    expect(pitchProblem(flat, { tone: "falling" })).toMatch(/does not fall/);
  });

  it("folds tracker octave errors back onto the contour", () => {
    const fixed = fixOctaveJumps([10, 10.5, 22.6, 11, 11.2]);
    [10, 10.5, 10.6, 11, 11.2].forEach((v, i) => {
      expect(fixed[i]).toBeCloseTo(v);
    });
  });
});
