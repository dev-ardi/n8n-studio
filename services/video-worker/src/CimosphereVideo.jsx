import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { getPalette } from './design-system/tokens';
import {
  TopNavigationHeader,
  FloatingCaptionBar,
} from './scene-renderers/SharedPrimitives';
import {
  SCENE_RENDERER_MAP,
  IllustrationScene,
} from './scene-renderers/SceneRenderers';

/**
 * Module D — Dynamic Scene Composer Entry Point
 * Backward-compatible with CimosphereSceneCard and CimosphereVideo compositions in Root.jsx,
 * while dynamically dispatching across all 14 modular scene renderers and 5 design palettes.
 */
export const CimosphereSceneCard = ({
  sceneIndex = 0,
  totalScenes = 6,
  topic = '',
  hook = '',
  cta = '',
  scene = {},
  creativeDirection = {},
  progressRatio = null,
}) => {
  const paletteName =
    (scene && scene.color_palette) ||
    (creativeDirection && creativeDirection.color_palette) ||
    'cimosphere_blue';
  const palette = getPalette(paletteName, sceneIndex);

  const sceneType = (scene && scene.scene_type) || 'illustration_scene';
  const SceneComponent = SCENE_RENDERER_MAP[sceneType] || IllustrationScene;

  // Extract a clean short phrase for the bottom floating caption pill (Reference 1 & 2 style)
  const narrSentences = String(scene.narration || scene.on_screen_text || topic)
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
  const captionSnippet = String(narrSentences[0] || scene.on_screen_text || '')
    .split(/\s+/)
    .slice(0, 7)
    .join(' ');

  return (
    <AbsoluteFill
      style={{
        background: palette.bgGradient,
        fontFamily: palette.fontBody,
        color: palette.textPrimary,
        overflow: 'hidden',
      }}
    >
      {/* Subtle Graph / Blueprint / Tech Grid Overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `linear-gradient(${palette.gridColor} 1.5px, transparent 1.5px), linear-gradient(90deg, ${palette.gridColor} 1.5px, transparent 1.5px)`,
          backgroundSize: palette.gridSize,
          pointerEvents: 'none',
        }}
      />

      {/* Top Navigation & Progress Header */}
      <TopNavigationHeader
        palette={palette}
        creativeDirection={creativeDirection}
        scene={scene}
        sceneIndex={sceneIndex}
        totalScenes={totalScenes}
        topic={topic}
      />

      {/* Dynamic Modular Scene Renderer */}
      <SceneComponent
        scene={scene}
        palette={palette}
        topic={topic}
        hook={hook}
        cta={cta}
        sceneIndex={sceneIndex}
        totalScenes={totalScenes}
        progressRatio={progressRatio}
      />

      {/* Floating Bottom Caption Pill with Active Keyword Highlight */}
      <FloatingCaptionBar text={captionSnippet} palette={palette} />
    </AbsoluteFill>
  );
};

export const CimosphereVideo = ({
  topic = 'Bagaimana AI Agent Bekerja?',
  hook = '',
  cta = 'Ikuti Cimosphere untuk belajar AI',
  durationSec = 90,
  creativeDirection = {},
  scenes = [],
  subtitles = [],
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const currentTimeSec = frame / fps;

  const validScenes =
    Array.isArray(scenes) && scenes.length > 0
      ? scenes
      : [
          {
            scene_id: 'scene_001',
            scene_type: 'hero_scene',
            duration_sec: durationSec,
            on_screen_text: topic,
            narration: hook || topic,
          },
        ];

  let elapsed = 0;
  let activeIndex = 0;
  for (let i = 0; i < validScenes.length; i++) {
    const d = Number(
      validScenes[i].duration_seconds ||
        validScenes[i].duration_sec ||
        durationSec / validScenes.length
    );
    if (currentTimeSec >= elapsed && currentTimeSec < elapsed + d) {
      activeIndex = i;
      break;
    }
    elapsed += d;
    activeIndex = i;
  }

  return (
    <AbsoluteFill>
      <CimosphereSceneCard
        sceneIndex={activeIndex}
        totalScenes={validScenes.length}
        topic={topic}
        hook={hook}
        cta={cta}
        scene={validScenes[activeIndex]}
        creativeDirection={creativeDirection}
        progressRatio={frame / Math.max(1, durationInFrames)}
      />
    </AbsoluteFill>
  );
};
