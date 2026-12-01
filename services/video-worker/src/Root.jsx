import React from 'react';
import { Composition } from 'remotion';
import { CimosphereVideo, CimosphereSceneCard } from './CimosphereVideo';

const defaultProps = {
  contentId: 'CIM-DEMO',
  topic: 'Bagaimana AI Agent Bekerja?',
  hook: 'Pernah kebayang punya asisten digital yang bisa mikir dan kerja sendiri?',
  cta: 'Ikuti Cimosphere untuk belajar AI setiap hari!',
  durationSec: 90,
  scenes: [
    {
      scene_id: 1,
      duration_sec: 15,
      narration: 'Pernah kebayang punya asisten digital yang bukan cuma jawab chat, tapi bisa merencanakan dan menyelesaikan tugas sendiri?',
      visual_description: 'Cimosphere astronaut menyapa di ruang kontrol AI futuristik',
      character_action: 'melambai antusias',
      on_screen_text: 'APA ITU AI AGENT?',
      transition: 'zoom_in',
    },
  ],
  subtitles: [],
};

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="CimosphereVideo"
        component={CimosphereVideo}
        durationInFrames={2700}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={defaultProps}
        calculateMetadata={({ props }) => {
          const sec = Math.max(10, Math.min(180, Number(props.durationSec || 90)));
          return {
            durationInFrames: Math.round(sec * 30),
            fps: 30,
            width: 1080,
            height: 1920,
          };
        }}
      />
      <Composition
        id="CimosphereSceneCard"
        component={CimosphereSceneCard}
        durationInFrames={90}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          sceneIndex: 0,
          totalScenes: 6,
          topic: 'Bagaimana AI Agent Bekerja?',
          hook: 'Asisten Digital Otonom',
          cta: 'Ikuti Cimosphere untuk belajar AI!',
          scene: defaultProps.scenes[0],
        }}
      />
    </>
  );
};

