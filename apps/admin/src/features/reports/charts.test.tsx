import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BarChart } from "./charts/BarChart.tsx";
import { LineChart } from "./charts/LineChart.tsx";

describe("BarChart", () => {
  it("draws one bar per value, the largest at full height", () => {
    const { container } = render(<BarChart values={[2, 4, 0]} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    const bars = Array.from(container.querySelectorAll("rect"));
    expect(bars).toHaveLength(3);
    const plot = Number(svg?.getAttribute("data-plot-height"));
    expect(bars.map((b) => Number(b.getAttribute("height")))).toEqual([plot / 2, plot, 0]);
  });

  it("draws nothing without values", () => {
    expect(render(<BarChart values={[]} />).container.innerHTML).toBe("");
  });

  it("keeps zeros flat", () => {
    const { container } = render(<BarChart values={[0, 0]} />);
    expect(Array.from(container.querySelectorAll("rect")).map((b) => b.getAttribute("height"))).toEqual(["0", "0"]);
  });
});

describe("LineChart", () => {
  it("draws one point per value, the largest at the top", () => {
    const { container } = render(<LineChart values={[1, 3, 2]} />);
    const points = Array.from(container.querySelectorAll("circle"));
    expect(points).toHaveLength(3);
    const plot = Number(container.querySelector("svg")?.getAttribute("data-plot-height"));
    expect(points.map((p) => Number(p.getAttribute("cy")))).toEqual([(plot * 2) / 3, 0, plot / 3]);
    expect(container.querySelector("polyline")).toBeTruthy();
  });

  it("draws nothing without values", () => {
    expect(render(<LineChart values={[]} />).container.innerHTML).toBe("");
  });

  it("uses a fixed axis and breaks the line where there is no data", () => {
    const { container } = render(<LineChart values={[5, 3, null, 1, null]} domain={[1, 5]} labels={["a", "b", "c", "d", "e"]} />);
    const points = Array.from(container.querySelectorAll("circle"));
    expect(points.map((p) => [p.getAttribute("cx"), p.getAttribute("cy"), p.textContent])).toEqual([["0", "0", "a"], ["25", "50", "b"], ["75", "100", "d"]]);
    expect(Array.from(container.querySelectorAll("polyline")).map((l) => l.getAttribute("points"))).toEqual(["0,0 25,50", "75,100"]);
  });

  it("draws an empty plot when there is no data at all", () => {
    const { container } = render(<LineChart values={[null, null]} domain={[1, 5]} />);
    expect(container.querySelector("svg")).toBeTruthy();
    expect(container.querySelectorAll("circle")).toHaveLength(0);
  });
});
