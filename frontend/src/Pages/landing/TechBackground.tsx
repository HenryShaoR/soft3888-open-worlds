const hudItems = [
  {
    className: "landing-hud-left-top",
    color: "blue",
    lines: ["NODE_07", "SYNC 98.42%", "UPLINK ACTIVE"],
  },
  {
    className: "landing-hud-right-middle",
    color: "purple",
    lines: ["NETWORK ACTIVE", "0x4F 0x57", "LATENCY 12ms"],
  },
  {
    className: "landing-hud-left-bottom",
    color: "blue",
    lines: ["01001101", "DISTRIBUTED SYSTEM", "CHANNEL 04"],
  },
  {
    className: "landing-hud-right-bottom",
    color: "purple",
    lines: ["WORLD://CONNECTED", "NODE COUNT 12"],
  },
];

const streams = [1, 2, 3, 4];

const particles = Array.from(
  { length: 8 },
  (_, index) => index + 1,
);

export default function TechBackground() {
  return (
    <>
      {/* Main space background */}

      <div className="landing-space-background" />

      {/* Nebula */}

      <div className="landing-nebula landing-nebula-left" />
      <div className="landing-nebula landing-nebula-right" />

      {/* Stars */}

      <div className="landing-stars landing-stars-one" />
      <div className="landing-stars landing-stars-two" />
      <div className="landing-stars landing-stars-three" />

      {/* Perspective grid */}

      <div className="landing-digital-grid" />

      {/* Scanner */}

      <div className="landing-global-scan" />

      {/* HUD */}

      {hudItems.map((hud) => (
        <div
          key={hud.className}
          className={`
            landing-tech-hud
            ${hud.className}
            ${
              hud.color === "purple"
                ? "landing-hud-purple"
                : ""
            }
          `}
        >
          {hud.lines.map((line, index) => (
            <div
              key={line}
              className={
                index === 0
                  ? "flex items-center gap-2"
                  : ""
              }
            >
              {index === 0 && (
                <span
                  className={
                    hud.color === "purple"
                      ? "landing-hud-dot landing-hud-dot-purple"
                      : "landing-hud-dot"
                  }
                />
              )}

              <span>{line}</span>
            </div>
          ))}
        </div>
      ))}

      {/* Data streams */}

      {streams.map((stream) => (
        <div
          key={stream}
          className={`
            landing-data-stream
            landing-stream-${stream}
          `}
        >
          <span />
        </div>
      ))}

      {/* Floating particles */}

      {particles.map((particle) => (
        <span
          key={particle}
          className={`
            landing-particle
            landing-particle-${particle}
          `}
        />
      ))}
    </>
  );
}