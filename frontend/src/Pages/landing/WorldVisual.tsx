import earthImage from "../../assets/earth.png";
import NodeNetwork from "./NodeNetwork";

const dataDotsOne = ["a", "b", "c"];
const dataDotsTwo = ["d", "e"];

const hexagons = [1, 2, 3, 4];

export default function WorldVisual() {
  return (
    <div
      className="landing-world-container"
      aria-hidden="true"
    >
      {/* Normal rings */}

      <div className="landing-energy-ring landing-ring-outer" />

      <div className="landing-energy-ring landing-ring-middle">
        <div className="landing-ring-energy landing-blue-ring-energy" />

        <div className="landing-ring-energy landing-purple-ring-energy" />
      </div>

      <div className="landing-energy-ring landing-ring-inner" />

      {/* Orbit lines */}

      <div className="landing-orbit landing-orbit-one" />

      <div className="landing-orbit landing-orbit-two" />

      {/* Final data rings */}

      <div className="landing-data-ring landing-data-ring-one">
        {dataDotsOne.map((dot) => (
          <span
            key={dot}
            className={`
              landing-data-dot
              landing-data-dot-${dot}
            `}
          />
        ))}
      </div>

      <div className="landing-data-ring landing-data-ring-two">
        {dataDotsTwo.map((dot) => (
          <span
            key={dot}
            className={`
              landing-data-dot
              landing-data-dot-${dot}
            `}
          />
        ))}
      </div>

      {/* Intro network */}

      <NodeNetwork />

      {/* Earth */}

      <div className="landing-earth-reveal">
        <div className="landing-earth-wrapper">
          <div className="landing-earth-back-glow" />

          <img
            src={earthImage}
            alt=""
            className="landing-earth"
          />

          <div className="landing-earth-atmosphere" />
        </div>
      </div>

      {/* HUD decorations */}

      {hexagons.map((hexagon) => (
        <span
          key={hexagon}
          className={`
            landing-hexagon
            landing-hexagon-${hexagon}
          `}
        />
      ))}

      <div className="landing-tech-corner landing-tech-corner-one" />

      <div className="landing-tech-corner landing-tech-corner-two" />
    </div>
  );
}