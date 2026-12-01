import React from 'react';
import {
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

/**
 * TopNavigationHeader — Adapts to the creative_direction palette:
 *  - Light Editorial (Reference 1): 5-6 horizontal progress pills with active indicator dot.
 *  - System Blueprint (Reference 2): Dark/Light header bar ("CIMOSPHERE 101 | SECTION | SCENE X/Y") + tag chips.
 *  - Dark Manim / Cosmic (Reference 3 & 4): Glowing formula/equation header + sleek progress track.
 */
export const TopNavigationHeader = ({
  palette,
  creativeDirection = {},
  scene = {},
  sceneIndex = 0,
  totalScenes = 6,
  topic = '',
}) => {
  const chips =
    Array.isArray(creativeDirection.top_chips) && creativeDirection.top_chips.length > 0
      ? creativeDirection.top_chips.slice(0, 5)
      : ['01 HOOK', '02 KONSEP', '03 MEKANISME', '04 ANALISIS', '05 SOLUSI'];

  const activeChipIdx = Math.min(chips.length - 1, sceneIndex);
  const pct = Math.min(100, Math.round(((sceneIndex + 1) / Math.max(1, totalScenes)) * 100));

  if (palette.id === 'editorial_warm_paper') {
    return (
      <div
        style={{
          position: 'absolute',
          top: 58,
          left: 48,
          right: 48,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between' }}>
          {chips.map((chip, idx) => {
            const isActive = idx === activeChipIdx;
            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  background: '#FFFFFF',
                  border: isActive ? '2.5px solid #0F172A' : '1.5px dashed #CBD5E1',
                  borderRadius: 12,
                  padding: '10px 12px',
                  position: 'relative',
                  boxShadow: isActive ? '0 6px 16px rgba(15,23,42,0.08)' : 'none',
                }}
              >
                <div
                  style={{
                    fontFamily: palette.fontMono,
                    fontSize: 15,
                    fontWeight: 800,
                    color: isActive ? '#0F172A' : '#64748B',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {chip}
                </div>
                {isActive && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 10,
                      right: 10,
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: '#EF4444',
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (palette.id === 'system_blueprint_light') {
    return (
      <div
        style={{
          position: 'absolute',
          top: 56,
          left: 48,
          right: 48,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          zIndex: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            background: '#FFFFFF',
            borderRadius: 14,
            border: '2px solid #CBD5E1',
            overflow: 'hidden',
            boxShadow: '0 8px 20px rgba(15,23,42,0.06)',
          }}
        >
          <div
            style={{
              background: '#0F172A',
              color: '#FFFFFF',
              padding: '14px 24px',
              fontFamily: palette.fontMono,
              fontWeight: 900,
              fontSize: 20,
              letterSpacing: 1,
            }}
          >
            ⊞ CIMOSPHERE 101
          </div>
          <div
            style={{
              flex: 1,
              padding: '14px 24px',
              textAlign: 'center',
              fontFamily: palette.fontMono,
              fontWeight: 700,
              fontSize: 20,
              color: '#334155',
            }}
          >
            {String(scene.section || scene.scene_type || 'BLUEPRINT').toUpperCase()}
          </div>
          <div
            style={{
              padding: '14px 24px',
              borderLeft: '1.5px solid #E2E8F0',
              fontFamily: palette.fontMono,
              fontWeight: 800,
              fontSize: 19,
              color: '#4F46E5',
            }}
          >
            0{sceneIndex + 1} / 0{totalScenes}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          {chips.map((c, idx) => (
            <div
              key={idx}
              style={{
                background: idx === activeChipIdx ? '#EEF2FF' : '#FFFFFF',
                border: idx === activeChipIdx ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                borderRadius: 8,
                padding: '6px 14px',
                fontFamily: palette.fontMono,
                fontSize: 14,
                fontWeight: 700,
                color: idx === activeChipIdx ? '#4F46E5' : '#64748B',
              }}
            >
              ○ {c}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Dark Manim / Cosmic / Cimosphere Blue header
  return (
    <div
      style={{
        position: 'absolute',
        top: 56,
        left: 52,
        right: 52,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        zIndex: 20,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: 'rgba(15, 23, 42, 0.85)',
            border: `2px solid ${palette.accentPrimary}`,
            borderRadius: 999,
            padding: '10px 24px',
            fontFamily: palette.fontMono,
            fontSize: 20,
            fontWeight: 800,
            color: palette.accentPrimary,
          }}
        >
          <span>🚀 CIMOSPHERE</span>
          <span style={{ opacity: 0.45 }}>|</span>
          <span style={{ color: palette.textPrimary }}>
            {String(scene.section || scene.scene_type || '').toUpperCase().replace('_SCENE', '')}
          </span>
        </div>
        <div
          style={{
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1.5px solid rgba(148, 163, 184, 0.35)',
            borderRadius: 999,
            padding: '10px 22px',
            fontFamily: palette.fontMono,
            fontSize: 20,
            fontWeight: 800,
            color: palette.accentSecondary,
          }}
        >
          SCENE 0{sceneIndex + 1}/0{totalScenes}
        </div>
      </div>
      <div
        style={{
          width: '100%',
          height: 8,
          background: 'rgba(255,255,255,0.12)',
          borderRadius: 999,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: `linear-gradient(90deg, ${palette.accentPrimary}, ${palette.accentSecondary})`,
          }}
        />
      </div>
    </div>
  );
};

/**
 * CimosphereCharacterStage — Renders the blue astronaut character with dynamic pose cutout,
 * animated floating/walking motion, AND a Cloud Speech Bubble above the character!
 */
export const CimosphereCharacterStage = ({
  scene = {},
  palette,
  compact = false,
  sideBySide = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const char = scene.character || {};

  if (char.visible === false) return null;

  const pop = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 13, stiffness: 120 },
  });

  const floatY = Math.sin(frame / 9) * 9;
  const tiltDeg = Math.sin(frame / 14) * 1.8;
  const spriteFile = char.sprite_file || 'explain-pose-no-bg.png';
  const speechText =
    char.speech_bubble ||
    scene.speech_bubble ||
    scene.on_screen_text ||
    (scene.narration ? scene.narration.split(/[.!?]/)[0] : '');

  const isRight = char.position !== 'left';

  if (sideBySide) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
          width: compact ? 290 : 340,
          position: 'relative',
          transform: `translateY(${floatY}px) scale(${interpolate(pop, [0, 1], [0.88, 1])})`,
        }}
      >
        {/* Cloud Speech Bubble Above Character */}
        {speechText && (
          <div
            style={{
              background: '#FFFFFF',
              color: '#0F172A',
              border: '3px solid #0F172A',
              borderRadius: 28,
              padding: '14px 20px',
              marginBottom: 14,
              fontSize: 21,
              fontWeight: 800,
              lineHeight: 1.28,
              textAlign: 'center',
              boxShadow: '0 12px 26px rgba(0,0,0,0.22)',
              position: 'relative',
              maxWidth: 320,
            }}
          >
            ☁️ “{speechText.slice(0, 72)}”
            <div
              style={{
                position: 'absolute',
                bottom: -14,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 20,
                height: 20,
                background: '#FFFFFF',
                borderRight: '3px solid #0F172A',
                borderBottom: '3px solid #0F172A',
                rotate: '45deg',
              }}
            />
          </div>
        )}

        <div
          style={{
            width: compact ? 260 : 310,
            height: compact ? 300 : 360,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            filter: 'drop-shadow(0 18px 28px rgba(0,0,0,0.35))',
            transform: `rotate(${tiltDeg}deg)`,
          }}
        >
          <Img
            src={staticFile(spriteFile)}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
            }}
          />
        </div>

        <div
          style={{
            marginTop: 6,
            background: palette.isLight ? '#0F172A' : 'rgba(15, 23, 42, 0.92)',
            border: `2px solid ${char.accent_color || palette.accentPrimary}`,
            color: '#F8FAFC',
            borderRadius: 999,
            padding: '6px 18px',
            fontFamily: palette.fontMono,
            fontSize: 16,
            fontWeight: 800,
          }}
        >
          {char.expression_emoji || '👨‍🚀'} {char.pose_label || 'CIMOSPHERE'}
        </div>
      </div>
    );
  }

  // Bottom Stage Banner layout
  return (
    <div
      style={{
        position: 'absolute',
        bottom: 245,
        left: 52,
        right: 52,
        height: compact ? 300 : 340,
        display: 'flex',
        flexDirection: isRight ? 'row-reverse' : 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 24,
        zIndex: 15,
      }}
    >
      {/* Astronaut Sprite */}
      <div
        style={{
          width: compact ? 275 : 315,
          height: compact ? 295 : 335,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `translateY(${floatY}px) rotate(${tiltDeg}deg)`,
          filter: 'drop-shadow(0 20px 32px rgba(0,0,0,0.42))',
          flexShrink: 0,
        }}
      >
        <Img
          src={staticFile(spriteFile)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
          }}
        />
      </div>

      {/* Cloud Speech Bubble & Action Callout */}
      <div
        style={{
          flex: 1,
          background: palette.isLight ? '#FFFFFF' : 'rgba(15, 23, 42, 0.92)',
          border: palette.isLight
            ? '3px solid #0F172A'
            : `2.5px solid ${char.accent_color || palette.accentPrimary}`,
          borderRadius: 32,
          padding: '24px 30px',
          boxShadow: palette.cardShadow,
          position: 'relative',
        }}
      >
        <div
          style={{
            display: 'inline-block',
            background: char.accent_color || palette.accentPrimary,
            color: '#0F172A',
            borderRadius: 999,
            padding: '5px 16px',
            fontFamily: palette.fontMono,
            fontSize: 16,
            fontWeight: 900,
            marginBottom: 10,
          }}
        >
          {char.expression_emoji || '👨‍🚀'} CIMOSPHERE · {char.expression_tag || 'AI ENGINEER'}
        </div>
        <div
          style={{
            fontSize: 28,
            fontWeight: 800,
            lineHeight: 1.32,
            color: palette.textPrimary,
          }}
        >
          “{speechText || scene.on_screen_text}”
        </div>
      </div>
    </div>
  );
};

/**
 * GeneratedAssetDisplay — Displays the local SVG / Hyperframes diagram or reference frame
 * generated by Module B Asset Engine.
 */
export const GeneratedAssetDisplay = ({ scene = {}, height = 430, style = {} }) => {
  const asset = scene.primary_asset;
  const srcUrl =
    asset && asset.data_uri
      ? asset.data_uri
      : asset && asset.public_rel_path
      ? staticFile(asset.public_rel_path)
      : null;

  if (!srcUrl) return null;

  return (
    <div
      style={{
        width: '100%',
        height,
        borderRadius: 26,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      <Img
        src={srcUrl}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
        }}
      />
    </div>
  );
};

/**
 * FloatingCaptionBar — Renders the Reference 1 & Reference 2 floating bottom pill caption
 * with dynamic yellow keyword highlight marker!
 */
export const FloatingCaptionBar = ({ text = '', palette }) => {
  if (!text) return null;
  const words = String(text).trim().split(/\s+/);
  const highlightIdx = Math.min(words.length - 1, Math.max(0, Math.floor(words.length / 2)));

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 92,
        left: 64,
        right: 64,
        display: 'flex',
        justifyContent: 'center',
        zIndex: 30,
      }}
    >
      <div
        style={{
          background: palette.captionBg,
          border: `3px solid ${palette.captionBorder}`,
          borderRadius: 24,
          padding: '18px 34px',
          boxShadow: '0 16px 38px rgba(0, 0, 0, 0.28)',
          fontSize: 34,
          fontWeight: 800,
          color: palette.captionText,
          textAlign: 'center',
          lineHeight: 1.3,
        }}
      >
        {words.map((w, idx) => {
          const isHighlighted = idx === highlightIdx || idx === highlightIdx + 1;
          return (
            <span
              key={idx}
              style={
                isHighlighted
                  ? {
                      background: palette.highlightBg,
                      color: palette.highlightText,
                      padding: '2px 10px',
                      borderRadius: 8,
                      margin: '0 4px',
                    }
                  : { margin: '0 4px' }
              }
            >
              {w}
            </span>
          );
        })}
      </div>
    </div>
  );
};
