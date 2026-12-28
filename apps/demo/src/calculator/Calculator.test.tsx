import { I18nProvider } from "@nextcupfree/ui";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it } from "vitest";
import { Calculator } from "./Calculator.tsx";

beforeEach(() => {
  render(
    <I18nProvider locale="en">
      <Calculator />
    </I18nProvider>,
  );
});
afterEach(cleanup);

const field = (name: RegExp) => screen.getByRole<HTMLInputElement>("textbox", { name });
const result = () => screen.getByRole("status").textContent;

async function type(name: RegExp, text: string) {
  await userEvent.clear(field(name));
  if (text !== "") await userEvent.type(field(name), text);
}

it("starts with the example's break-even and promises no growth", () => {
  expect(result()).toContain("Extra visits a month for the program to pay back: 178.");
  expect(result()).toContain("+29.6%");
  expect(field(/How much visits will grow/).value).toBe("");
  expect(screen.queryByText("Total for the month")).toBeNull();
});

it("recounts when the Reward does not replace a purchase", async () => {
  await userEvent.click(screen.getByRole("switch"));
  expect(result()).toContain("40.");
});

it("shows the month in money once the Owner names a growth", async () => {
  await type(/How much visits will grow/, "40");
  expect(screen.queryByText("Service")).toBeNull();
  await type(/Price of the service/, "1000");
  const row = (label: string | RegExp) => screen.getByText(label).nextElementSibling?.textContent;
  expect(row("Extra revenue")).toBe("60,000 ₽");
  expect(row("Of it you keep")).toBe("39,000 ₽");
  expect(row("Rewards: 140 a month")).toBe("-31,150 ₽");
  expect(row("Service")).toBe("-1,000 ₽");
  expect(row("Total for the month")).toBe("6,850 ₽");
});

it("keeps what is typed and asks for the missing or impossible numbers", async () => {
  await type(/Average receipt/, "");
  expect(field(/Average receipt/).value).toBe("");
  expect(screen.getByText("Fill in all fields to see the result.")).toBeTruthy();
  await type(/Average receipt/, "199,5");
  expect(field(/Average receipt/).value).toBe("199,5");
  expect(result()).toContain("Extra visits");
  await type(/What you keep/, "120");
  expect(screen.getByText("Enter a number from 0 to 100.")).toBeTruthy();
  expect(result()).toBe("Fill in all fields to see the result.");
  await type(/What you keep/, "65");
  await type(/Stamps to a reward/, "0");
  expect(screen.getByText("Enter a whole number from 1.")).toBeTruthy();
});

it("says so when the program never pays back", async () => {
  await type(/Stamps to a reward/, "1");
  expect(result()).toMatch(/never pays back/);
});
