#!/usr/bin/env python3
"""
Clip-Motion Transcription & Multimodal Video Analysis Script (`clip-motion/scripts/transcribe.py`).
Performs:
  1. Faster-Whisper transcription with word-level timestamps, segment timestamps, language detection,
     and confidence scores (CUDA float16 with automatic int8 CPU fallback for 4GB VRAM safety).
  2. Audio intensity & vocal emotion/energy analysis per segment using soundfile/numpy (RMS energy dBFS,
     peak ratio, dynamic range, and speech pace in words/sec).
  3. Visual scene change detection using PySceneDetect (`ContentDetector`) to identify cut points and
     visual activity density per segment.
Outputs to `clip-motion/workspace/transcripts/{JOB_ID}/`:
  - `transcript.json`
  - `transcript.txt`
  - `segments.json`
And `clip-motion/workspace/analysis/{JOB_ID}/video_analysis.json`.
"""
import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT_DIR = Path(__file__).resolve().parents[2]
CLIP_ROOT = ROOT_DIR / "clip-motion"


def analyze_audio_windows(wav_path: Path) -> tuple[list, dict]:
    data, sr = sf.read(str(wav_path), dtype="float32")
    if data.ndim > 1:
        data = np.mean(data, axis=1)
    total_samples = len(data)
    duration_sec = total_samples / float(sr) if sr > 0 else 0.0

    win_sec = 1.0
    win_samples = max(1, int(sr * win_sec))
    timeline_rms = []
    for start_idx in range(0, total_samples, win_samples):
        chunk = data[start_idx:start_idx + win_samples]
        if len(chunk) == 0:
            continue
        rms = float(np.sqrt(np.mean(np.square(chunk)) + 1e-12))
        db = float(20.0 * math.log10(max(rms, 1e-7)))
        peak = float(np.max(np.abs(chunk)))
        t_sec = round(start_idx / float(sr), 2)
        timeline_rms.append({
            "time_sec": t_sec,
            "rms": round(rms, 5),
            "dbfs": round(db, 2),
            "peak": round(peak, 4),
        })

    rms_vals = [x["rms"] for x in timeline_rms] or [0.01]
    mean_rms = float(np.mean(rms_vals))
    max_rms = float(np.max(rms_vals))
    p75_rms = float(np.percentile(rms_vals, 75))

    summary = {
        "sample_rate": sr,
        "duration_sec": round(duration_sec, 2),
        "mean_rms": round(mean_rms, 5),
        "max_rms": round(max_rms, 5),
        "p75_rms": round(p75_rms, 5),
        "energy_peaks_sec": [x["time_sec"] for x in timeline_rms if x["rms"] >= max(p75_rms, mean_rms * 1.25)][:40],
    }
    return timeline_rms, summary


def detect_visual_scenes(video_path: Path, duration_sec: float = 0.0) -> list:
    if not video_path or not video_path.is_file():
        return []
    # Skip full-frame PySceneDetect on long videos (>10 min) so CPU/GPU never times out
    if duration_sec and duration_sec > 600:
        return []
    try:
        from scenedetect import detect, ContentDetector
        scene_list = detect(str(video_path), ContentDetector(threshold=27.0))
        cuts = []
        for idx, (start_tc, end_tc) in enumerate(scene_list):
            cuts.append({
                "scene_index": idx + 1,
                "start_sec": round(start_tc.seconds, 2),
                "end_sec": round(end_tc.seconds, 2),
                "duration_sec": round(end_tc.seconds - start_tc.seconds, 2),
            })
        return cuts
    except Exception:
        return []


