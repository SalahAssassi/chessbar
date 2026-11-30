// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import type { Tournament, Venue } from "@/lib/types";

import type { MapPoint } from "./data";

const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: apiMock,
}));

// La vraie carte (WebGL) est remplacée par une liste de points cliquables
vi.mock("next/dynamic", () => ({
  default: () =>
    function FakeMap({
      points,
      onSelect,
    }: {
      points: MapPoint[];
      onSelect: (slug: string) => void;
    }) {
      return (
        <div data-testid="map">
          {points.map((p) => (
            <button key={p.slug} type="button" onClick={() => onSelect(p.slug)}>
              {`marqueur ${p.slug} ${p.latitude},${p.longitude}`}
            </button>
          ))}
        </div>
      );
    },
}));

vi.mock("@/components/tournaments/tournament-card", () => ({
  TournamentCard: ({ tournament }: { tournament: Tournament }) => <span>{tournament.title}</span>,
}));

const { MapExplorer } = await import("./map-explorer");

function venue(
  slug: string,
  name: string,
  city: string,
  coords: [string, string] | null,
  upcoming = 0,
): Venue {
  return {
    id: slug.length,
    slug,
    name,
    city,
    address: "1 rue des Échecs",
    latitude: coords?.[0] ?? null,
    longitude: coords?.[1] ?? null,
    description: "",
    cover: null,
    postal_code: "75000",
    capacity: 20,
    website: "",
    status: "active",
    photos: [],
    upcoming_tournaments: upcoming,
  };
}

const FOU = venue("le-fou", "Le Fou", "Paris", ["48.860000", "2.350000"], 3);
const TOUR = venue("la-tour", "La Tour", "Lyon", ["45.760000", "4.830000"]);
const SANS_GPS = venue("sans-gps", "Sans GPS", "Paris", null);

const page = <T,>(results: T[], next: string | null = null) => ({
  count: results.length,
  next,
  previous: null,
  results,
});

type Routes = {
  venues?: (params: URLSearchParams) => unknown;
  tournaments?: (params: URLSearchParams) => unknown;
};

function routeApi(routes: Routes) {
  apiMock.mockImplementation(async (path: string) => {
    const [route, query = ""] = path.split("?");
    const handler = routes[route as keyof Routes];
    if (!handler) throw new Error(`Appel inattendu : ${path}`);
    return handler(new URLSearchParams(query));
  });
}

function calls(route: string) {
  return apiMock.mock.calls
    .map(([path]) => String(path))
    .filter((path) => path.startsWith(`${route}?`))
    .map((path) => new URLSearchParams(path.split("?")[1]));
}

function renderExplorer() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MapExplorer />
    </QueryClientProvider>,
  );
}

const list = () => screen.getByRole("region", { name: "Liste des bars" });

async function showMap(user = userEvent.setup()) {
  await user.click(screen.getByRole("button", { name: "Afficher la carte" }));
  return screen.findByTestId("map");
}

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
});

afterEach(() => {
  cleanup();
  apiMock.mockReset();
  vi.unstubAllGlobals();
});

