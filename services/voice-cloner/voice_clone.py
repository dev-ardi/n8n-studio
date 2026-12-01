#!/usr/bin/env python3
"""
Cimosphere Video Factory — Local OpenVoice v2 Tone Color Converter (100% Local, Free).
Converts Indonesian TTS narration (google-tts-id / edge-tts) into the user's own cloned voice
using a 1-2 minute reference recording stored in assets/voice/user_voice_reference.<ext>.

Key engineering design for NVIDIA GTX 1050 (4 GB VRAM):
  - Imports SynthesizerTrn & spectrogram_torch directly from openvoice (zero heavy text-cleaner deps).
  - Normalizes any input audio (.wav, .mp3, .m4a, .ogg, .flac) via ffmpeg-static to 22050 Hz mono WAV.
  - Strips silence from the 1-2 min reference via librosa.effects.split and averages speaker embeddings
    across voiced chunks, caching target_se by SHA-256 hash in services/voice-cloner/cache/.
  - Processes long narration (60-120s) in <= 25-second chunks with 40ms overlap crossfade so peak
    VRAM stays well under 1.5 GB on GTX 1050 (with automatic fallback to CPU if CUDA OOM occurs).
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
CLONER_DIR = Path(__file__).resolve().parent
OPENVOICE_REPO = CLONER_DIR / "OpenVoice"
CKPT_DIR = CLONER_DIR / "checkpoints_v2" / "converter"
CONFIG_PATH = CKPT_DIR / "config.json"
CKPT_PATH = CKPT_DIR / "checkpoint.pth"
CACHE_DIR = CLONER_DIR / "cache"
VOICE_ASSETS_DIR = ROOT_DIR / "assets" / "voice"
FFMPEG_BIN = ROOT_DIR / "services" / "video-worker" / "node_modules" / "ffmpeg-static" / "ffmpeg.exe"

if str(OPENVOICE_REPO) not in sys.path:
    sys.path.insert(0, str(OPENVOICE_REPO))

SUPPORTED_AUDIO_EXTS = (".wav", ".mp3", ".m4a", ".ogg", ".flac", ".aac", ".webm")


def find_default_reference() -> Path | None:
    env_ref = os.environ.get("VOICE_REFERENCE_PATH", "").strip()
    if env_ref:
        p = Path(env_ref)
        if p.is_file() and p.suffix.lower() in SUPPORTED_AUDIO_EXTS:
            return p

    if VOICE_ASSETS_DIR.is_dir():
        # Prefer user_voice_reference.* first
        for ext in SUPPORTED_AUDIO_EXTS:
            cand = VOICE_ASSETS_DIR / f"user_voice_reference{ext}"
            if cand.is_file():
                return cand
        # Otherwise pick first audio file in assets/voice/
        for item in sorted(VOICE_ASSETS_DIR.iterdir()):
            if item.is_file() and item.suffix.lower() in SUPPORTED_AUDIO_EXTS:
                return item
    return None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            chunk = f.read(1024 * 256)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def normalize_to_wav(src_path: Path, dst_wav: Path, sr: int = 22050, max_sec: int | None = None) -> None:
    ffmpeg = str(FFMPEG_BIN) if FFMPEG_BIN.is_file() else "ffmpeg"
    cmd = [ffmpeg, "-y", "-i", str(src_path)]
    if max_sec:
        cmd += ["-t", str(max_sec)]
    cmd += [
        "-vn",
        "-ar", str(sr),
        "-ac", "1",
        "-c:a", "pcm_s16le",
        str(dst_wav),
    ]
    subprocess.check_call(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def load_converter(device: str):
    import torch
    from openvoice import utils
    from openvoice.models import SynthesizerTrn

    hps = utils.get_hparams_from_file(str(CONFIG_PATH))
    model = SynthesizerTrn(
        len(getattr(hps, "symbols", [])),
        hps.data.filter_length // 2 + 1,
        n_speakers=hps.data.n_speakers,
        **hps.model,
    ).to(device)
    model.eval()
    ckpt = torch.load(str(CKPT_PATH), map_location=torch.device(device), weights_only=False)
    model.load_state_dict(ckpt["model"], strict=False)
    return model, hps


def extract_speaker_embedding(model, hps, audio_path: Path, device: str, cache_key: str | None = None):
    import librosa
    import numpy as np
    import torch
    from openvoice.mel_processing import spectrogram_torch

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = CACHE_DIR / f"se_{cache_key}.pth" if cache_key else None
    if cache_path and cache_path.is_file():
        return torch.load(str(cache_path), map_location=torch.device(device), weights_only=False), True

    sr = hps.data.sampling_rate
    with tempfile.TemporaryDirectory() as tmpdir:
        norm_wav = Path(tmpdir) / "ref_norm.wav"
        # Allow up to 150 seconds (2.5 minutes) of reference audio
        normalize_to_wav(audio_path, norm_wav, sr=sr, max_sec=150)
        y, _ = librosa.load(str(norm_wav), sr=sr)

    # Trim leading/trailing silence and keep active voiced intervals
    intervals = librosa.effects.split(y, top_db=28)
    if len(intervals) > 0:
        voiced = np.concatenate([y[s:e] for s, e in intervals])
    else:
        voiced = y

    if len(voiced) < sr * 1:
        voiced = y

    # Split into 10-second chunks so VRAM stays low even for a 2-minute sample
    chunk_len = sr * 10
    gs = []
    for start in range(0, len(voiced), chunk_len):
        seg = voiced[start : start + chunk_len]
        if len(seg) < sr * 1.5 and len(gs) > 0:
            continue
        t = torch.FloatTensor(seg).unsqueeze(0).to(device)
        spec = spectrogram_torch(
            t,
            hps.data.filter_length,
            hps.data.sampling_rate,
            hps.data.hop_length,
            hps.data.win_length,
            center=False,
        ).to(device)
        with torch.no_grad():
            g = model.ref_enc(spec.transpose(1, 2)).unsqueeze(-1)
            gs.append(g.detach())

    if not gs:
        raise RuntimeError("Could not extract speaker embedding from reference audio (audio too short or silent)")

    se = torch.stack(gs).mean(0)
    if cache_path:
        torch.save(se.cpu(), str(cache_path))
    return se, False


def convert_voice(
    reference_path: Path,
    source_path: Path,
    output_path: Path,
    tau: float = 0.3,
    force_cpu: bool = False,
) -> dict:
    import librosa
    import numpy as np
    import soundfile as sf
    import torch
    from openvoice.mel_processing import spectrogram_torch

    device = "cuda:0" if (not force_cpu and torch.cuda.is_available()) else "cpu"
    model, hps = load_converter(device)
    sr = hps.data.sampling_rate

    ref_hash = sha256_file(reference_path)[:16]
    tgt_se, cache_hit = extract_speaker_embedding(model, hps, reference_path, device, cache_key=ref_hash)
    src_se, _ = extract_speaker_embedding(model, hps, source_path, device, cache_key=None)

    with tempfile.TemporaryDirectory() as tmpdir:
        norm_src = Path(tmpdir) / "src_norm.wav"
        normalize_to_wav(source_path, norm_src, sr=sr)
        src_audio, _ = librosa.load(str(norm_src), sr=sr)

    # Chunked voice conversion (20s chunks with 0.04s crossfade) for GTX 1050 4GB VRAM safety
    chunk_samples = sr * 20
    overlap = int(sr * 0.04)
    out_chunks = []

    idx = 0
    total_len = len(src_audio)
    while idx < total_len:
        end = min(total_len, idx + chunk_samples)
        seg = src_audio[idx:end]
        if len(seg) < int(sr * 0.25):
            out_chunks.append(seg)
            break

        with torch.no_grad():
            y_t = torch.FloatTensor(seg).unsqueeze(0).to(device)
            spec = spectrogram_torch(
                y_t,
                hps.data.filter_length,
                hps.data.sampling_rate,
                hps.data.hop_length,
                hps.data.win_length,
                center=False,
            ).to(device)
            spec_lengths = torch.LongTensor([spec.size(-1)]).to(device)
            converted = (
                model.voice_conversion(
                    spec,
                    spec_lengths,
                    sid_src=src_se.to(device),
                    sid_tgt=tgt_se.to(device),
                    tau=tau,
                )[0][0, 0]
                .data.cpu()
                .float()
                .numpy()
            )

        out_chunks.append(converted)
        if end >= total_len:
            break
        idx = end - overlap

    # Crossfade concatenate chunks
    if len(out_chunks) == 1:
        final_audio = out_chunks[0]
    else:
        final_audio = out_chunks[0]
        for nxt in out_chunks[1:]:
            fade_n = min(overlap, len(final_audio), len(nxt))
            if fade_n > 0:
                fade_out = np.linspace(1.0, 0.0, fade_n, dtype=np.float32)
                fade_in = np.linspace(0.0, 1.0, fade_n, dtype=np.float32)
                blended = final_audio[-fade_n:] * fade_out + nxt[:fade_n] * fade_in
                final_audio = np.concatenate([final_audio[:-fade_n], blended, nxt[fade_n:]])
            else:
                final_audio = np.concatenate([final_audio, nxt])

    # Gentle peak normalization (-1 dB) to prevent clipping
    peak = float(np.max(np.abs(final_audio))) if len(final_audio) > 0 else 0.0
    if peak > 0.01:
        final_audio = (final_audio / peak) * 0.89

    output_path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(output_path), final_audio, sr)

    if device.startswith("cuda"):
        torch.cuda.empty_cache()

    return {
        "success": True,
        "engine": "OpenVoice v2 ToneColorConverter",
        "device": device,
        "tau": tau,
        "reference_path": str(reference_path),
        "reference_embedding_cached": cache_hit,
        "output_path": str(output_path),
        "sample_rate": sr,
        "duration_sec": round(len(final_audio) / sr, 2),
    }


def cmd_check() -> int:
    import torch

    ref = find_default_reference()
    ref_dur = None
    ref_cached = False
    if ref and ref.is_file():
        try:
            import librosa
            with tempfile.TemporaryDirectory() as tmpdir:
                tmp_wav = Path(tmpdir) / "probe.wav"
                normalize_to_wav(ref, tmp_wav, sr=22050)
                ref_dur = round(float(librosa.get_duration(path=str(tmp_wav))), 2)
            ref_hash = sha256_file(ref)[:16]
            ref_cached = (CACHE_DIR / f"se_{ref_hash}.pth").is_file()
        except Exception:
            pass

    ready = CONFIG_PATH.is_file() and CKPT_PATH.is_file() and OPENVOICE_REPO.is_dir()
    print(json.dumps({
        "success": True,
        "openvoice_v2_ready": ready,
        "checkpoint_exists": CKPT_PATH.is_file(),
        "checkpoint_bytes": CKPT_PATH.stat().st_size if CKPT_PATH.is_file() else 0,
        "cuda_available": torch.cuda.is_available(),
        "device": "cuda:0" if torch.cuda.is_available() else "cpu",
        "gpu_name": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "reference_exists": bool(ref and ref.is_file()),
        "reference_path": str(ref) if ref else None,
        "reference_duration_sec": ref_dur,
        "reference_embedding_cached": ref_cached,
        "voice_assets_dir": str(VOICE_ASSETS_DIR),
    }, indent=2))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Cimosphere OpenVoice v2 Local Voice Cloner")
    parser.add_argument("--check", action="store_true", help="Check OpenVoice v2 & reference readiness")
    parser.add_argument("--extract-se", action="store_true", help="Pre-extract and cache speaker embedding for reference audio")
    parser.add_argument("--reference", default="", help="Path to user 1-2 min reference audio (.wav/.mp3/.m4a/.ogg)")
    parser.add_argument("--source", default="", help="Path to source Indonesian TTS audio")
    parser.add_argument("--output", default="", help="Path to output cloned WAV")
    parser.add_argument("--tau", type=float, default=0.3, help="Tone conversion strength (default 0.3)")
    parser.add_argument("--cpu", action="store_true", help="Force CPU execution")
    args = parser.parse_args()

    if args.check:
        return cmd_check()

    ref_path = Path(args.reference) if args.reference else find_default_reference()
    if not ref_path or not ref_path.is_file():
        print(json.dumps({"success": False, "error": "Voice reference file not found in assets/voice/"}))
        return 1

    if args.extract_se:
        import torch
        device = "cuda:0" if (not args.cpu and torch.cuda.is_available()) else "cpu"
        model, hps = load_converter(device)
        ref_hash = sha256_file(ref_path)[:16]
        _, cached = extract_speaker_embedding(model, hps, ref_path, device, cache_key=ref_hash)
        print(json.dumps({
            "success": True,
            "reference_path": str(ref_path),
            "cache_key": ref_hash,
            "already_cached": cached,
            "device": device,
        }, indent=2))
        return 0

    if not args.source or not args.output:
        print(json.dumps({"success": False, "error": "--source and --output are required"}))
        return 1

    try:
        res = convert_voice(
            reference_path=ref_path,
            source_path=Path(args.source),
            output_path=Path(args.output),
            tau=args.tau,
            force_cpu=args.cpu,
        )
        print(json.dumps(res, indent=2))
        return 0
    except RuntimeError as e:
        if "out of memory" in str(e).lower() and not args.cpu:
            res = convert_voice(
                reference_path=ref_path,
                source_path=Path(args.source),
                output_path=Path(args.output),
                tau=args.tau,
                force_cpu=True,
            )
            res["fallback_to_cpu"] = True
            print(json.dumps(res, indent=2))
            return 0
        print(json.dumps({"success": False, "error": str(e)}))
        return 1
    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))
        return 1


if __name__ == "__main__":
    sys.exit(main())
