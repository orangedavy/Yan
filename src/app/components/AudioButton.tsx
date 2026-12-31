import { useCallback, useState } from "react";
import { clipUrl, type PlayResult, playClip, playDevice } from "../audio.ts";
import { usePack } from "../pack-context.ts";

const MESSAGES: Partial<Record<PlayResult, string>> = {
  "no-voice":
    "No offline device voice for this language. Install one in your system speech settings.",
  unsupported: "This browser cannot read text aloud.",
  error: "Audio could not be played.",
};

/** Bundled practice clip when one exists, otherwise device TTS (labelled fallback). */
export function usePlayback(text: string, audioId?: string, rate?: number) {
  const { pack, meta, state } = usePack();
  const [message, setMessage] = useState("");
  const clip = audioId ? pack.audioManifest[audioId] : undefined;
  const playbackRate = rate ?? state.playbackRate;
  const play = useCallback(async () => {
    setMessage("");
    const result = clip
      ? await playClip(clipUrl(meta.path, clip), playbackRate)
      : await playDevice(text, meta.speechLang, playbackRate);
    setMessage(MESSAGES[result] ?? "");
  }, [clip, meta, playbackRate, text]);
  return {
    play,
    message,
    bundled: clip !== undefined,
    recording: clip?.source === "recording",
    playbackRate,
  };
}

interface Props {
  /** Target-language text, used for device TTS when no bundled clip exists. */
  text: string;
  audioId?: string | undefined;
  /** What is being played, for the accessible name (e.g. the English gloss). */
  label: string;
  rate?: number;
}

export function AudioButton({ text, audioId, label, rate }: Props) {
  const { play, message, bundled, recording, playbackRate } = usePlayback(text, audioId, rate);
  const source = recording
    ? "native speaker recording"
    : bundled
      ? "practice audio"
      : "device voice, fallback";
  const shortLabel = recording ? "Native speaker" : bundled ? "Practice audio" : "Fallback voice";
  return (
    <span className="audio">
      <button
        type="button"
        className="icon-button"
        onClick={play}
        aria-label={`Play “${label}” (${source}, ${playbackRate}×)`}
        data-audio-source={recording ? "recording" : bundled ? "bundled" : "device"}
      >
        <span aria-hidden="true">▶</span>
      </button>
      <span className="audio-source">{shortLabel}</span>
      <span role="status" className="audio-message">
        {message}
      </span>
    </span>
  );
}
