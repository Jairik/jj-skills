// Looks for a whole video, picked by script.json's `theme`. Each is CSS added after slide.css: new values for its
// color tokens, then whatever gives the theme its character. A color keeps its meaning in every theme, and
// layout.test.ts checks that each stays readable on every card.
export interface Theme { about: string; strip: string; caption: string; css: string } // strip: the bar captions sit on

export const THEMES: Record<string, Theme> = {
  forest: { about: "dark green, soft light, bold sans", strip: "#0b0c0f", caption: "#ffffff", css: "" },

  slate: {
    about: "professional, dark: flat graphite, thin lines, blue", strip: "#0b0d11", caption: "#e8ebf0",
    css: `:root {
  --bg: #12151b; --fg: #eceff4; --muted: #9aa4b2; --line: #303846; --card: #1a1f28; --card-top: #1a1f28; --code: #0d1015;
  --accent: #7db2ff; --ok: #6fd39a; --bad: #ff8b85; --wait: #f2c063; --glow-a: transparent; --glow-b: transparent;
  --kicker: var(--accent); --radius: 12px; --shadow: none; --syn-str: #c3b1f5; --syn-key: #8fc7e8;
}
.heading, .statement .title { font-weight: 700 !important; letter-spacing: -0.03em !important; }`,
  },

  paper: {
    about: "professional, light: ink on warm paper, serif headings", strip: "#22201c", caption: "#fbf8f1",
    css: `:root {
  --bg: #f7f3ea; --fg: #1f1d1a; --muted: #655f55; --line: #d5cdbd; --card: #fffdf8; --card-top: #fffdf8; --code: #fffdf8;
  --accent: #1d4fa3; --ok: #23693a; --bad: #b02a1e; --wait: #885300; --glow-a: transparent; --glow-b: transparent;
  --kicker: var(--bad); --display: "Source Serif", Georgia, serif; --radius: 6px; --tag-radius: 4px; --bar-radius: 3px;
  --shadow: 0 2px 10px #5b4a2a1f; --bar: #efe8da; --syn-str: #7a3e86; --syn-key: #1d4fa3;
}
.heading, .statement .title { font-weight: 650 !important; letter-spacing: -0.02em !important; }
.value { font-weight: 650 !important; letter-spacing: -0.03em !important; }
.head { border-bottom: 3px double var(--line); padding-bottom: 22px; }`,
  },

  blueprint: {
    about: "technical drawing: white lines on a blue grid, all mono", strip: "#06203f", caption: "#eaf4ff",
    css: `:root {
  --bg: #0d3b70; --fg: #f3f9ff; --muted: #b4cfea; --line: #6f9fcd; --card: #0c3564; --card-top: #0c3564; --code: #082a52;
  --accent: #8fe3ff; --ok: #a8f0a0; --bad: #ffb3a8; --wait: #ffdc7a; --glow-a: transparent; --glow-b: transparent;
  --kicker: var(--accent); --display: var(--mono); --body: var(--mono); --radius: 0px; --tag-radius: 0px; --bar-radius: 0px; --mark-radius: 0px;
  --shadow: none; --bar: #ffffff14; --syn-str: #ffd9f3; --syn-key: #8fe3ff;
}
body::before { content: ""; position: absolute; inset: 0; z-index: -1; background:
  repeating-linear-gradient(0deg, #ffffff1f 0 2px, transparent 2px 160px), repeating-linear-gradient(90deg, #ffffff1f 0 2px, transparent 2px 160px),
  repeating-linear-gradient(0deg, #ffffff0d 0 1px, transparent 1px 32px), repeating-linear-gradient(90deg, #ffffff0d 0 1px, transparent 1px 32px); }
body::after { content: ""; position: absolute; inset: 22px; border: 2px solid #ffffff59; pointer-events: none; }
.heading, .statement .title { font-weight: 600 !important; letter-spacing: -0.05em !important; }
.heading { font-size: 60px !important; }
.statement .title { font-size: 2em !important; }
.value { font-weight: 600 !important; letter-spacing: -0.07em !important; }
.life { border-left-color: #ffffff80 !important; }`,
  },

  neon: {
    about: "synthwave: purple night, glowing lines, a grid to the horizon", strip: "#0c0418", caption: "#ffe9ff",
    css: `:root {
  --bg: #12062b; --fg: #fff3ff; --muted: #bba6de; --line: #5b3b94; --card: #1b0b3d; --card-top: #29104f; --code: #0d0420;
  --accent: #3df2ff; --ok: #6dffa8; --bad: #ff7aa8; --wait: #ffd166; --glow-a: #6b1470; --glow-b: transparent;
  --kicker: #ff8af0; --display: "Space Grotesk", sans-serif; --radius: 18px; --shadow: 0 0 34px #a23bff3d; --bar: #ff4fd81f; --syn-str: #ffb8f2; --syn-key: #a9a2ff;
}
body::before { content: ""; position: absolute; z-index: -1; left: -40%; right: -40%; bottom: 0; height: 900px; transform: perspective(420px) rotateX(66deg); transform-origin: bottom;
  background: repeating-linear-gradient(90deg, #ff4fd8b0 0 3px, transparent 3px 96px), repeating-linear-gradient(0deg, #ff4fd8b0 0 5px, transparent 5px 96px);
  mask: linear-gradient(transparent 20%, #000); }
.heading, .statement .title { font-weight: 700 !important; letter-spacing: -0.035em !important; text-shadow: 0 0 26px #ff4fd8b3; }
.box.accent, .box.ok, .box.bad, .box.wait { box-shadow: 0 0 34px -6px currentColor; }
.value { text-shadow: 0 0 30px currentColor; }
.fill, .wire { box-shadow: 0 0 22px currentColor; }`,
  },

  brutal: {
    about: "poster: thick black outlines, hard shadows, loud flat color", strip: "#111111", caption: "#ffffff",
    css: `:root {
  --bg: #ffd84d; --fg: #111111; --muted: #4d4838; --line: #111111; --card: #ffffff; --card-top: #ffffff; --code: #ffffff;
  --accent: #3a2bd6; --ok: #0a6132; --bad: #b3121d; --wait: #7d3f00; --glow-a: transparent; --glow-b: transparent;
  --kicker: var(--fg); --display: "Space Grotesk", sans-serif; --radius: 0px; --tag-radius: 0px; --bar-radius: 0px; --mark-radius: 0px;
  --border: 5px; --shadow: 10px 10px 0 #111111; --bar: #ffd84d; --syn-str: #8a1c7c; --syn-key: #3a2bd6;
}
.heading, .statement .title { font-weight: 700 !important; letter-spacing: -0.045em !important; }
.kicker { align-self: flex-start; background: #111111; color: var(--bg) !important; padding: 10px 16px; }
.box, .code { border-color: #111111 !important; }
.box.accent { background: #e4e0ff; } .box.ok { background: #d5f7dd; } .box.bad { background: #ffdeda; } .box.wait { background: #ffeccb; }
.deck > .box::before { display: none; }
.unit, .panel .code { box-shadow: none !important; }
.fill { border: 4px solid #111111; }
.band { background: #fff3c4; }`,
  },
};
