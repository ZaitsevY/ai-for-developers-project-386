import type { Availability, MeetingType, Owner } from "@booking/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./app";

const owner: Owner = {
  id: "owner-1",
  name: "Организатор",
  timeZone: "Europe/Moscow",
};

const introType: MeetingType = {
  id: "intro",
  title: "Знакомство",
  description: "Короткий разговор о задаче",
  durationMinutes: 15,
  createdAt: "2026-06-01T09:00:00.000Z",
};

const demoType: MeetingType = {
  id: "demo",
  title: "Демо",
  description: "Показ готового решения",
  durationMinutes: 30,
  createdAt: "2026-06-01T09:30:00.000Z",
};

const meetingTypes = [introType, demoType];

const introAvailability: Availability = {
  meetingTypeId: introType.id,
  timeZone: "Europe/Moscow",
  from: "2026-06-11",
  to: "2026-06-24",
  days: [
    {
      date: "2026-06-11",
      slots: [
        {
          start: "2026-06-11T06:00:00.000Z",
          end: "2026-06-11T06:15:00.000Z",
        },
      ],
    },
  ],
};

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function stubApi() {
  const routes = new Map<string, unknown>([
    ["/api/owner", owner],
    ["/api/meeting-types", meetingTypes],
    [`/api/meeting-types/${introType.id}`, introType],
    [`/api/meeting-types/${introType.id}/availability`, introAvailability],
  ]);

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost");
      if (routes.has(url.pathname)) {
        return jsonResponse(routes.get(url.pathname));
      }

      return new Response(
        JSON.stringify({
          type: "about:blank",
          title: "Not Found",
          status: 404,
          code: "NOT_FOUND",
        }),
        { status: 404, headers: { "Content-Type": "application/problem+json" } },
      );
    }),
  );
}

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  stubApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Главная и переход к записи", () => {
  it("Главная показывает типы звонков со ссылками на запись", async () => {
    renderApp();

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Выберите тип звонка и удобное время",
      }),
    ).toBeInTheDocument();

    expect(await screen.findByText(introType.title)).toBeInTheDocument();
    expect(screen.getByText(demoType.title)).toBeInTheDocument();

    const links = screen.getAllByRole("link", { name: "Выбрать время" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      `/book/${introType.id}`,
      `/book/${demoType.id}`,
    ]);
  });

  it("Переход по «Выбрать время» открывает запись выбранного типа", async () => {
    const user = userEvent.setup();
    renderApp();

    const introLink = (await screen.findAllByRole("link", { name: "Выбрать время" })).find(
      (link) => link.getAttribute("href") === `/book/${introType.id}`,
    );
    if (!introLink) {
      throw new Error("На главной нет ссылки на запись к типу звонка «Знакомство»");
    }

    await user.click(introLink);

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(`/book/${introType.id}`);
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: introType.title }),
    ).toBeInTheDocument();
    const slotGrid = await screen.findByRole("group", { name: "Свободные слоты" });
    expect(within(slotGrid).getByRole("button")).toHaveTextContent("09:00");
    expect(within(slotGrid).getByRole("button")).toHaveTextContent("до 09:15");
  });
});