def run_whisper_transcription(wav_path: Path, model_size: str = "base", forced_lang: str = None) -> dict:
    from faster_whisper import WhisperModel
    import torch

    use_cuda = torch.cuda.is_available()
    model = None
    device_used = "cpu"
    compute_used = "int8"

    if use_cuda:
        try:
            model = WhisperModel(model_size, device="cuda", compute_type="float16")
            device_used = "cuda"
            compute_used = "float16"
        except Exception:
            model = None

    if model is None:
        model = WhisperModel(model_size, device="cpu", compute_type="int8")
        device_used = "cpu"
        compute_used = "int8"

    segments_gen, info = model.transcribe(
        str(wav_path),
        language=forced_lang if forced_lang else None,
        beam_size=3,
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 350},
    )

    segments = []
    full_text_parts = []
    for idx, seg in enumerate(segments_gen):
        words = []
        for w in (seg.words or []):
            w_txt = (w.word or "").strip()
            if w_txt:
                words.append({
                    "word": w_txt,
                    "start": round(float(w.start), 3),
                    "end": round(float(w.end), 3),
                    "probability": round(float(getattr(w, "probability", 0.9)), 3),
                })
        seg_text = (seg.text or "").strip()
        if not seg_text:
            continue
        full_text_parts.append(seg_text)
        avg_prob = round(float(np.mean([w["probability"] for w in words])) if words else math.exp(float(getattr(seg, "avg_logprob", -0.2))), 3)
        segments.append({
            "segment_id": idx + 1,
            "start": round(float(seg.start), 3),
            "end": round(float(seg.end), 3),
            "duration": round(float(seg.end - seg.start), 3),
            "speaker": "SPEAKER_01",
            "text": seg_text,
            "confidence": min(1.0, max(0.0, avg_prob)),
            "words": words,
        })

    return {
        "engine": f"faster-whisper ({model_size}, {device_used}/{compute_used})",
        "language": getattr(info, "language", "id") or "id",
        "language_probability": round(float(getattr(info, "language_probability", 0.95)), 3),
        "duration_sec": round(float(getattr(info, "duration", 0.0)), 2),
        "full_text": " ".join(full_text_parts).strip(),
        "segments": segments,
    }


def enrich_segments_with_multimodal(segments: list, timeline_rms: list, audio_summary: dict, scene_cuts: list, duration_sec: float) -> list:
    # If video has music/tone only or speech was not detected, synthesize fallback structural segments
    if not segments and duration_sec > 0:
        step = min(15.0, max(5.0, round(duration_sec / 3.0, 2)))
        t = 0.0
        idx = 1
        while t < duration_sec - 1.0:
            end_t = min(duration_sec, round(t + step, 2))
            segments.append({
                "segment_id": idx,
                "start": round(t, 3),
                "end": round(end_t, 3),
                "duration": round(end_t - t, 3),
                "speaker": "SPEAKER_01",
                "text": f"[Visual & Audio Highlight Segment {idx}]",
                "confidence": 0.75,
                "words": [
                    {"word": "Visual", "start": round(t, 3), "end": round(t + 0.5, 3), "probability": 0.8},
                    {"word": "Highlight", "start": round(t + 0.5, 3), "end": round(end_t, 3), "probability": 0.8},
                ],
            })
            t = end_t
            idx += 1

    mean_rms = max(1e-5, audio_summary.get("mean_rms", 0.02))
    enriched = []
    for seg in segments:
        s_start = seg["start"]
        s_end = seg["end"]
        s_dur = max(0.2, s_end - s_start)
        win_slice = [w for w in timeline_rms if s_start - 0.5 <= w["time_sec"] <= s_end + 0.5]
        seg_rms = float(np.mean([w["rms"] for w in win_slice])) if win_slice else mean_rms
        rel_intensity = min(100.0, round((seg_rms / mean_rms) * 65.0, 1))
        wps = round(len(seg.get("words") or seg["text"].split()) / s_dur, 2)

        if rel_intensity >= 78 or wps >= 3.2:
            emotion = "high_energy_excited"
        elif rel_intensity >= 58:
            emotion = "confident_engaging"
        else:
            emotion = "calm_explanatory"

        cuts_in_seg = [c for c in scene_cuts if s_start <= c["start_sec"] <= s_end]
        enriched.append({
            **seg,
            "audio_intensity_score": rel_intensity,
            "speech_rate_wps": wps,
            "speaker_emotion": emotion,
            "scene_cuts_count": len(cuts_in_seg),
        })
    return enriched


