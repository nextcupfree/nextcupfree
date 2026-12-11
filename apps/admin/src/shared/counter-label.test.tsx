import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../test-utils.tsx";
import { useCounterLabel } from "./counter-label.ts";

function Labels({ ids }: { ids: string[] }) {
  const label = useCounterLabel();
  return (
    <ul>
      {ids.map((id) => (
        <li key={id}>{label(id)}</li>
      ))}
    </ul>
  );
}

describe("useCounterLabel", () => {
  it("names the known counters in the UI language", () => {
    renderWithProviders(<Labels ids={["stamps", "points"]} />, { locale: "ru" });
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Отметки", "Баллы"]);
  });

  it("names them in English too", () => {
    renderWithProviders(<Labels ids={["stamps", "points"]} />);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Stamps", "Points"]);
  });

  it("shows any other counter by its id", () => {
    renderWithProviders(<Labels ids={["bonus"]} />);
    expect(screen.getByRole("listitem").textContent).toBe("bonus");
  });
});
