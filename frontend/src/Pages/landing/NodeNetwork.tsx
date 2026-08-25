const networkPaths = [
  "M500 500 C430 420 370 350 300 285",
  "M500 500 C570 420 635 350 710 275",
  "M500 500 C400 500 315 500 220 500",
  "M500 500 C605 500 690 500 790 500",
  "M500 500 C440 585 390 655 315 720",
  "M500 500 C560 585 625 655 700 720",

  "M300 285 C240 235 185 200 135 170",
  "M300 285 C230 315 180 340 120 365",
  "M710 275 C775 230 825 205 875 180",
  "M790 500 C850 470 890 440 930 410",
  "M315 720 C250 755 200 790 145 835",
  "M700 720 C770 755 820 785 875 825",

  "M300 285 C430 210 585 200 710 275",
  "M220 500 C250 390 270 340 300 285",
  "M790 500 C765 390 745 330 710 275",
  "M315 720 C430 790 585 790 700 720",
];

const nodes = [
  { id: 1, purple: false, outer: false },
  { id: 2, purple: true, outer: false },
  { id: 3, purple: false, outer: false },
  { id: 4, purple: true, outer: false },
  { id: 5, purple: false, outer: false },
  { id: 6, purple: true, outer: false },

  { id: 7, purple: false, outer: true },
  { id: 8, purple: true, outer: true },
  { id: 9, purple: false, outer: true },
  { id: 10, purple: true, outer: true },
  { id: 11, purple: false, outer: true },
  { id: 12, purple: true, outer: true },
];

export default function NodeNetwork() {
  return (
    <div className="landing-node-network">
      <svg
        className="absolute inset-0 h-full w-full overflow-visible"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient
            id="landingNetworkGradient"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop
              offset="0%"
              stopColor="#38d8ff"
            />

            <stop
              offset="50%"
              stopColor="#5f82ff"
            />

            <stop
              offset="100%"
              stopColor="#c45bff"
            />
          </linearGradient>
        </defs>

        {networkPaths.map((path, index) => (
          <path
            key={path}
            pathLength="1"
            d={path}
            className={`
              landing-network-line
              landing-network-line-${index + 1}
            `}
          />
        ))}
      </svg>

      {/* Master Node */}

      <div className="landing-master-node">
        <div className="landing-master-core" />

        <div className="landing-master-ring landing-master-ring-one" />

        <div className="landing-master-ring landing-master-ring-two" />
      </div>

      {/* Nodes */}

      {nodes.map((node) => (
        <span
          key={node.id}
          className={[
            "landing-network-node",
            `landing-node-${node.id}`,
            node.purple
              ? "landing-purple-node"
              : "",
            node.outer
              ? "landing-outer-node"
              : "",
          ].join(" ")}
        />
      ))}
    </div>
  );
}