import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card } from "./Card.tsx";
import { Stack } from "../Stack/Stack.tsx";

describe("Card and Stack", () => {
  it("render containers with token classes", () => {
    render(
      <Card padding="l" data-testid="card">
        <Stack direction="row" gap={2} align="center" wrap data-testid="stack" />
      </Card>,
    );
    expect(screen.getByTestId("card").className).toBe("ncf-card ncf-card--pad-l");
    expect(screen.getByTestId("stack").className).toBe(
      "ncf-stack ncf-stack--row ncf-stack--gap-2 ncf-stack--align-center ncf-stack--justify-start ncf-stack--wrap",
    );
  });
});
