import React from 'react';
import {
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  CimosphereCharacterStage,
  GeneratedAssetDisplay,
} from './SharedPrimitives';

function useEntrance(delay = 0) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 14, stiffness: 110 },
  });
}

/**
 * 1. HeroScene (hero_scene)
 * Inspired by Reference 1 & Reference 3 openings: dramatic focal headline/formula + visual centerpiece + character.
 */
export const HeroScene = ({ scene, palette, topic, hook }) => {
  const ent = useEntrance(0);
  return (
    <div style={{ position: 'absolute', top: 175, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          textAlign: 'center',
          transform: `translateY(${interpolate(ent, [0, 1], [28, 0])}px)`,
          opacity: ent,
          marginBottom: 24,
        }}
      >
        <div
          style={{
            display: 'inline-block',
            background: palette.isLight ? '#0F172A' : 'rgba(56, 189, 248, 0.16)',
            color: palette.isLight ? '#FFFFFF' : palette.accentPrimary,
            border: `2px solid ${palette.accentPrimary}`,
            borderRadius: 999,
            padding: '8px 26px',
            fontFamily: palette.fontMono,
            fontSize: 20,
            fontWeight: 800,
            marginBottom: 16,
          }}
        >
          ⚡ {scene.formula_or_metric || 'CIMOSPHERE CORE INSIGHT'}
        </div>
        <div
          style={{
            fontFamily: palette.fontHeading,
            fontSize: 64,
            fontWeight: 900,
            lineHeight: 1.12,
            color: palette.textPrimary,
            marginBottom: 14,
          }}
        >
          {scene.on_screen_text || topic}
        </div>
        <div
          style={{
            fontSize: 28,
            fontWeight: 500,
            color: palette.textSecondary,
            maxWidth: 880,
            margin: '0 auto',
            lineHeight: 1.38,
          }}
        >
          {scene.narration || hook}
        </div>
      </div>

      <GeneratedAssetDisplay scene={scene} height={470} />
      <CimosphereCharacterStage scene={scene} palette={palette} compact />
    </div>
  );
};

/**
 * 2. CharacterScene (character_scene)
 * Character-driven storytelling with giant expressive astronaut + cloud bubble + key insight cards.
 */