describe("Carte des bars", () => {
  it("montre la liste et un aperçu léger ; la carte ne se charge qu'à la demande", async () => {
    routeApi({ venues: () => page([FOU, TOUR]) });
    renderExplorer();

    expect(await within(list()).findByText("Le Fou")).toBeTruthy();
    expect(screen.queryByTestId("map")).toBeNull();

    const map = await showMap();
    expect(within(map).getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Afficher la carte" })).toBeNull();
  });

  it("charge toutes les pages et garde dans la liste les bars sans coordonnées", async () => {
    routeApi({
      venues: (p) => (p.get("page") === "1" ? page([TOUR, FOU], "page2") : page([SANS_GPS])),
    });
    renderExplorer();

    expect(await within(list()).findByText("Sans GPS")).toBeTruthy();
    expect(within(list()).getByText("3 bars partenaires")).toBeTruthy();
    expect(within(list()).getByText(/aucun tournoi prévu · pas encore sur la carte/)).toBeTruthy();
    expect(within(list()).getByText("Paris · 3 tournois à venir")).toBeTruthy();
    expect(calls("venues").map((p) => p.get("page"))).toEqual(["1", "2"]);

    const markers = within(await showMap()).getAllByRole("button");
    expect(markers.map((m) => m.textContent)).toEqual([
      "marqueur la-tour 45.76,4.83",
      "marqueur le-fou 48.86,2.35",
    ]);
  });

  it("filtre par ville", async () => {
    routeApi({ venues: (p) => page(p.get("city") === "Lyon" ? [TOUR] : [TOUR, FOU]) });
    const user = userEvent.setup();
    renderExplorer();
    await within(list()).findByText("Le Fou");

    await user.type(screen.getByLabelText("Ville"), "Lyon");

    await waitFor(() => expect(within(list()).queryByText("Le Fou")).toBeNull());
    expect(within(list()).getByText("La Tour")).toBeTruthy();
    expect(calls("venues").at(-1)?.get("city")).toBe("Lyon");
  });

  it("filtre par période avec le filtre has_tournament_between", async () => {
    routeApi({ venues: (p) => page(p.has("has_tournament_between_from") ? [FOU] : [FOU, TOUR]) });
    const user = userEvent.setup();
    renderExplorer();
    await within(list()).findByText("La Tour");

    await user.type(screen.getByLabelText("Du"), "2027-03-01");
    await user.type(screen.getByLabelText("Au"), "2027-03-31");

    await waitFor(() => expect(within(list()).queryByText("La Tour")).toBeNull());
    const last = calls("venues").at(-1);
    expect(last?.get("has_tournament_between_from")).toBe("2027-03-01");
    expect(last?.get("has_tournament_between_to")).toBe("2027-03-31");
  });

  it("refuse une période inversée sans appeler l'API", async () => {
    routeApi({ venues: () => page([FOU]) });
    const user = userEvent.setup();
    renderExplorer();
    await within(list()).findByText("Le Fou");

    await user.type(screen.getByLabelText("Du"), "2027-03-31");
    await user.type(screen.getByLabelText("Au"), "2027-03-01");

    expect(await screen.findByText("La date de fin précède la date de début.")).toBeTruthy();
    expect(calls("venues").some((p) => p.get("has_tournament_between_to") === "2027-03-01")).toBe(
      false,
    );
  });

  it("affiche un état vide quand aucun bar ne correspond", async () => {
    routeApi({ venues: () => page([]) });
    renderExplorer();
    expect(await screen.findByText("Aucun bar trouvé")).toBeTruthy();
  });

  it("affiche l'erreur et réessaie", async () => {
    let fail = true;
    routeApi({
      venues: () => {
        if (fail) throw new ApiError(500, "Serveur indisponible.");
        return page([FOU]);
      },
    });
    const user = userEvent.setup();
    renderExplorer();

    expect(await screen.findByText("Serveur indisponible.")).toBeTruthy();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await within(list()).findByText("Le Fou")).toBeTruthy();
  });

  it("sélectionne un bar au clavier et montre ses prochains tournois", async () => {
    routeApi({
      venues: () => page([FOU, TOUR]),
      tournaments: () => page([{ slug: "blitz", title: "Blitz du jeudi" }]),
    });
    const user = userEvent.setup();
    renderExplorer();
    await within(list()).findByText("Le Fou");

    const item = within(list()).getByRole("button", { name: /Le Fou/ });
    while (document.activeElement !== item) await user.tab();
    await user.keyboard("{Enter}");

    const heading = await screen.findByRole("heading", { name: "Le Fou" });
    expect(document.activeElement).toBe(heading);
    expect(await screen.findByText("Blitz du jeudi")).toBeTruthy();
    const query = calls("tournaments")[0];
    expect(query.get("venue__slug")).toBe("le-fou");
    expect(query.get("upcoming")).toBe("true");

    // Échap ferme le panneau et rend le focus au bar dans la liste
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Le Fou" })).toBeNull());
    expect(document.activeElement).toBe(within(list()).getByRole("button", { name: /Le Fou/ }));
  });

  it("sélectionne un bar depuis la carte et signale l'absence de tournoi à venir", async () => {
    routeApi({ venues: () => page([FOU, TOUR]), tournaments: () => page([]) });
    const user = userEvent.setup();
    renderExplorer();
    await within(list()).findByText("La Tour");

    await showMap(user);
    await user.click(screen.getByRole("button", { name: /marqueur la-tour/ }));

    expect(await screen.findByRole("heading", { name: "La Tour" })).toBeTruthy();
    expect(await screen.findByText("Aucun tournoi à venir")).toBeTruthy();
  });

  it("ouvre la fiche d'un bar sans coordonnées depuis la liste", async () => {
    routeApi({ venues: () => page([SANS_GPS]), tournaments: () => page([]) });
    const user = userEvent.setup();
    renderExplorer();

    await user.click(await within(list()).findByRole("button", { name: /Sans GPS/ }));

    expect(await screen.findByText("Position non renseignée sur la carte.")).toBeTruthy();
    expect(within(await showMap(user)).queryAllByRole("button")).toHaveLength(0);
  });
});

describe("aperçu de la carte", () => {
  it("place les bars dans le cadre Europe avec la projection de la carte", async () => {
    const { previewPosition } = await import("./data");
    expect(previewPosition(72, -25)).toEqual({ x: 0, y: 0 });
    expect(previewPosition(34, 45)).toEqual({ x: 100, y: 100 });
    const paris = previewPosition(48.86, 2.35);
    expect(paris.x).toBeCloseTo(39.1, 1);
    // Mercator (comme la carte) : le nord est étiré, Paris descend à ~71 % (61 % à plat)
    expect(paris.y).toBeCloseTo(71.2, 0);
    expect(previewPosition(80, 60)).toEqual({ x: 100, y: 0 });
  });

  it("recadre l'aperçu sur l'étendue des bars, sans sortir de l'Europe", async () => {
    const { EUROPE_BOUNDS, previewBounds, previewPosition } = await import("./data");
    expect(previewBounds([])).toEqual(EUROPE_BOUNDS);

    const paris = { latitude: 48.86, longitude: 2.35 };
    const lyon = { latitude: 45.76, longitude: 4.83 };
    const bounds = previewBounds([paris, lyon]);
    // Étendue minimale 8° × 5°, plus 30 % de marge, centrée sur les deux villes
    expect(bounds[2] - bounds[0]).toBeCloseTo(10.4, 5);
    expect(bounds[3] - bounds[1]).toBeCloseTo(6.5, 5);
    for (const city of [paris, lyon]) {
      const { x, y } = previewPosition(city.latitude, city.longitude, bounds);
      expect(x).toBeGreaterThan(10);
      expect(x).toBeLessThan(90);
      expect(y).toBeGreaterThan(10);
      expect(y).toBeLessThan(90);
    }
    // Un bar aux confins reste dans les limites de la carte européenne
    expect(previewBounds([{ latitude: 71.9, longitude: 44.9 }])[3]).toBeLessThanOrEqual(72);
  });
});