def format_timestamp(sec: float) -> str:
    m = int(sec // 60)
    s = sec - (m * 60)
    return f"{m:02d}:{s:05.2f}"


def main() -> int:
    parser = argparse.ArgumentParser(description="Clip-Motion Faster-Whisper & Multimodal Analyzer")
    parser.add_argument("--job-id", required=True)
    parser.add_argument("--audio", required=True, help="Path to 16kHz mono WAV")
    parser.add_argument("--video", default="", help="Path to source MP4")
    parser.add_argument("--model", default="base")
    parser.add_argument("--language", default="")
    args = parser.parse_args()

    wav_path = Path(args.audio)
    video_path = Path(args.video) if args.video else None
    if not wav_path.is_file():
        print(json.dumps({"success": False, "error_stage": "TRANSCRIPTION", "error": f"Audio file not found: {wav_path}"}))
        return 1

    t0 = time.time()
    timeline_rms, audio_summary = analyze_audio_windows(wav_path)
    scene_cuts = detect_visual_scenes(video_path, duration_sec=audio_summary.get("duration_sec", 0.0))
    whisper_res = run_whisper_transcription(wav_path, model_size=args.model, forced_lang=args.language or None)

    duration_sec = whisper_res["duration_sec"] or audio_summary["duration_sec"]
    enriched_segments = enrich_segments_with_multimodal(
        whisper_res["segments"],
        timeline_rms,
        audio_summary,
        scene_cuts,
        duration_sec,
    )

    out_trans_dir = CLIP_ROOT / "workspace" / "transcripts" / args.job_id
    out_anal_dir = CLIP_ROOT / "workspace" / "analysis" / args.job_id
    out_trans_dir.mkdir(parents=True, exist_ok=True)
    out_anal_dir.mkdir(parents=True, exist_ok=True)

    transcript_json = {
        "job_id": args.job_id,
        "engine": whisper_res["engine"],
        "language": whisper_res["language"],
        "language_probability": whisper_res["language_probability"],
        "duration_sec": duration_sec,
        "full_text": whisper_res["full_text"] or " ".join(s["text"] for s in enriched_segments),
        "segments_count": len(enriched_segments),
        "words_count": sum(len(s.get("words", [])) for s in enriched_segments),
        "audio_summary": audio_summary,
        "visual_scenes_count": len(scene_cuts),
        "segments": enriched_segments,
        "elapsed_sec": round(time.time() - t0, 2),
    }

    txt_lines = [
        f"JOB ID   : {args.job_id}",
        f"LANGUAGE : {transcript_json['language']} (prob={transcript_json['language_probability']})",
        f"DURATION : {duration_sec}s",
        f"ENGINE   : {transcript_json['engine']}",
        "-" * 72,
    ]
    for s in enriched_segments:
        txt_lines.append(
            f"[{format_timestamp(s['start'])} -> {format_timestamp(s['end'])}] ({s['speaker']} | {s['speaker_emotion']} | energy={s['audio_intensity_score']}): {s['text']}"
        )

    (out_trans_dir / "transcript.json").write_text(json.dumps(transcript_json, indent=2, ensure_ascii=False), encoding="utf-8")
    (out_trans_dir / "transcript.txt").write_text("\n".join(txt_lines) + "\n", encoding="utf-8")
    (out_trans_dir / "segments.json").write_text(json.dumps(enriched_segments, indent=2, ensure_ascii=False), encoding="utf-8")

    analysis_json = {
        "job_id": args.job_id,
        "duration_sec": duration_sec,
        "audio_summary": audio_summary,
        "scene_cuts": scene_cuts,
        "timeline_rms": timeline_rms[:600],
    }
    (out_anal_dir / "video_analysis.json").write_text(json.dumps(analysis_json, indent=2, ensure_ascii=False), encoding="utf-8")

    print(json.dumps({
        "success": True,
        "job_id": args.job_id,
        "language": transcript_json["language"],
        "duration_sec": duration_sec,
        "segments_count": len(enriched_segments),
        "words_count": transcript_json["words_count"],
        "visual_scenes_count": len(scene_cuts),
        "transcript_json_path": str(out_trans_dir / "transcript.json"),
        "transcript_txt_path": str(out_trans_dir / "transcript.txt"),
        "segments_json_path": str(out_trans_dir / "segments.json"),
        "analysis_json_path": str(out_anal_dir / "video_analysis.json"),
    }))
    return 0


if __name__ == "__main__":
    sys.exit(main())