export const CharacterScene = ({ scene, palette, topic }) => {
  const ent = useEntrance(2);
  const bullets =
    Array.isArray(scene.bullet_points) && scene.bullet_points.length > 0
      ? scene.bullet_points
      : [scene.narration];

  return (
    <div style={{ position: 'absolute', top: 180, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          fontFamily: palette.fontHeading,
          fontSize: 54,
          fontWeight: 900,
          color: palette.textPrimary,
          lineHeight: 1.16,
          marginBottom: 24,
        }}
      >
        {scene.on_screen_text || topic}
      </div>

      <div style={{ display: 'flex', gap: 28, alignItems: 'center', marginTop: 20 }}>
        <CimosphereCharacterStage scene={scene} palette={palette} sideBySide />

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {bullets.slice(0, 3).map((b, i) => (
            <div
              key={i}
              style={{
                background: palette.cardBg,
                border: `2.5px solid ${palette.cardBorder}`,
                borderRadius: 24,
                padding: '24px 28px',
                boxShadow: palette.cardShadow,
                transform: `translateX(${interpolate(ent, [0, 1], [35, 0])}px)`,
              }}
            >
              <div
                style={{
                  fontFamily: palette.fontMono,
                  fontSize: 17,
                  fontWeight: 800,
                  color: palette.accentPrimary,
                  marginBottom: 6,
                }}
              >
                POIN KUNCI 0{i + 1}
              </div>
              <div
                style={{
                  fontSize: 27,
                  fontWeight: 700,
                  color: palette.textPrimary,
                  lineHeight: 1.34,
                }}
              >
                {b}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ marginTop: 28 }}>
        <GeneratedAssetDisplay scene={scene} height={360} />
      </div>
    </div>
  );
};

/**
 * 3. FullVisualScene (full_visual_scene)
 * Inspired by Reference 3 & 4 (3Blue1Brown / Manim / Hyperframes):
 * Glowing equation at top, full-canvas vector diagram/neural net in center, minimal clutter.
 */
export const FullVisualScene = ({ scene, palette }) => {
  return (
    <div
      style={{
        position: 'absolute',
        top: 175,
        left: 48,
        right: 48,
        bottom: 220,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <div
          style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontStyle: 'italic',
            fontSize: 62,
            fontWeight: 700,
            color: palette.accentPrimary,
            letterSpacing: 1,
            marginBottom: 14,
            textShadow: palette.isLight ? 'none' : '0 0 28px rgba(56, 189, 248, 0.45)',
          }}
        >
          {scene.formula_or_metric || 'σ(W · x + b) = y'}
        </div>
        <div
          style={{
            fontSize: 40,
            fontWeight: 900,
            color: palette.textPrimary,
          }}
        >
          {scene.on_screen_text}
        </div>
      </div>

      <GeneratedAssetDisplay scene={scene} height={680} />

      <div
        style={{
          background: palette.cardBg,
          border: `2px solid ${palette.cardBorder}`,
          borderRadius: 24,
          padding: '22px 32px',
          fontSize: 27,
          fontWeight: 600,
          color: palette.textSecondary,
          textAlign: 'center',
          lineHeight: 1.4,
          width: '100%',
        }}
      >
        {scene.narration}
      </div>
    </div>
  );
};

/**
 * 4. IllustrationScene (illustration_scene)
 * Rich concept illustration + side-by-side character pointing at the visual concept.
 */
export const IllustrationScene = ({ scene, palette }) => {
  return (
    <div style={{ position: 'absolute', top: 175, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          fontFamily: palette.fontHeading,
          fontSize: 52,
          fontWeight: 900,
          color: palette.textPrimary,
          marginBottom: 12,
        }}
      >
        {scene.on_screen_text}
      </div>
      <div
        style={{
          fontSize: 27,
          color: palette.textSecondary,
          lineHeight: 1.4,
          marginBottom: 22,
        }}
      >
        {scene.narration}
      </div>

      <div
        style={{
          background: palette.cardBg,
          border: `2.5px solid ${palette.cardBorder}`,
          borderRadius: 30,
          padding: 20,
          boxShadow: palette.cardShadow,
        }}
      >
        <GeneratedAssetDisplay scene={scene} height={470} />
      </div>

      <CimosphereCharacterStage scene={scene} palette={palette} compact />
    </div>
  );
};

/**
 * 5. DiagramScene (diagram_scene)
 * Technical architecture / scientific diagram with formula pill + character stage.
 */
export const DiagramScene = ({ scene, palette }) => {
  return (
    <div style={{ position: 'absolute', top: 175, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 14,
        }}
      >
        <div
          style={{
            fontFamily: palette.fontHeading,
            fontSize: 46,
            fontWeight: 900,
            color: palette.textPrimary,
          }}
        >
          {scene.on_screen_text}
        </div>
        <div
          style={{
            background: palette.accentPrimary,
            color: '#0F172A',
            padding: '8px 20px',
            borderRadius: 12,
            fontFamily: palette.fontMono,
            fontWeight: 900,
            fontSize: 20,
          }}
        >
          {scene.formula_or_metric || 'ARCHITECTURE'}
        </div>
      </div>

      <div
        style={{
          background: palette.cardBg,
          border: `2.5px solid ${palette.cardBorder}`,
          borderRadius: 28,
          padding: 18,
          boxShadow: palette.cardShadow,
          marginBottom: 20,
        }}
      >
        <GeneratedAssetDisplay scene={scene} height={500} />
      </div>

      <CimosphereCharacterStage scene={scene} palette={palette} compact />
    </div>
  );
};

/**
 * 6. InfographicScene (infographic_scene)
 * Inspired by Reference 1 (Runway editorial layout):
 * Large editorial title at top, visual track in middle, metric card on bottom-left + character on bottom-right!
 */
export const InfographicScene = ({ scene, palette }) => {
  return (
    <div style={{ position: 'absolute', top: 165, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          textAlign: 'center',
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: 74,
          fontWeight: 700,
          color: palette.textPrimary,
          marginBottom: 18,
        }}
      >
        {scene.on_screen_text}
      </div>

      <GeneratedAssetDisplay scene={scene} height={460} />

      <div
        style={{
          marginTop: 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
        }}
      >
        <div
          style={{
            flex: 1,
            background: palette.cardBg,
            border: `2.5px solid ${palette.cardBorder}`,
            borderRadius: 28,
            padding: '28px 32px',
            boxShadow: palette.cardShadow,
          }}
        >
          <div
            style={{
              fontFamily: palette.fontMono,
              fontSize: 18,
              fontWeight: 800,
              color: palette.accentPrimary,
              letterSpacing: 1.5,
              marginBottom: 10,
            }}
          >
            📊 RINGKASAN INFOGRAFIS
          </div>
          <div
            style={{
              fontSize: 27,
              fontWeight: 600,
              color: palette.textPrimary,
              lineHeight: 1.4,
            }}
          >
            {scene.narration}
          </div>
        </div>

        <CimosphereCharacterStage scene={scene} palette={palette} sideBySide compact />
      </div>
    </div>
  );
};

/**
 * 7. ComparisonScene (comparison_scene)
 * Side-by-side comparison cards (e.g., AI Biasa vs AI Agent, Shallow Work vs Deep Work, Bintang Stabil vs Lubang Hitam).
 */
export const ComparisonScene = ({ scene, palette }) => {
  const cmp = scene.comparison || {
    left_title: 'PENDEKATAN LAMA',
    left_badge: '❌ KONVENSIONAL',
    left_points: ['Proses manual lambat', 'Rawan kesalahan', 'Output terbatas'],
    right_title: 'PENDEKATAN BARU',
    right_badge: '✅ OTOMATIS & FOKUS',
    right_points: ['Terstruktur & mandiri', 'Presisi tinggi', 'Hasil kerja nyata'],
  };

  return (
    <div style={{ position: 'absolute', top: 175, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          fontFamily: palette.fontHeading,
          fontSize: 50,
          fontWeight: 900,
          color: palette.textPrimary,
          textAlign: 'center',
          marginBottom: 24,
        }}
      >
        {scene.on_screen_text}
      </div>

      <div style={{ display: 'flex', gap: 24, height: 560 }}>
        {/* Left Card */}
        <div
          style={{
            flex: 1,
            background: palette.cardBg,
            border: '3px solid #EF4444',
            borderRadius: 28,
            padding: '30px 28px',
            boxShadow: palette.cardShadow,
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}
        >
          <div
            style={{
              display: 'inline-block',
              alignSelf: 'flex-start',
              background: 'rgba(239, 68, 68, 0.16)',
              color: '#EF4444',
              borderRadius: 999,
              padding: '6px 18px',
              fontFamily: palette.fontMono,
              fontSize: 18,
              fontWeight: 900,
            }}
          >
            {cmp.left_badge}
          </div>
          <div style={{ fontSize: 32, fontWeight: 900, color: palette.textPrimary }}>
            {cmp.left_title}
          </div>
          {(cmp.left_points || []).map((pt, i) => (
            <div
              key={i}
              style={{
                fontSize: 25,
                color: palette.textSecondary,
                lineHeight: 1.38,
                padding: '14px 16px',
                background: palette.isLight ? '#FEF2F2' : 'rgba(239,68,68,0.08)',
                borderRadius: 16,
              }}
            >
              • {pt}
            </div>
          ))}
        </div>

        {/* Right Card */}
        <div
          style={{
            flex: 1,
            background: palette.cardBg,
            border: '3px solid #10B981',
            borderRadius: 28,
            padding: '30px 28px',
            boxShadow: palette.cardShadow,
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}
        >
          <div
            style={{
              display: 'inline-block',
              alignSelf: 'flex-start',
              background: 'rgba(16, 185, 129, 0.18)',
              color: '#10B981',
              borderRadius: 999,
              padding: '6px 18px',
              fontFamily: palette.fontMono,
              fontSize: 18,
              fontWeight: 900,
            }}
          >
            {cmp.right_badge}
          </div>
          <div style={{ fontSize: 32, fontWeight: 900, color: palette.textPrimary }}>
            {cmp.right_title}
          </div>
          {(cmp.right_points || []).map((pt, i) => (
            <div
              key={i}
              style={{
                fontSize: 25,
                color: palette.textPrimary,
                fontWeight: 600,
                lineHeight: 1.38,
                padding: '14px 16px',
                background: palette.isLight ? '#ECFDF5' : 'rgba(16,185,129,0.12)',
                borderRadius: 16,
              }}
            >
              ✓ {pt}
            </div>
          ))}
        </div>
      </div>

      <CimosphereCharacterStage scene={scene} palette={palette} compact />
    </div>
  );
};

/**
 * 8. ProcessScene (process_scene)
 * Directly modeled on Reference 2 (System Design 101):
 * Character stands on the left side with a rule/speech box above, while on the right side
 * are 3 vertical numbered workflow cards connected by downward arrows!
 */
export const ProcessScene = ({ scene, palette }) => {
  const steps =
    Array.isArray(scene.bullet_points) && scene.bullet_points.length >= 2
      ? scene.bullet_points.slice(0, 3)
      : [
          'TAHAP 1: Input & Analisis Konteks',
          'TAHAP 2: Perencanaan & Eksekusi Sistem',
          'TAHAP 3: Evaluasi & Hasil Akhir',
        ];

  return (
    <div style={{ position: 'absolute', top: 185, left: 48, right: 48, bottom: 230 }}>
      <div style={{ display: 'flex', gap: 28, height: '100%', alignItems: 'center' }}>
        {/* Left Column: Character + Rule Box (Reference 2 layout) */}
        <CimosphereCharacterStage
          scene={{
            ...scene,
            character: { ...(scene.character || {}), position: 'left', visible: true },
          }}
          palette={palette}
          sideBySide
        />

        {/* Right Column: Vertical Step Cards connected by arrows */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div
            style={{
              fontFamily: palette.fontHeading,
              fontSize: 42,
              fontWeight: 900,
              color: palette.textPrimary,
              marginBottom: 6,
            }}
          >
            {scene.on_screen_text}
          </div>

          {steps.map((st, idx) => (
            <React.Fragment key={idx}>
              <div
                style={{
                  background: palette.cardBg,
                  border:
                    idx === 0
                      ? `3px solid ${palette.accentPrimary}`
                      : `2.5px dashed ${palette.cardBorder}`,
                  borderRadius: 24,
                  padding: '26px 28px',
                  boxShadow: palette.cardShadow,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 20,
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 14,
                    background: idx === 0 ? palette.accentPrimary : 'transparent',
                    border: `2.5px solid ${palette.accentPrimary}`,
                    color: idx === 0 ? '#0F172A' : palette.textPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: palette.fontMono,
                    fontSize: 24,
                    fontWeight: 900,
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </div>
                <div>
                  <div
                    style={{
                      fontFamily: palette.fontMono,
                      fontSize: 16,
                      fontWeight: 800,
                      color: palette.textMuted,
                      letterSpacing: 1.5,
                      marginBottom: 6,
                    }}
                  >
                    LANGKAH 0{idx + 1}
                  </div>
                  <div
                    style={{
                      fontSize: 28,
                      fontWeight: 800,
                      color: palette.textPrimary,
                      lineHeight: 1.32,
                    }}
                  >
                    {st}
                  </div>
                </div>
              </div>
              {idx < steps.length - 1 && (
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: 28,
                    fontWeight: 900,
                    color: palette.accentPrimary,
                    lineHeight: 1,
                  }}
                >
                  ↓
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
};

/**
 * 9. TimelineScene (timeline_scene)
 * Sequential chronological milestones with glowing timeline spine.
 */
export const TimelineScene = ({ scene, palette }) => {
  const pts =
    Array.isArray(scene.data_points) && scene.data_points.length > 0
      ? scene.data_points.slice(0, 4)
      : [
          { label: 'Fase Awal', value: '01', highlight: false },
          { label: 'Transisi Kritis', value: '02', highlight: true },
          { label: 'Puncak Proses', value: '03', highlight: true },
          { label: 'Kondisi Akhir', value: '04', highlight: false },
        ];

  return (
    <div style={{ position: 'absolute', top: 175, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          fontFamily: palette.fontHeading,
          fontSize: 50,
          fontWeight: 900,
          color: palette.textPrimary,
          marginBottom: 24,
        }}
      >
        ⏳ {scene.on_screen_text}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginBottom: 24 }}>
        {pts.map((p, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 22,
              background: palette.cardBg,
              border: p.highlight
                ? `3px solid ${palette.accentPrimary}`
                : `2px solid ${palette.cardBorder}`,
              borderRadius: 22,
              padding: '22px 28px',
              boxShadow: palette.cardShadow,
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                background: p.highlight ? palette.accentPrimary : 'rgba(148,163,184,0.2)',
                color: p.highlight ? '#0F172A' : palette.textPrimary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: palette.fontMono,
                fontSize: 24,
                fontWeight: 900,
                flexShrink: 0,
              }}
            >
              0{i + 1}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 30, fontWeight: 800, color: palette.textPrimary }}>
                {p.label}
              </div>
              <div style={{ fontSize: 22, color: palette.textSecondary }}>
                Tahap {i + 1} · {scene.formula_or_metric || 'Evolusi Sistem'}
              </div>
            </div>
          </div>
        ))}
      </div>

      <CimosphereCharacterStage scene={scene} palette={palette} compact />
    </div>
  );
};

/**
 * 10. DataVisualizationScene (data_visualization_scene)
 * Quantitative bar chart + SVG plot + key metric callout.
 */
export const DataVisualizationScene = ({ scene, palette }) => {
  const pts =
    Array.isArray(scene.data_points) && scene.data_points.length > 0
      ? scene.data_points
      : [
          { label: 'Metode Optimal', value: 94, unit: '%', highlight: true },
          { label: 'Rata-rata Industri', value: 58, unit: '%', highlight: false },
          { label: 'Cara Manual', value: 26, unit: '%', highlight: false },
        ];

  return (
    <div style={{ position: 'absolute', top: 175, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          fontFamily: palette.fontHeading,
          fontSize: 50,
          fontWeight: 900,
          color: palette.textPrimary,
          marginBottom: 10,
        }}
      >
        📈 {scene.on_screen_text}
      </div>
      <div
        style={{
          fontFamily: palette.fontMono,
          fontSize: 24,
          fontWeight: 800,
          color: palette.accentPrimary,
          marginBottom: 22,
        }}
      >
        {scene.formula_or_metric}
      </div>

      <div
        style={{
          background: palette.cardBg,
          border: `2.5px solid ${palette.cardBorder}`,
          borderRadius: 28,
          padding: '32px 34px',
          boxShadow: palette.cardShadow,
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
          marginBottom: 24,
        }}
      >
        {pts.map((d, idx) => {
          const val = Math.min(100, Math.max(10, Number(d.value || 50)));
          return (
            <div key={idx}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 26,
                  fontWeight: 800,
                  color: palette.textPrimary,
                  marginBottom: 10,
                }}
              >
                <span>{d.label}</span>
                <span style={{ color: d.highlight ? palette.accentPrimary : palette.textSecondary }}>
                  {val}
                  {d.unit || '%'}
                </span>
              </div>
              <div
                style={{
                  width: '100%',
                  height: 28,
                  background: 'rgba(148, 163, 184, 0.18)',
                  borderRadius: 999,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${val}%`,
                    height: '100%',
                    background: d.highlight
                      ? `linear-gradient(90deg, ${palette.accentPrimary}, ${palette.accentSecondary})`
                      : '#64748B',
                    borderRadius: 999,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <CimosphereCharacterStage scene={scene} palette={palette} compact />
    </div>
  );
};

/**
 * 11. KineticTypographyScene (kinetic_typography_scene)
 * Oversized punchy takeaway typography with highlighted keyword blocks.
 */
export const KineticTypographyScene = ({ scene, palette }) => {
  return (
    <div
      style={{
        position: 'absolute',
        top: 190,
        left: 56,
        right: 56,
        bottom: 240,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 32,
      }}
    >
      <div
        style={{
          display: 'inline-block',
          alignSelf: 'flex-start',
          background: palette.highlightBg,
          color: palette.highlightText,
          padding: '10px 26px',
          borderRadius: 14,
          fontFamily: palette.fontMono,
          fontSize: 24,
          fontWeight: 900,
        }}
      >
        💡 PRINSIP UTAMA
      </div>

      <div
        style={{
          fontFamily: palette.fontHeading,
          fontSize: 76,
          fontWeight: 900,
          lineHeight: 1.12,
          color: palette.textPrimary,
        }}
      >
        “{scene.on_screen_text}”
      </div>

      <div
        style={{
          fontSize: 34,
          fontWeight: 600,
          lineHeight: 1.45,
          color: palette.textSecondary,
          borderLeft: `8px solid ${palette.accentPrimary}`,
          paddingLeft: 28,
        }}
      >
        {scene.narration}
      </div>

      <CimosphereCharacterStage scene={scene} palette={palette} compact />
    </div>
  );
};

/**
 * 12. StockFootageScene (stock_footage_scene)
 * Displays an extracted reference video frame from ./video-editor/reference/ with an overlay card.
 */
export const StockFootageScene = ({ scene, palette }) => {
  const refAsset = scene.reference_asset || scene.primary_asset;
  const srcUrl =
    refAsset && refAsset.data_uri
      ? refAsset.data_uri
      : refAsset && refAsset.public_rel_path
      ? staticFile(refAsset.public_rel_path)
      : null;

  return (
    <div style={{ position: 'absolute', top: 175, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          fontFamily: palette.fontHeading,
          fontSize: 48,
          fontWeight: 900,
          color: palette.textPrimary,
          marginBottom: 18,
        }}
      >
        🎬 {scene.on_screen_text}
      </div>

      <div
        style={{
          width: '100%',
          height: 540,
          borderRadius: 32,
          overflow: 'hidden',
          border: `3px solid ${palette.cardBorder}`,
          boxShadow: palette.cardShadow,
          position: 'relative',
          background: '#0F172A',
        }}
      >
        {srcUrl && (
          <Img
            src={srcUrl}
            style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.92 }}
          />
        )}
      </div>

      <CimosphereCharacterStage scene={scene} palette={palette} compact />
    </div>
  );
};

/**
 * 13. QuoteScene (quote_scene)
 */
export const QuoteScene = ({ scene, palette }) => {
  return <KineticTypographyScene scene={scene} palette={palette} />;
};

/**
 * 14. ConclusionScene (conclusion_scene)
 * Celebratory astronaut pose + key takeaways summary + clear CTA banner.
 */
export const ConclusionScene = ({ scene, palette, cta, topic }) => {
  return (
    <div style={{ position: 'absolute', top: 175, left: 52, right: 52, bottom: 230 }}>
      <div
        style={{
          background: palette.cardBg,
          border: `3px solid ${palette.accentPrimary}`,
          borderRadius: 34,
          padding: '38px 40px',
          boxShadow: palette.cardShadow,
          marginBottom: 24,
        }}
      >
        <div
          style={{
            fontFamily: palette.fontMono,
            fontSize: 22,
            fontWeight: 900,
            color: palette.accentPrimary,
            marginBottom: 12,
          }}
        >
          🚀 KESIMPULAN & LANGKAH SELANJUTNYA
        </div>
        <div
          style={{
            fontFamily: palette.fontHeading,
            fontSize: 54,
            fontWeight: 900,
            color: palette.textPrimary,
            lineHeight: 1.18,
            marginBottom: 18,
          }}
        >
          {scene.on_screen_text || topic}
        </div>
        <div
          style={{
            fontSize: 30,
            fontWeight: 600,
            color: palette.textSecondary,
            lineHeight: 1.44,
            marginBottom: 26,
          }}
        >
          {scene.narration}
        </div>

        <div
          style={{
            background: palette.highlightBg,
            color: palette.highlightText,
            borderRadius: 22,
            padding: '22px 28px',
            fontSize: 30,
            fontWeight: 900,
            textAlign: 'center',
          }}
        >
          🔔 {cta || 'Ikuti Cimosphere untuk belajar AI & Sains setiap hari!'}
        </div>
      </div>

      <CimosphereCharacterStage
        scene={{
          ...scene,
          character: {
            ...(scene.character || {}),
            visible: true,
            pose: 'celebrating',
            expression: 'excited',
            sprite_file: 'shock-pose-no-bg.png',
          },
        }}
        palette={palette}
      />
    </div>
  );
};

export const SCENE_RENDERER_MAP = {
  hero_scene: HeroScene,
  character_scene: CharacterScene,
  full_visual_scene: FullVisualScene,
  illustration_scene: IllustrationScene,
  diagram_scene: DiagramScene,
  infographic_scene: InfographicScene,
  comparison_scene: ComparisonScene,
  process_scene: ProcessScene,
  timeline_scene: TimelineScene,
  data_visualization_scene: DataVisualizationScene,
  kinetic_typography_scene: KineticTypographyScene,
  stock_footage_scene: StockFootageScene,
  quote_scene: QuoteScene,
  conclusion_scene: ConclusionScene,
};
